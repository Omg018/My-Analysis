import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requirePermission, requireRoles } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { toNumber } from '../../utils/money';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

// Global Search across Clients, Quotations, POs, Invoices, Projects, Employees
router.get(
  '/search',
  authenticate,
  asyncHandler(async (req, res) => {
    const q = ((req.query.q as string) || '').trim();
    if (!q) return res.json({ clients: [], quotations: [], invoices: [], projects: [], employees: [] });

    const [clients, quotations, invoices, projects, employees] = await Promise.all([
      prisma.client.findMany({
        where: {
          isDeleted: false,
          OR: [
            { companyName: { contains: q } },
            { clientCode: { contains: q } },
            { primaryMobile: { contains: q } },
            { city: { contains: q } },
          ],
        },
        take: 6,
        select: { id: true, clientCode: true, companyName: true, isLead: true, city: true },
      }),
      prisma.quotation.findMany({
        where: { isDeleted: false, quotationNumber: { contains: q } },
        take: 5,
        select: { id: true, quotationNumber: true, totalAmount: true, status: true },
      }),
      prisma.invoice.findMany({
        where: { isDeleted: false, invoiceNumber: { contains: q } },
        take: 5,
        select: { id: true, invoiceNumber: true, totalAmount: true, status: true },
      }),
      prisma.project.findMany({
        where: { isDeleted: false, OR: [{ name: { contains: q } }, { projectCode: { contains: q } }] },
        take: 5,
        select: { id: true, projectCode: true, name: true, status: true },
      }),
      prisma.employee.findMany({
        where: { isDeleted: false, OR: [{ fullName: { contains: q } }, { employeeCode: { contains: q } }] },
        take: 5,
        select: { id: true, employeeCode: true, fullName: true, roleTitle: true },
      }),
    ]);

    res.json({ clients, quotations, invoices, projects, employees });
  })
);

// Dynamic Business Notifications Center
router.get(
  '/notifications',
  authenticate,
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const soon = new Date(now.getTime() + 30 * 86400000);

    const [overdueInvoices, pendingFollowUps, expiringSoftware] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          isDeleted: false,
          status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
          invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
          balanceAmount: { gt: 0 },
          dueDate: { lt: now },
        },
        include: { client: { select: { companyName: true } } },
        take: 10,
      }),
      prisma.followUp.findMany({
        where: { status: 'PENDING', dueDate: { lte: soon } },
        include: { client: { select: { companyName: true } } },
        orderBy: { dueDate: 'asc' },
        take: 10,
      }),
      prisma.clientSoftware.findMany({
        where: { expiryDate: { lte: soon, gte: new Date(now.getTime() - 30 * 86400000) } },
        include: { client: { select: { companyName: true } }, product: { select: { name: true } } },
        take: 10,
      }),
    ]);

    const items = [
      ...overdueInvoices.map((i) => ({
        id: `inv-${i.id}`,
        category: 'PAYMENT',
        severity: 'danger',
        title: `Overdue: ${i.invoiceNumber}`,
        message: `${i.client.companyName} owes ₹${toNumber(i.balanceAmount).toLocaleString('en-IN')}`,
        date: i.dueDate,
        link: '/invoices',
      })),
      ...pendingFollowUps.map((f) => ({
        id: `fu-${f.id}`,
        category: 'FOLLOW_UP',
        severity: new Date(f.dueDate) < now ? 'warning' : 'info',
        title: f.title,
        message: `${f.client.companyName} (${f.type})`,
        date: f.dueDate,
        link: '/leads',
      })),
      ...expiringSoftware.map((s) => ({
        id: `lic-${s.id}`,
        category: 'LICENSE',
        severity: 'warning',
        title: `License Expiry: ${s.product.name}`,
        message: `${s.client.companyName}`,
        date: s.expiryDate,
        link: '/products',
      })),
    ];

    res.json(items);
  })
);

// Audit Trail
router.get(
  '/audit-logs',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
      include: { user: { select: { fullName: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    res.json(logs);
  })
);

// Deleted Records Recovery Bin
router.get(
  '/trash',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (_req, res) => {
    const [clients, quotations, invoices, expenses, projects] = await Promise.all([
      prisma.client.findMany({
        where: { isDeleted: true },
        select: { id: true, clientCode: true, companyName: true, deletedAt: true },
      }),
      prisma.quotation.findMany({
        where: { isDeleted: true },
        select: { id: true, quotationNumber: true, totalAmount: true, deletedAt: true },
      }),
      prisma.invoice.findMany({
        where: { isDeleted: true },
        select: { id: true, invoiceNumber: true, totalAmount: true, deletedAt: true },
      }),
      prisma.expense.findMany({
        where: { isDeleted: true },
        select: { id: true, expenseCode: true, title: true, totalAmount: true, deletedAt: true },
      }),
      prisma.project.findMany({
        where: { isDeleted: true },
        select: { id: true, projectCode: true, name: true, deletedAt: true },
      }),
    ]);

    res.json({ clients, quotations, invoices, expenses, projects });
  })
);

