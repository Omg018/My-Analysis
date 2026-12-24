import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { INVOICE_TYPES, REVENUE_CATEGORIES } from '../../types/enums';
import { calculateDocumentTotals, resolveDateRange, roundMoney, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

const invoiceItemSchema = z.object({
  productId: z.string().optional().nullable(),
  planId: z.string().optional().nullable(),
  itemName: z.string().min(1),
  description: z.string().optional().nullable(),
  quantity: z.number().positive().default(1),
  unitPrice: z.number().min(0),
  discountAmount: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  gstRate: z.number().min(0).max(100).optional(),
});

const invoiceSchema = z.object({
  invoiceType: z.enum(INVOICE_TYPES).default('TAX_INVOICE'),
  revenueCategory: z.enum(REVENUE_CATEGORIES).default('SOFTWARE_SALES'),
  clientId: z.string(),
  quotationId: z.string().optional().nullable(),
  purchaseOrderId: z.string().optional().nullable(),
  parentInvoiceId: z.string().optional().nullable(),
  issueDate: z.string().optional(),
  dueDate: z.string(),
  status: z.enum(['DRAFT', 'ISSUED']).default('ISSUED'),
  currency: z.string().default('INR'),
  exchangeRate: z.number().positive().default(1),
  isInterState: z.boolean().optional(),
  discountReason: z.string().optional().nullable(),
  discountApprovedBy: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isRecurring: z.boolean().default(false),
  recurringCycle: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']).optional().nullable(),
  nextRecurringDate: z.string().optional().nullable(),
  allowCreditLimitOverride: z.boolean().default(false),
  items: z.array(invoiceItemSchema).min(1),
});

router.get(
  '/',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const { status, invoiceType, clientId, search, overdueOnly, preset, from, to, day, month, year } = req.query as Record<
      string,
      string | undefined
    >;

    const settings = await ensureSettings();
    const { startDate, endDate } = resolveDateRange(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const now = new Date();
    const invoices = await prisma.invoice.findMany({
      where: {
        isDeleted: false,
        ...(status ? { status } : {}),
        ...(invoiceType ? { invoiceType } : {}),
        ...(clientId ? { clientId } : {}),
        ...(startDate || endDate
          ? { issueDate: { ...(startDate ? { gte: startDate } : {}), ...(endDate ? { lte: endDate } : {}) } }
          : {}),
        ...(overdueOnly === 'true'
          ? {
              dueDate: { lt: now },
              balanceAmount: { gt: 0 },
              status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
            }
          : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search } },
                { client: { companyName: { contains: search } } },
              ],
            }
          : {}),
      },
      include: {
        client: {
          select: {
            id: true,
            clientCode: true,
            companyName: true,
            primaryMobile: true,
            email: true,
            gstin: true,
            state: true,
            city: true,
            creditLimit: true,
          },
        },
        items: true,
        payments: { where: { isDeleted: false }, orderBy: { paymentDate: 'desc' } },
      },
      orderBy: { issueDate: 'desc' },
    });

    res.json(
      invoices.map((inv) => {
        const isOverdue =
          inv.status !== 'PAID' &&
          inv.status !== 'CANCELLED' &&
          inv.status !== 'DRAFT' &&
          toNumber(inv.balanceAmount) > 0 &&
          new Date(inv.dueDate) < now;
        const overdueDays = isOverdue
          ? Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86400000)
          : 0;

        return {
          ...inv,
          subtotal: toNumber(inv.subtotal),
          discountTotal: toNumber(inv.discountTotal),
          taxableAmount: toNumber(inv.taxableAmount),
          cgstTotal: toNumber(inv.cgstTotal),
          sgstTotal: toNumber(inv.sgstTotal),
          igstTotal: toNumber(inv.igstTotal),
          totalAmount: toNumber(inv.totalAmount),
          paidAmount: toNumber(inv.paidAmount),
          balanceAmount: toNumber(inv.balanceAmount),
          isOverdue,
          overdueDays,
        };
      })
    );
  })
);

