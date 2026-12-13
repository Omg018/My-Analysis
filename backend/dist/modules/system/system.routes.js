"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const pdfkit_1 = __importDefault(require("pdfkit"));
const prisma_1 = require("../../config/prisma");
const env_1 = require("../../config/env");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const money_1 = require("../../utils/money");
const audit_1 = require("../../utils/audit");
const settings_routes_1 = require("../settings/settings.routes");
const router = (0, express_1.Router)();
// Global Search across Clients, Quotations, POs, Invoices, Projects, Employees
router.get('/search', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const q = (req.query.q || '').trim();
    if (!q)
        return res.json({ clients: [], quotations: [], invoices: [], projects: [], employees: [] });
    const [clients, quotations, invoices, projects, employees] = await Promise.all([
        prisma_1.prisma.client.findMany({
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
        prisma_1.prisma.quotation.findMany({
            where: { isDeleted: false, quotationNumber: { contains: q } },
            take: 5,
            select: { id: true, quotationNumber: true, totalAmount: true, status: true },
        }),
        prisma_1.prisma.invoice.findMany({
            where: { isDeleted: false, invoiceNumber: { contains: q } },
            take: 5,
            select: { id: true, invoiceNumber: true, totalAmount: true, status: true },
        }),
        prisma_1.prisma.project.findMany({
            where: { isDeleted: false, OR: [{ name: { contains: q } }, { projectCode: { contains: q } }] },
            take: 5,
            select: { id: true, projectCode: true, name: true, status: true },
        }),
        prisma_1.prisma.employee.findMany({
            where: { isDeleted: false, OR: [{ fullName: { contains: q } }, { employeeCode: { contains: q } }] },
            take: 5,
            select: { id: true, employeeCode: true, fullName: true, roleTitle: true },
        }),
    ]);
    res.json({ clients, quotations, invoices, projects, employees });
}));
// Dynamic Business Notifications Center
router.get('/notifications', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const now = new Date();
    const soon = new Date(now.getTime() + 30 * 86400000);
    const [overdueInvoices, pendingFollowUps, expiringSoftware] = await Promise.all([
        prisma_1.prisma.invoice.findMany({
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
        prisma_1.prisma.followUp.findMany({
            where: { status: 'PENDING', dueDate: { lte: soon } },
            include: { client: { select: { companyName: true } } },
            orderBy: { dueDate: 'asc' },
            take: 10,
        }),
        prisma_1.prisma.clientSoftware.findMany({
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
            message: `${i.client.companyName} owes ₹${(0, money_1.toNumber)(i.balanceAmount).toLocaleString('en-IN')}`,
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
}));
// Audit Trail
router.get('/audit-logs', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const logs = await prisma_1.prisma.auditLog.findMany({
        include: { user: { select: { fullName: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150,
    });
    res.json(logs);
}));
// Deleted Records Recovery Bin
router.get('/trash', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const [clients, quotations, invoices, expenses, projects] = await Promise.all([
        prisma_1.prisma.client.findMany({
            where: { isDeleted: true },
            select: { id: true, clientCode: true, companyName: true, deletedAt: true },
        }),
        prisma_1.prisma.quotation.findMany({
            where: { isDeleted: true },
            select: { id: true, quotationNumber: true, totalAmount: true, deletedAt: true },
        }),
        prisma_1.prisma.invoice.findMany({
            where: { isDeleted: true },
            select: { id: true, invoiceNumber: true, totalAmount: true, deletedAt: true },
        }),
        prisma_1.prisma.expense.findMany({
            where: { isDeleted: true },
            select: { id: true, expenseCode: true, title: true, totalAmount: true, deletedAt: true },
        }),
        prisma_1.prisma.project.findMany({
            where: { isDeleted: true },
            select: { id: true, projectCode: true, name: true, deletedAt: true },
        }),
    ]);
    res.json({ clients, quotations, invoices, expenses, projects });
}));
router.post('/trash/restore', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { entityType, id } = req.body;
    if (entityType === 'Client') {
        await prisma_1.prisma.client.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    }
    else if (entityType === 'Quotation') {
        await prisma_1.prisma.quotation.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    }
    else if (entityType === 'Invoice') {
        await prisma_1.prisma.invoice.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    }
    else if (entityType === 'Expense') {
        await prisma_1.prisma.expense.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    }
    else if (entityType === 'Project') {
        await prisma_1.prisma.project.update({ where: { id }, data: { isDeleted: false, deletedAt: null } });
    }
    else {
        throw new errorHandler_1.AppError('Unsupported entity type', 400);
    }
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'RESTORE',
        entityType,
        entityId: id,
        summary: `Restored deleted ${entityType} (${id})`,
    });
    res.json({ message: `${entityType} restored successfully` });
}));
// Database Backup & Restore
router.get('/backups', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const backups = await prisma_1.prisma.backupRecord.findMany({
        include: { createdBy: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
    });
    res.json(backups);
}));
router.post('/backups', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const dbPath = path_1.default.resolve(process.cwd(), 'prisma/dev.db');
    if (!fs_1.default.existsSync(dbPath)) {
        throw new errorHandler_1.AppError('SQLite database file not found for local backup', 404);
    }
    const fileName = `omniverse-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
    const destPath = path_1.default.join(env_1.env.backupDir, fileName);
    fs_1.default.copyFileSync(dbPath, destPath);
    const stat = fs_1.default.statSync(destPath);
    const record = await prisma_1.prisma.backupRecord.create({
        data: {
            fileName,
            filePath: destPath,
            sizeBytes: stat.size,
            backupType: 'MANUAL',
            createdById: req.user.id,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'BACKUP',
        entityType: 'BackupRecord',
        entityId: record.id,
        summary: `Created database backup ${fileName} (${stat.size} bytes)`,
    });
    res.status(201).json(record);
}));
router.post('/backups/:id/restore', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const record = await prisma_1.prisma.backupRecord.findUnique({ where: { id: String(req.params.id) } });
    if (!record || !fs_1.default.existsSync(record.filePath)) {
        throw new errorHandler_1.AppError('Backup file not found', 404);
    }
    const dbPath = path_1.default.resolve(process.cwd(), 'prisma/dev.db');
    fs_1.default.copyFileSync(record.filePath, dbPath);
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'RESTORE',
        entityType: 'BackupRecord',
        entityId: record.id,
        summary: `Restored database from backup ${record.fileName}`,
    });
    res.json({ message: 'Database restored from backup successfully' });
}));
// CSV Export endpoints for Clients, Invoices, Expenses, Leads
router.get('/export/:entity', auth_1.authenticate, (0, auth_1.requirePermission)('reports'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { entity } = req.params;
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let headers = [];
    let rows = [];
    if (entity === 'clients' || entity === 'leads') {
        const items = await prisma_1.prisma.client.findMany({
            where: { isDeleted: false, ...(entity === 'leads' ? { isLead: true } : {}) },
            orderBy: { createdAt: 'desc' },
        });
        headers = ['Client ID', 'Company Name', 'Owner', 'Mobile', 'Email', 'Category', 'City', 'State', 'Status', 'Lead Source', 'Created At'];
        rows = items.map((c) => [
            c.clientCode, c.companyName, c.ownerName, c.primaryMobile, c.email,
            c.customCategory || c.businessCategory, c.city, c.state, c.status, c.leadSource, c.createdAt.toISOString(),
        ]);
    }
    else if (entity === 'invoices') {
        const items = await prisma_1.prisma.invoice.findMany({
            where: { isDeleted: false },
            include: { client: { select: { companyName: true, clientCode: true } } },
            orderBy: { issueDate: 'desc' },
        });
        headers = ['Invoice Number', 'Type', 'Client', 'Issue Date', 'Due Date', 'Taxable', 'GST', 'Total', 'Paid', 'Balance', 'Status'];
        rows = items.map((i) => [
            i.invoiceNumber, i.invoiceType, i.client.companyName, i.issueDate.toISOString().slice(0, 10),
            i.dueDate.toISOString().slice(0, 10), (0, money_1.toNumber)(i.taxableAmount),
            (0, money_1.toNumber)(i.cgstTotal) + (0, money_1.toNumber)(i.sgstTotal) + (0, money_1.toNumber)(i.igstTotal),
            (0, money_1.toNumber)(i.totalAmount), (0, money_1.toNumber)(i.paidAmount), (0, money_1.toNumber)(i.balanceAmount), i.status,
        ]);
    }
    else if (entity === 'expenses') {
        const items = await prisma_1.prisma.expense.findMany({ where: { isDeleted: false }, orderBy: { expenseDate: 'desc' } });
        headers = ['Code', 'Date', 'Category', 'Title', 'Vendor', 'Amount', 'GST', 'Total', 'Mode'];
        rows = items.map((e) => [
            e.expenseCode, e.expenseDate.toISOString().slice(0, 10), e.category, e.title, e.vendorName,
            (0, money_1.toNumber)(e.amount), (0, money_1.toNumber)(e.gstAmount), (0, money_1.toNumber)(e.totalAmount), e.paymentMode,
        ]);
    }
    else {
        throw new errorHandler_1.AppError('Unsupported export entity', 400);
    }
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="omniverse-${entity}.csv"`);
    res.send(csv);
}));
// Server-side PDF download for Invoices & Quotations
router.get('/pdf/:docType/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const docType = String(req.params.docType);
    const id = String(req.params.id);
    const settings = await (0, settings_routes_1.ensureSettings)();
    const doc = new pdfkit_1.default({ size: 'A4', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${docType}-${id}.pdf"`);
    doc.pipe(res);
    // Header
    doc.fontSize(18).fillColor('#0B1426').text(settings.companyName, 40, 40);
    doc.fontSize(9).fillColor('#475569').text(settings.address, 40, 62);
    doc.text(`Phone: ${settings.phone} | Email: ${settings.email} | GSTIN: ${settings.gstin}`, 40, 75);
    doc.moveTo(40, 95).lineTo(555, 95).strokeColor('#CBD5E1').stroke();
    if (docType === 'invoice') {
        const inv = await prisma_1.prisma.invoice.findUnique({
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
        if (inv.client.gstin)
            doc.text(`Client GSTIN: ${inv.client.gstin}`, 40, 179);
        let y = 210;
        doc.fontSize(9).fillColor('#0B1426').text('Item', 40, y).text('Qty', 280, y).text('Rate', 340, y).text('Taxable', 410, y).text('Total', 490, y);
        doc.moveTo(40, y + 14).lineTo(555, y + 14).stroke();
        y += 22;
        for (const it of inv.items) {
            doc.fillColor('#1E293B')
                .text(it.itemName, 40, y, { width: 230 })
                .text(String(it.quantity), 280, y)
                .text((0, money_1.toNumber)(it.unitPrice).toFixed(2), 340, y)
                .text((0, money_1.toNumber)(it.taxableAmount).toFixed(2), 410, y)
                .text((0, money_1.toNumber)(it.totalAmount).toFixed(2), 490, y);
            y += 20;
        }
        y += 10;
        doc.moveTo(320, y).lineTo(555, y).stroke();
        y += 10;
        doc.text(`Subtotal: ${inv.currency} ${(0, money_1.toNumber)(inv.subtotal).toFixed(2)}`, 340, y);
        y += 15;
        doc.text(`Discount: ${inv.currency} ${(0, money_1.toNumber)(inv.discountTotal).toFixed(2)}`, 340, y);
        y += 15;
        if (inv.isInterState) {
            doc.text(`IGST: ${inv.currency} ${(0, money_1.toNumber)(inv.igstTotal).toFixed(2)}`, 340, y);
            y += 15;
        }
        else {
            doc.text(`CGST: ${inv.currency} ${(0, money_1.toNumber)(inv.cgstTotal).toFixed(2)}`, 340, y);
            y += 15;
            doc.text(`SGST: ${inv.currency} ${(0, money_1.toNumber)(inv.sgstTotal).toFixed(2)}`, 340, y);
            y += 15;
        }
        doc.fontSize(11).fillColor('#0B1426').text(`Grand Total: ${inv.currency} ${(0, money_1.toNumber)(inv.totalAmount).toFixed(2)}`, 340, y);
        y += 18;
        doc.fontSize(9).text(`Paid: ${inv.currency} ${(0, money_1.toNumber)(inv.paidAmount).toFixed(2)} | Balance: ${inv.currency} ${(0, money_1.toNumber)(inv.balanceAmount).toFixed(2)}`, 340, y);
    }
    else if (docType === 'quotation') {
        const q = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: { client: true, items: true },
        });
        if (q) {
            doc.fontSize(14).fillColor('#0B1426').text('QUOTATION', 40, 108);
            doc.fontSize(10).text(`Quotation No: ${q.quotationNumber}`, 40, 128);
            doc.text(`Client: ${q.client.companyName} (${q.client.clientCode})`, 40, 145);
            let y = 180;
            for (const it of q.items) {
                doc.fontSize(9).text(`${it.itemName} x ${it.quantity} — ${q.currency} ${(0, money_1.toNumber)(it.totalAmount).toFixed(2)}`, 40, y);
                y += 18;
            }
            doc.fontSize(11).text(`Total Quotation Amount: ${q.currency} ${(0, money_1.toNumber)(q.totalAmount).toFixed(2)}`, 40, y + 15);
        }
    }
    doc.fontSize(8).fillColor('#64748B').text(`Generated by ${settings.companyName} Business Manager`, 40, 770);
    doc.end();
}));
// Full JSON Data Export (All business modules)
router.get('/export-all', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const [settings, clients, products, plans, quotations, quotationItems, purchaseOrders, invoices, invoiceItems, payments, expenses, employees, payrollRecords, projects, referralPartners, commissions, campaigns, opportunities,] = await Promise.all([
        prisma_1.prisma.businessSettings.findUnique({ where: { id: 'default' } }),
        prisma_1.prisma.client.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.product.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.pricingPlan.findMany(),
        prisma_1.prisma.quotation.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.quotationItem.findMany(),
        prisma_1.prisma.purchaseOrder.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.invoice.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.invoiceItem.findMany(),
        prisma_1.prisma.payment.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.expense.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.employee.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.payrollRecord.findMany(),
        prisma_1.prisma.project.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.referralPartner.findMany(),
        prisma_1.prisma.commission.findMany(),
        prisma_1.prisma.campaign.findMany(),
        prisma_1.prisma.businessOpportunity.findMany(),
    ]);
    const payload = {
        exportedAt: new Date().toISOString(),
        version: '1.0',
        data: {
            settings,
            clients,
            products,
            plans,
            quotations,
            quotationItems,
            purchaseOrders,
            invoices,
            invoiceItems,
            payments,
            expenses,
            employees,
            payrollRecords,
            projects,
            referralPartners,
            commissions,
            campaigns,
            opportunities,
        },
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="omniverse-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(payload, null, 2));
}));
// Full JSON Data Import (upserts/merges exported data cleanly)
router.post('/import-all', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const raw = req.body?.data || req.body;
    if (!raw || typeof raw !== 'object') {
        throw new errorHandler_1.AppError('Invalid import payload', 400);
    }
    const counts = {};
    if (Array.isArray(raw.employees)) {
        let c = 0;
        for (const e of raw.employees) {
            await prisma_1.prisma.employee.upsert({
                where: { id: e.id },
                update: {},
                create: { ...e, joiningDate: e.joiningDate ? new Date(e.joiningDate) : new Date() },
            }).then(() => c++).catch(() => { });
        }
        counts.employees = c;
    }
    if (Array.isArray(raw.products)) {
        let c = 0;
        for (const p of raw.products) {
            await prisma_1.prisma.product.upsert({
                where: { id: p.id },
                update: {},
                create: p,
            }).then(() => c++).catch(() => { });
        }
        counts.products = c;
    }
    if (Array.isArray(raw.clients)) {
        let c = 0;
        for (const cl of raw.clients) {
            await prisma_1.prisma.client.upsert({
                where: { id: cl.id },
                update: {},
                create: {
                    ...cl,
                    assignedSalespersonId: null,
                    assignedDeveloperId: null,
                    referralPartnerId: null,
                    campaignId: null,
                    conversionDate: cl.conversionDate ? new Date(cl.conversionDate) : null,
                },
            }).then(() => c++).catch(() => { });
        }
        counts.clients = c;
    }
    if (Array.isArray(raw.expenses)) {
        let c = 0;
        for (const ex of raw.expenses) {
            await prisma_1.prisma.expense.upsert({
                where: { id: ex.id },
                update: {},
                create: {
                    ...ex,
                    projectId: null,
                    employeeId: null,
                    campaignId: null,
                    commissionId: null,
                    createdById: req.user.id,
                    expenseDate: ex.expenseDate ? new Date(ex.expenseDate) : new Date(),
                },
            }).then(() => c++).catch(() => { });
        }
        counts.expenses = c;
    }
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'SystemImport',
        entityId: 'import',
        summary: `Imported web app data: ${JSON.stringify(counts)}`,
    });
    res.json({ message: 'Data imported successfully', imported: counts });
}));
// Danger Zone: Wipe all business data when confirmed with "RESET"
router.post('/reset', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const confirmation = String(req.body?.confirmation || '').trim();
    if (confirmation !== 'RESET') {
        throw new errorHandler_1.AppError('Type exact word RESET to confirm wiping all business data.', 400);
    }
    await prisma_1.prisma.$transaction(async (tx) => {
        await tx.notification.deleteMany({});
        await tx.auditLog.deleteMany({});
        await tx.projectTask.deleteMany({});
        await tx.projectMilestone.deleteMany({});
        await tx.projectAssignment.deleteMany({});
        await tx.expense.deleteMany({});
        await tx.commission.deleteMany({});
        await tx.payment.deleteMany({});
        await tx.invoiceItem.deleteMany({});
        await tx.invoice.deleteMany({});
        await tx.purchaseOrderItem.deleteMany({});
        await tx.purchaseOrder.deleteMany({});
        await tx.quotationItem.deleteMany({});
        await tx.quotation.deleteMany({});
        await tx.clientSoftware.deleteMany({});
        await tx.clientDocument.deleteMany({});
        await tx.followUp.deleteMany({});
        await tx.clientInteraction.deleteMany({});
        await tx.clientStatusHistory.deleteMany({});
        await tx.project.deleteMany({});
        await tx.client.deleteMany({});
        await tx.referralPartner.deleteMany({});
        await tx.campaign.deleteMany({});
        await tx.businessOpportunity.deleteMany({});
        await tx.payrollRecord.deleteMany({});
        await tx.pricingPlan.deleteMany({});
        await tx.product.deleteMany({});
        await tx.user.updateMany({ data: { employeeId: null } });
        await tx.employee.deleteMany({});
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'DELETE',
        entityType: 'SystemReset',
        entityId: 'wipe',
        summary: 'Performed factory RESET wiping all business data records',
    });
    res.json({ message: 'All business data has been wiped cleanly. Owner account & settings preserved.' });
}));
exports.default = router;