router.post(
  '/trash/restore',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const { entityType, id } = req.body as { entityType: string; id: string };
    if (entityType === 'Client') {
      await prisma.client.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    } else if (entityType === 'Quotation') {
      await prisma.quotation.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    } else if (entityType === 'Invoice') {
      await prisma.invoice.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    } else if (entityType === 'Expense') {
      await prisma.expense.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    } else if (entityType === 'Project') {
      await prisma.project.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    } else {
      throw new AppError('Unsupported entity type', 400);
    }

    await recordAudit({
      userId: req.user!.id,
      action: 'RESTORE',
      entityType,
      entityId: id,
      summary: `Restored deleted ${entityType} (${id})`,
    });

    res.json({ message: `${entityType} restored successfully` });
  })
);

// Database Backup & Restore
router.get(
  '/backups',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (_req, res) => {
    const backups = await prisma.backupRecord.findMany({
      include: { createdBy: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(backups);
  })
);

router.post(
  '/backups',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const dbPath = path.resolve(process.cwd(), 'prisma/dev.db');
    if (!fs.existsSync(dbPath)) {
      throw new AppError('SQLite database file not found for local backup', 404);
    }
    const fileName = `omniverse-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
    const destPath = path.join(env.backupDir, fileName);
    fs.copyFileSync(dbPath, destPath);
    const stat = fs.statSync(destPath);

    const record = await prisma.backupRecord.create({
      data: {
        fileName,
        filePath: destPath,
        sizeBytes: stat.size,
        backupType: 'MANUAL',
        createdById: req.user!.id,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'BACKUP',
      entityType: 'BackupRecord',
      entityId: record.id,
      summary: `Created database backup ${fileName} (${stat.size} bytes)`,
    });

    res.status(201).json(record);
  })
);

router.post(
  '/backups/:id/restore',
  authenticate,
  requireRoles('SUPER_ADMIN'),
  asyncHandler(async (req, res) => {
    const record = await prisma.backupRecord.findUnique({ where: { id: String(req.params.id) } });
    if (!record || !fs.existsSync(record.filePath)) {
      throw new AppError('Backup file not found', 404);
    }
    const dbPath = path.resolve(process.cwd(), 'prisma/dev.db');
    fs.copyFileSync(record.filePath, dbPath);

    await recordAudit({
      userId: req.user!.id,
      action: 'RESTORE',
      entityType: 'BackupRecord',
      entityId: record.id,
      summary: `Restored database from backup ${record.fileName}`,
    });

    res.json({ message: 'Database restored from backup successfully' });
  })
);

// CSV Export endpoints for Clients, Invoices, Expenses, Leads
router.get(
  '/export/:entity',
  authenticate,
  requirePermission('reports'),
  asyncHandler(async (req, res) => {
    const { entity } = req.params;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (entity === 'clients' || entity === 'leads') {
      const items = await prisma.client.findMany({
        where: { isDeleted: false, ...(entity === 'leads' ? { isLead: true } : {}) },
        orderBy: { createdAt: 'desc' },
      });
      headers = ['Client ID', 'Company Name', 'Owner', 'Mobile', 'Email', 'Category', 'City', 'State', 'Status', 'Lead Source', 'Created At'];
      rows = items.map((c) => [
        c.clientCode, c.companyName, c.ownerName, c.primaryMobile, c.email,
        c.customCategory || c.businessCategory, c.city, c.state, c.status, c.leadSource, c.createdAt.toISOString(),
      ]);
    } else if (entity === 'invoices') {
      const items = await prisma.invoice.findMany({
        where: { isDeleted: false },
        include: { client: { select: { companyName: true, clientCode: true } } },
        orderBy: { issueDate: 'desc' },
      });
      headers = ['Invoice Number', 'Type', 'Client', 'Issue Date', 'Due Date', 'Taxable', 'GST', 'Total', 'Paid', 'Balance', 'Status'];
      rows = items.map((i) => [
        i.invoiceNumber, i.invoiceType, i.client.companyName, i.issueDate.toISOString().slice(0, 10),
        i.dueDate.toISOString().slice(0, 10), toNumber(i.taxableAmount),
        toNumber(i.cgstTotal) + toNumber(i.sgstTotal) + toNumber(i.igstTotal),
        toNumber(i.totalAmount), toNumber(i.paidAmount), toNumber(i.balanceAmount), i.status,
      ]);
    } else if (entity === 'expenses') {
      const items = await prisma.expense.findMany({ where: { isDeleted: false }, orderBy: { expenseDate: 'desc' } });
      headers = ['Code', 'Date', 'Category', 'Title', 'Vendor', 'Amount', 'GST', 'Total', 'Mode'];
      rows = items.map((e) => [
        e.expenseCode, e.expenseDate.toISOString().slice(0, 10), e.category, e.title, e.vendorName,
        toNumber(e.amount), toNumber(e.gstAmount), toNumber(e.totalAmount), e.paymentMode,
      ]);
    } else {
      throw new AppError('Unsupported export entity', 400);
    }

    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="omniverse-${entity}.csv"`);
    res.send(csv);
  })
);