router.get(
  '/:id',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const invoice = await prisma.invoice.findUnique({
      where: { id: String(req.params.id) },
      include: {
        client: true,
        quotation: { select: { id: true, quotationNumber: true } },
        purchaseOrder: { select: { id: true, poRecordId: true, customerPoNumber: true } },
        items: { include: { product: true, plan: true } },
        payments: { where: { isDeleted: false }, orderBy: { paymentDate: 'desc' } },
        commissions: true,
      },
    });
    if (!invoice) throw new AppError('Invoice not found', 404);
    res.json(invoice);
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const data = invoiceSchema.parse(req.body);
    const [client, settings] = await Promise.all([
      prisma.client.findUnique({ where: { id: data.clientId } }),
      ensureSettings(),
    ]);
    if (!client) throw new AppError('Client not found', 404);

    const isInterState =
      data.isInterState ??
      Boolean(
        client.state &&
          settings.state &&
          client.state.trim().toLowerCase() !== settings.state.trim().toLowerCase()
      );

    const totals = calculateDocumentTotals(data.items, isInterState, settings.defaultGstRate);

    // Credit limit check for credit-eligible invoices
    let creditWarning: string | null = null;
    const creditLimit = toDecimal(client.creditLimit);
    if (
      creditLimit.gt(0) &&
      data.invoiceType !== 'PROFORMA' &&
      data.invoiceType !== 'CREDIT_NOTE' &&
      data.status !== 'DRAFT'
    ) {
      const openInvoices = await prisma.invoice.findMany({
        where: {
          clientId: client.id,
          isDeleted: false,
          status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
          invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
        },
        select: { balanceAmount: true },
      });
      const currentUsed = openInvoices.reduce(
        (acc, inv) => acc.plus(toDecimal(inv.balanceAmount)),
        toDecimal(0)
      );
      const projected = currentUsed.plus(totals.totalAmount);
      if (projected.gt(creditLimit)) {
        creditWarning = `Client credit limit (₹${creditLimit.toFixed(2)}) exceeded: projected outstanding ₹${projected.toFixed(2)}`;
        if (!data.allowCreditLimitOverride) {
          return res.status(422).json({
            error: creditWarning,
            code: 'CREDIT_LIMIT_EXCEEDED',
            creditLimit: creditLimit.toNumber(),
            currentUsed: currentUsed.toNumber(),
            projected: projected.toNumber(),
          });
        }
      }
    }

    const invoiceNumber = await generateNextCode('invoice');
    const created = await prisma.invoice.create({
      data: {
        invoiceNumber,
        invoiceType: data.invoiceType,
        revenueCategory: data.revenueCategory,
        clientId: data.clientId,
        quotationId: data.quotationId || null,
        purchaseOrderId: data.purchaseOrderId || null,
        parentInvoiceId: data.parentInvoiceId || null,
        issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
        dueDate: new Date(data.dueDate),
        status: data.status,
        currency: data.currency,
        exchangeRate: data.exchangeRate,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        discountReason: data.discountReason,
        discountApprovedBy: data.discountApprovedBy,
        taxableAmount: totals.taxableAmount,
        isInterState,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        totalAmount: totals.totalAmount,
        paidAmount: 0,
        balanceAmount: totals.totalAmount,
        paymentTerms: data.paymentTerms ?? settings.defaultPaymentTerms,
        notes: data.notes,
        isRecurring: data.isRecurring,
        recurringCycle: data.recurringCycle || null,
        nextRecurringDate: data.nextRecurringDate ? new Date(data.nextRecurringDate) : null,
        createdById: req.user!.id,
        items: {
          create: totals.items.map((calc, idx) => ({
            productId: data.items[idx].productId || null,
            planId: data.items[idx].planId || null,
            itemName: data.items[idx].itemName,
            description: data.items[idx].description || null,
            quantity: calc.quantity,
            unitPrice: calc.unitPrice,
            discountAmount: calc.discountAmount,
            discountPercent: calc.discountPercent,
            taxableAmount: calc.taxableAmount,
            gstRate: calc.gstRate,
            cgst: calc.cgst,
            sgst: calc.sgst,
            igst: calc.igst,
            totalAmount: calc.totalAmount,
          })),
        },
      },
      include: { items: true, client: true },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Invoice',
      entityId: created.id,
      summary: `Created ${created.invoiceType} ${created.invoiceNumber} for ${client.companyName} (Total: ${roundMoney(created.totalAmount).toFixed(2)})`,
    });

    res.status(201).json({ ...created, creditWarning });
  })
);

// Cancel invoice (Rule 12: Cancelled invoices remain in audit history)
router.post(
  '/:id/cancel',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const { reason } = z.object({ reason: z.string().min(2) }).parse(req.body);
    const existing = await prisma.invoice.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Invoice not found', 404);
    if (existing.status === 'CANCELLED') {
      throw new AppError('Invoice is already cancelled', 400);
    }

    const updated = await prisma.invoice.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        cancelReason: reason,
        cancelledAt: new Date(),
        balanceAmount: 0,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CANCEL',
      entityType: 'Invoice',
      entityId: updated.id,
      summary: `Cancelled invoice ${updated.invoiceNumber}. Reason: ${reason}`,
      oldValues: { status: existing.status, balanceAmount: existing.balanceAmount },
      newValues: { status: 'CANCELLED', cancelReason: reason },
    });

    res.json(updated);
  })
);

