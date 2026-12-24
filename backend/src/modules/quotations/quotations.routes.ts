import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { QUOTATION_STATUSES } from '../../types/enums';
import { calculateDocumentTotals, resolveDateRange, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

const quoteItemSchema = z.object({
  productId: z.string().optional().nullable(),
  planId: z.string().optional().nullable(),
  itemName: z.string().min(1),
  planName: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  quantity: z.number().positive().default(1),
  unitPrice: z.number().min(0),
  discountAmount: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  gstRate: z.number().min(0).max(100).optional(),
});

const quotationSchema = z.object({
  clientId: z.string(),
  issueDate: z.string().optional(),
  expiryDate: z.string(),
  status: z.enum(QUOTATION_STATUSES).default('DRAFT'),
  currency: z.string().default('INR'),
  exchangeRate: z.number().positive().default(1),
  isInterState: z.boolean().optional(),
  discountReason: z.string().optional().nullable(),
  discountApprovedBy: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  termsAndConditions: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  items: z.array(quoteItemSchema).min(1),
});

router.get(
  '/',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const { status, clientId, search, preset, from, to, day, month, year } = req.query as Record<string, string | undefined>;
    const settings = await ensureSettings();
    const { startDate, endDate } = resolveDateRange(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const quotes = await prisma.quotation.findMany({
      where: {
        isDeleted: false,
        ...(status ? { status } : {}),
        ...(clientId ? { clientId } : {}),
        ...(startDate || endDate
          ? { issueDate: { ...(startDate ? { gte: startDate } : {}), ...(endDate ? { lte: endDate } : {}) } }
          : {}),
        ...(search
          ? {
              OR: [
                { quotationNumber: { contains: search } },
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
          },
        },
        items: true,
      },
      orderBy: { issueDate: 'desc' },
    });

    res.json(
      quotes.map((q) => ({
        ...q,
        subtotal: toNumber(q.subtotal),
        discountTotal: toNumber(q.discountTotal),
        taxableAmount: toNumber(q.taxableAmount),
        cgstTotal: toNumber(q.cgstTotal),
        sgstTotal: toNumber(q.sgstTotal),
        igstTotal: toNumber(q.igstTotal),
        totalAmount: toNumber(q.totalAmount),
        items: q.items.map((it) => ({
          ...it,
          quantity: Number(it.quantity),
          unitPrice: toNumber(it.unitPrice),
          discountAmount: toNumber(it.discountAmount),
          discountPercent: toNumber(it.discountPercent),
          taxableAmount: toNumber(it.taxableAmount),
          gstRate: toNumber(it.gstRate),
          cgst: toNumber(it.cgst),
          sgst: toNumber(it.sgst),
          igst: toNumber(it.igst),
          totalAmount: toNumber(it.totalAmount),
        })),
      }))
    );
  })
);

router.get(
  '/:id',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const quote = await prisma.quotation.findUnique({
      where: { id: String(req.params.id) },
      include: {
        client: true,
        items: { include: { product: true, plan: true } },
        invoices: { select: { id: true, invoiceNumber: true, status: true } },
        purchaseOrders: { select: { id: true, poRecordId: true, customerPoNumber: true } },
      },
    });
    if (!quote) throw new AppError('Quotation not found', 404);
    res.json(quote);
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const data = quotationSchema.parse(req.body);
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
    const quotationNumber = await generateNextCode('quotation');

    const created = await prisma.quotation.create({
      data: {
        quotationNumber,
        clientId: data.clientId,
        issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
        expiryDate: new Date(data.expiryDate),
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
        paymentTerms: data.paymentTerms ?? settings.defaultPaymentTerms,
        termsAndConditions: data.termsAndConditions ?? settings.defaultTermsConditions,
        notes: data.notes,
        createdById: req.user!.id,
        items: {
          create: totals.items.map((calc, idx) => ({
            productId: data.items[idx].productId || null,
            planId: data.items[idx].planId || null,
            itemName: data.items[idx].itemName,
            planName: data.items[idx].planName || null,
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
      entityType: 'Quotation',
      entityId: created.id,
      summary: `Created quotation ${created.quotationNumber} for ${client.companyName}`,
    });

    res.status(201).json(created);
  })
);

router.put(
  '/:id',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.quotation.findUnique({ where: { id } });
    if (!existing) throw new AppError('Quotation not found', 404);

    const data = quotationSchema.partial().parse(req.body);
    const settings = await ensureSettings();
    let totalsUpdate: Record<string, unknown> = {};

    if (data.items && data.items.length > 0) {
      const isInterState = data.isInterState ?? existing.isInterState;
      const totals = calculateDocumentTotals(data.items, isInterState, settings.defaultGstRate);
      totalsUpdate = {
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxableAmount: totals.taxableAmount,
        isInterState,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        totalAmount: totals.totalAmount,
      };
      await prisma.quotationItem.deleteMany({ where: { quotationId: id } });
      await prisma.quotationItem.createMany({
        data: totals.items.map((calc, idx) => ({
          quotationId: id,
          productId: data.items![idx].productId || null,
          planId: data.items![idx].planId || null,
          itemName: data.items![idx].itemName,
          planName: data.items![idx].planName || null,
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

    const updated = await prisma.quotation.update({
      where: { id },
      data: {
        ...(data.expiryDate ? { expiryDate: new Date(data.expiryDate) } : {}),
        ...(data.status ? { status: data.status } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.discountReason !== undefined ? { discountReason: data.discountReason } : {}),
        ...(data.discountApprovedBy !== undefined ? { discountApprovedBy: data.discountApprovedBy } : {}),
        ...totalsUpdate,
      },
      include: { items: true, client: true },
    });

    res.json(updated);
  })
);

router.patch(
  '/:id/status',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(QUOTATION_STATUSES) }).parse(req.body);
    const updated = await prisma.quotation.update({
      where: { id: String(req.params.id) },
      data: { status },
    });
    res.json(updated);
  })
);

// Convert accepted quotation into an Invoice without re-entering details
router.post(
  '/:id/convert-to-invoice',
  authenticate,
  requirePermission('invoices'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      invoiceType: z.enum(['TAX_INVOICE', 'PROFORMA', 'ADVANCE', 'FINAL']).default('TAX_INVOICE'),
      revenueCategory: z.string().default('SOFTWARE_SALES'),
      dueDate: z.string().optional(),
    });
    const opts = schema.parse(req.body || {});

    const quote = await prisma.quotation.findUnique({
      where: { id: String(req.params.id) },
      include: { items: true, client: true },
    });
    if (!quote) throw new AppError('Quotation not found', 404);
    if (quote.status === 'CONVERTED') {
      throw new AppError('Quotation has already been converted to an invoice', 400);
    }

    const invoiceNumber = await generateNextCode('invoice');
    const dueDate = opts.dueDate
      ? new Date(opts.dueDate)
      : new Date(Date.now() + (quote.client.creditPeriodDays || 15) * 86400000);

    const invoice = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.create({
        data: {
          invoiceNumber,
          invoiceType: opts.invoiceType,
          revenueCategory: opts.revenueCategory,
          clientId: quote.clientId,
          quotationId: quote.id,
          issueDate: new Date(),
          dueDate,
          status: 'ISSUED',
          currency: quote.currency,
          exchangeRate: quote.exchangeRate,
          subtotal: quote.subtotal,
          discountTotal: quote.discountTotal,
          discountReason: quote.discountReason,
          discountApprovedBy: quote.discountApprovedBy,
          taxableAmount: quote.taxableAmount,
          isInterState: quote.isInterState,
          cgstTotal: quote.cgstTotal,
          sgstTotal: quote.sgstTotal,
          igstTotal: quote.igstTotal,
          totalAmount: quote.totalAmount,
          paidAmount: 0,
          balanceAmount: quote.totalAmount,
          paymentTerms: quote.paymentTerms,
          notes: quote.notes,
          createdById: req.user!.id,
          items: {
            create: quote.items.map((it) => ({
              productId: it.productId,
              planId: it.planId,
              itemName: it.itemName,
              description: it.description,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              discountAmount: it.discountAmount,
              discountPercent: it.discountPercent,
              taxableAmount: it.taxableAmount,
              gstRate: it.gstRate,
              cgst: it.cgst,
              sgst: it.sgst,
              igst: it.igst,
              totalAmount: it.totalAmount,
            })),
          },
        },
        include: { items: true },
      });

      await tx.quotation.update({
        where: { id: quote.id },
        data: { status: 'CONVERTED' },
      });

      return inv;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Invoice',
      entityId: invoice.id,
      summary: `Converted quotation ${quote.quotationNumber} to invoice ${invoice.invoiceNumber}`,
    });

    res.status(201).json(invoice);
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('quotations'),
  asyncHandler(async (req, res) => {
    const deleted = await prisma.quotation.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Quotation moved to trash', id: deleted.id });
  })
);

export default router;
