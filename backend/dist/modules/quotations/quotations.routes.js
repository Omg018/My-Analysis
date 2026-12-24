"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const settings_routes_1 = require("../settings/settings.routes");
const router = (0, express_1.Router)();
const quoteItemSchema = zod_1.z.object({
    productId: zod_1.z.string().optional().nullable(),
    planId: zod_1.z.string().optional().nullable(),
    itemName: zod_1.z.string().min(1),
    planName: zod_1.z.string().optional().nullable(),
    description: zod_1.z.string().optional().nullable(),
    quantity: zod_1.z.number().positive().default(1),
    unitPrice: zod_1.z.number().min(0),
    discountAmount: zod_1.z.number().min(0).default(0),
    discountPercent: zod_1.z.number().min(0).max(100).default(0),
    gstRate: zod_1.z.number().min(0).max(100).optional(),
});
const quotationSchema = zod_1.z.object({
    clientId: zod_1.z.string(),
    issueDate: zod_1.z.string().optional(),
    expiryDate: zod_1.z.string(),
    status: zod_1.z.enum(enums_1.QUOTATION_STATUSES).default('DRAFT'),
    currency: zod_1.z.string().default('INR'),
    exchangeRate: zod_1.z.number().positive().default(1),
    isInterState: zod_1.z.boolean().optional(),
    discountReason: zod_1.z.string().optional().nullable(),
    discountApprovedBy: zod_1.z.string().optional().nullable(),
    paymentTerms: zod_1.z.string().optional().nullable(),
    termsAndConditions: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
    items: zod_1.z.array(quoteItemSchema).min(1),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status, clientId, search, preset, from, to, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const quotes = await prisma_1.prisma.quotation.findMany({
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
    res.json(quotes.map((q) => ({
        ...q,
        subtotal: (0, money_1.toNumber)(q.subtotal),
        discountTotal: (0, money_1.toNumber)(q.discountTotal),
        taxableAmount: (0, money_1.toNumber)(q.taxableAmount),
        cgstTotal: (0, money_1.toNumber)(q.cgstTotal),
        sgstTotal: (0, money_1.toNumber)(q.sgstTotal),
        igstTotal: (0, money_1.toNumber)(q.igstTotal),
        totalAmount: (0, money_1.toNumber)(q.totalAmount),
        items: q.items.map((it) => ({
            ...it,
            quantity: Number(it.quantity),
            unitPrice: (0, money_1.toNumber)(it.unitPrice),
            discountAmount: (0, money_1.toNumber)(it.discountAmount),
            discountPercent: (0, money_1.toNumber)(it.discountPercent),
            taxableAmount: (0, money_1.toNumber)(it.taxableAmount),
            gstRate: (0, money_1.toNumber)(it.gstRate),
            cgst: (0, money_1.toNumber)(it.cgst),
            sgst: (0, money_1.toNumber)(it.sgst),
            igst: (0, money_1.toNumber)(it.igst),
            totalAmount: (0, money_1.toNumber)(it.totalAmount),
        })),
    })));
}));
router.get('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const quote = await prisma_1.prisma.quotation.findUnique({
        where: { id: String(req.params.id) },
        include: {
            client: true,
            items: { include: { product: true, plan: true } },
            invoices: { select: { id: true, invoiceNumber: true, status: true } },
            purchaseOrders: { select: { id: true, poRecordId: true, customerPoNumber: true } },
        },
    });
    if (!quote)
        throw new errorHandler_1.AppError('Quotation not found', 404);
    res.json(quote);
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = quotationSchema.parse(req.body);
    const [client, settings] = await Promise.all([
        prisma_1.prisma.client.findUnique({ where: { id: data.clientId } }),
        (0, settings_routes_1.ensureSettings)(),
    ]);
    if (!client)
        throw new errorHandler_1.AppError('Client not found', 404);
    const isInterState = data.isInterState ??
        Boolean(client.state &&
            settings.state &&
            client.state.trim().toLowerCase() !== settings.state.trim().toLowerCase());
    const totals = (0, money_1.calculateDocumentTotals)(data.items, isInterState, settings.defaultGstRate);
    const quotationNumber = await (0, numbering_1.generateNextCode)('quotation');
    const created = await prisma_1.prisma.quotation.create({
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
            createdById: req.user.id,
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Quotation',
        entityId: created.id,
        summary: `Created quotation ${created.quotationNumber} for ${client.companyName}`,
    });
    res.status(201).json(created);
}));
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma_1.prisma.quotation.findUnique({ where: { id } });
    if (!existing)
        throw new errorHandler_1.AppError('Quotation not found', 404);
    const data = quotationSchema.partial().parse(req.body);
    const settings = await (0, settings_routes_1.ensureSettings)();
    let totalsUpdate = {};
    if (data.items && data.items.length > 0) {
        const isInterState = data.isInterState ?? existing.isInterState;
        const totals = (0, money_1.calculateDocumentTotals)(data.items, isInterState, settings.defaultGstRate);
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
        await prisma_1.prisma.quotationItem.deleteMany({ where: { quotationId: id } });
        await prisma_1.prisma.quotationItem.createMany({
            data: totals.items.map((calc, idx) => ({
                quotationId: id,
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
        });
    }
    const updated = await prisma_1.prisma.quotation.update({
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
}));
router.patch('/:id/status', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status } = zod_1.z.object({ status: zod_1.z.enum(enums_1.QUOTATION_STATUSES) }).parse(req.body);
    const updated = await prisma_1.prisma.quotation.update({
        where: { id: String(req.params.id) },
        data: { status },
    });
    res.json(updated);
}));
// Convert accepted quotation into an Invoice without re-entering details
router.post('/:id/convert-to-invoice', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const schema = zod_1.z.object({
        invoiceType: zod_1.z.enum(['TAX_INVOICE', 'PROFORMA', 'ADVANCE', 'FINAL']).default('TAX_INVOICE'),
        revenueCategory: zod_1.z.string().default('SOFTWARE_SALES'),
        dueDate: zod_1.z.string().optional(),
    });
    const opts = schema.parse(req.body || {});
    const quote = await prisma_1.prisma.quotation.findUnique({
        where: { id: String(req.params.id) },
        include: { items: true, client: true },
    });
    if (!quote)
        throw new errorHandler_1.AppError('Quotation not found', 404);
    if (quote.status === 'CONVERTED') {
        throw new errorHandler_1.AppError('Quotation has already been converted to an invoice', 400);
    }
    const invoiceNumber = await (0, numbering_1.generateNextCode)('invoice');
    const dueDate = opts.dueDate
        ? new Date(opts.dueDate)
        : new Date(Date.now() + (quote.client.creditPeriodDays || 15) * 86400000);
    const invoice = await prisma_1.prisma.$transaction(async (tx) => {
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
                createdById: req.user.id,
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Invoice',
        entityId: invoice.id,
        summary: `Converted quotation ${quote.quotationNumber} to invoice ${invoice.invoiceNumber}`,
    });
    res.status(201).json(invoice);
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('quotations'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const deleted = await prisma_1.prisma.quotation.update({
        where: { id: String(req.params.id) },
        data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Quotation moved to trash', id: deleted.id });
}));
exports.default = router;