// Server-side PDF download for Invoices & Quotations
router.get(
  '/pdf/:docType/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const docType = String(req.params.docType);
    const id = String(req.params.id);
    const settings = await ensureSettings();

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${docType}-${id}.pdf"`);
    doc.pipe(res);

    // Header
    doc.fontSize(18).fillColor('#0B1426').text(settings.companyName, 40, 40);
    doc.fontSize(9).fillColor('#475569').text(settings.address, 40, 62);
    doc.text(`Phone: ${settings.phone} | Email: ${settings.email} | GSTIN: ${settings.gstin}`, 40, 75);
    doc.moveTo(40, 95).lineTo(555, 95).strokeColor('#CBD5E1').stroke();

    if (docType === 'invoice') {
      const inv = await prisma.invoice.findUnique({
        where: { id },
        include: { client: true, items: true },
      });
      if (!inv) {
        doc.end();
        return;
      }

      doc.fontSize(14).fillColor('#0B1426').text(`${inv.invoiceType.replace('_', ' ')}`, 40, 108);
      doc.fontSize(10).text(`Invoice No: ${inv.invoiceNumber}`, 40, 128);
      doc.text(`Date: ${inv.issueDate.toISOString().slice(0, 10)} | Due: ${inv.dueDate.toISOString().slice(0, 10)}`, 40, 143);
      doc.text(`Bill To: ${inv.client.companyName} (${inv.client.clientCode})`, 40, 165);
      if (inv.client.gstin) doc.text(`Client GSTIN: ${inv.client.gstin}`, 40, 179);

      let y = 210;
      doc.fontSize(9).fillColor('#0B1426').text('Item', 40, y).text('Qty', 280, y).text('Rate', 340, y).text('Taxable', 410, y).text('Total', 490, y);
      doc.moveTo(40, y + 14).lineTo(555, y + 14).stroke();
      y += 22;

      for (const it of inv.items) {
        doc.fillColor('#1E293B')
          .text(it.itemName, 40, y, { width: 230 })
          .text(String(it.quantity), 280, y)
          .text(toNumber(it.unitPrice).toFixed(2), 340, y)
          .text(toNumber(it.taxableAmount).toFixed(2), 410, y)
          .text(toNumber(it.totalAmount).toFixed(2), 490, y);
        y += 20;
      }

      y += 10;
      doc.moveTo(320, y).lineTo(555, y).stroke();
      y += 10;
      doc.text(`Subtotal: ${inv.currency} ${toNumber(inv.subtotal).toFixed(2)}`, 340, y);
      y += 15;
      doc.text(`Discount: ${inv.currency} ${toNumber(inv.discountTotal).toFixed(2)}`, 340, y);
      y += 15;
      if (inv.isInterState) {
        doc.text(`IGST: ${inv.currency} ${toNumber(inv.igstTotal).toFixed(2)}`, 340, y);
        y += 15;
      } else {
        doc.text(`CGST: ${inv.currency} ${toNumber(inv.cgstTotal).toFixed(2)}`, 340, y);
        y += 15;
        doc.text(`SGST: ${inv.currency} ${toNumber(inv.sgstTotal).toFixed(2)}`, 340, y);
        y += 15;
      }
      doc.fontSize(11).fillColor('#0B1426').text(`Grand Total: ${inv.currency} ${toNumber(inv.totalAmount).toFixed(2)}`, 340, y);
      y += 18;
      doc.fontSize(9).text(`Paid: ${inv.currency} ${toNumber(inv.paidAmount).toFixed(2)} | Balance: ${inv.currency} ${toNumber(inv.balanceAmount).toFixed(2)}`, 340, y);
    } else if (docType === 'quotation') {
      const q = await prisma.quotation.findUnique({
        where: { id },
        include: { client: true, items: true },
      });
      if (q) {
        doc.fontSize(14).fillColor('#0B1426').text('QUOTATION', 40, 108);
        doc.fontSize(10).text(`Quotation No: ${q.quotationNumber}`, 40, 128);
        doc.text(`Client: ${q.client.companyName} (${q.client.clientCode})`, 40, 145);
        let y = 180;
        for (const it of q.items) {
          doc.fontSize(9).text(`${it.itemName} x ${it.quantity} — ${q.currency} ${toNumber(it.totalAmount).toFixed(2)}`, 40, y);
          y += 18;
        }
        doc.fontSize(11).text(`Total Quotation Amount: ${q.currency} ${toNumber(q.totalAmount).toFixed(2)}`, 40, y + 15);
      }
    }

    doc.fontSize(8).fillColor('#64748B').text(`Generated by ${settings.companyName} Business Manager`, 40, 770);
    doc.end();
  })
);

export default router;