// Edit invoice (notes, dueDate, status, paymentTerms, or items if unpaid)
router.put(
  '/:id',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.invoice.findUnique({ where: { id } });
    if (!existing) throw new AppError('Invoice not found', 404);
    if (existing.status === 'CANCELLED') {
      throw new AppError('Cancelled invoices cannot be edited', 400);
    }

    const schema = z.object({
      dueDate: z.string().optional(),
      invoiceType: z.enum(INVOICE_TYPES).optional(),
      revenueCategory: z.enum(REVENUE_CATEGORIES).optional(),
      paymentTerms: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      status: z.enum(['DRAFT', 'ISSUED']).optional(),
      items: z.array(invoiceItemSchema).min(1).optional(),
    });
    const data = schema.parse(req.body);

    if (data.items && toNumber(existing.paidAmount) > 0) {
      throw new AppError('Cannot replace line items after payments have been recorded', 400);
    }

    const settings = await ensureSettings();
    let totalsUpdate: Record<string, unknown> = {};
    if (data.items) {
      const totals = calculateDocumentTotals(data.items, existing.isInterState, settings.defaultGstRate);
      totalsUpdate = {
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxableAmount: totals.taxableAmount,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        totalAmount: totals.totalAmount,
        balanceAmount: totals.totalAmount,
      };
      await prisma.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await prisma.invoiceItem.createMany({
        data: totals.items.map((calc, idx) => ({
          invoiceId: id,
          productId: data.items![idx].productId || null,
          planId: data.items![idx].planId || null,
          itemName: data.items![idx].itemName,
          description: data.items![idx].description || null,
          quantity: calc.quantity,
          unitPrice: calc.unitPrice,
          discountAmount: calc.discountAmount,
          discountPercent: calc.discountPercent,
          taxableAmount: calc.taxableAmount,
          gstRate: calc.gstRate,
          cgst: calc.cgst,
          sgst: calc.sgst,
          igst: calc.igst,
          totalAmount: calc.totalAmount,
        })),
      });
    }

    const updated = await prisma.invoice.update({
      where: { id },
      data: {
        ...(data.dueDate ? { dueDate: new Date(data.dueDate) } : {}),
        ...(data.invoiceType ? { invoiceType: data.invoiceType } : {}),
        ...(data.revenueCategory ? { revenueCategory: data.revenueCategory } : {}),
        ...(data.paymentTerms !== undefined ? { paymentTerms: data.paymentTerms } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.status ? { status: data.status } : {}),
        ...totalsUpdate,
      },
      include: { items: true, client: true },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'Invoice',
      entityId: id,
      summary: `Updated invoice ${updated.invoiceNumber}`,
    });

    res.json(updated);
  })
);

// Soft delete invoice (moves to Trash Recovery Bin)
router.delete(
  '/:id',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const deleted = await prisma.invoice.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'Invoice',
      entityId: deleted.id,
      summary: `Moved invoice ${deleted.invoiceNumber} to trash`,
    });
    res.json({ message: 'Invoice moved to trash', id: deleted.id });
  })
);

// Credit summary across clients
router.get(
  '/credit/overview',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (_req, res) => {
    const clients = await prisma.client.findMany({
      where: { isDeleted: false, isLead: false },
      include: {
        invoices: {
          where: {
            isDeleted: false,
            status: { notIn: ['CANCELLED', 'DRAFT'] },
            invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
          },
        },
      },
    });

    const now = new Date();
    const summary = clients
      .map((c) => {
        const creditLimit = toNumber(c.creditLimit);
        let outstanding = 0;
        let overdueAmount = 0;
        let maxOverdueDays = 0;
        let earliestDueDate: Date | null = null;

        for (const inv of c.invoices) {
          const bal = toNumber(inv.balanceAmount);
          if (bal > 0) {
            outstanding += bal;
            const due = new Date(inv.dueDate);
            if (!earliestDueDate || due < earliestDueDate) earliestDueDate = due;
            if (due < now) {
              overdueAmount += bal;
              const days = Math.floor((now.getTime() - due.getTime()) / 86400000);
              if (days > maxOverdueDays) maxOverdueDays = days;
            }
          }
        }

        return {
          clientId: c.id,
          clientCode: c.clientCode,
          companyName: c.companyName,
          primaryMobile: c.primaryMobile,
          creditLimit,
          creditPeriodDays: c.creditPeriodDays,
          totalCreditUsed: Number(outstanding.toFixed(2)),
          outstandingAmount: Number(outstanding.toFixed(2)),
          availableCredit: Number(Math.max(creditLimit - outstanding, 0).toFixed(2)),
          overLimit: creditLimit > 0 && outstanding > creditLimit,
          overdueAmount: Number(overdueAmount.toFixed(2)),
          maxOverdueDays,
          earliestDueDate,
        };
      })
      .filter((row) => row.creditLimit > 0 || row.outstandingAmount > 0);

    res.json(summary);
  })
);

export default router;
