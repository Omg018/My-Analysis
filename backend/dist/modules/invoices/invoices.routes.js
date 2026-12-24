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
const invoiceItemSchema = zod_1.z.object({
    productId: zod_1.z.string().optional().nullable(),
    planId: zod_1.z.string().optional().nullable(),
    itemName: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    quantity: zod_1.z.number().positive().default(1),
    unitPrice: zod_1.z.number().min(0),
    discountAmount: zod_1.z.number().min(0).default(0),
    discountPercent: zod_1.z.number().min(0).max(100).default(0),
    gstRate: zod_1.z.number().min(0).max(100).optional(),
});
const invoiceSchema = zod_1.z.object({
    invoiceType: zod_1.z.enum(enums_1.INVOICE_TYPES).default('TAX_INVOICE'),
    revenueCategory: zod_1.z.enum(enums_1.REVENUE_CATEGORIES).default('SOFTWARE_SALES'),
    clientId: zod_1.z.string(),
    quotationId: zod_1.z.string().optional().nullable(),
    purchaseOrderId: zod_1.z.string().optional().nullable(),
    parentInvoiceId: zod_1.z.string().optional().nullable(),
    issueDate: zod_1.z.string().optional(),
    dueDate: zod_1.z.string(),
    status: zod_1.z.enum(['DRAFT', 'ISSUED']).default('ISSUED'),
    currency: zod_1.z.string().default('INR'),
    exchangeRate: zod_1.z.number().positive().default(1),
    isInterState: zod_1.z.boolean().optional(),
    discountReason: zod_1.z.string().optional().nullable(),
    discountApprovedBy: zod_1.z.string().optional().nullable(),
    paymentTerms: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
    isRecurring: zod_1.z.boolean().default(false),
    recurringCycle: zod_1.z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']).optional().nullable(),
    nextRecurringDate: zod_1.z.string().optional().nullable(),
    allowCreditLimitOverride: zod_1.z.boolean().default(false),
    items: zod_1.z.array(invoiceItemSchema).min(1),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status, invoiceType, clientId, search, overdueOnly, preset, from, to, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const now = new Date();
    const invoices = await prisma_1.prisma.invoice.findMany({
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
    res.json(invoices.map((inv) => {
        const isOverdue = inv.status !== 'PAID' &&
            inv.status !== 'CANCELLED' &&
            inv.status !== 'DRAFT' &&
            (0, money_1.toNumber)(inv.balanceAmount) > 0 &&
            new Date(inv.dueDate) < now;
        const overdueDays = isOverdue
            ? Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86400000)
            : 0;
        return {
            ...inv,
            subtotal: (0, money_1.toNumber)(inv.subtotal),
            discountTotal: (0, money_1.toNumber)(inv.discountTotal),
            taxableAmount: (0, money_1.toNumber)(inv.taxableAmount),
            cgstTotal: (0, money_1.toNumber)(inv.cgstTotal),
            sgstTotal: (0, money_1.toNumber)(inv.sgstTotal),
            igstTotal: (0, money_1.toNumber)(inv.igstTotal),
            totalAmount: (0, money_1.toNumber)(inv.totalAmount),
            paidAmount: (0, money_1.toNumber)(inv.paidAmount),
            balanceAmount: (0, money_1.toNumber)(inv.balanceAmount),
            isOverdue,
            overdueDays,
        };
    }));
}));
router.get('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const invoice = await prisma_1.prisma.invoice.findUnique({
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
    if (!invoice)
        throw new errorHandler_1.AppError('Invoice not found', 404);
    res.json(invoice);
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = invoiceSchema.parse(req.body);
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
    // Credit limit check for credit-eligible invoices
    let creditWarning = null;
    const creditLimit = (0, money_1.toDecimal)(client.creditLimit);
    if (creditLimit.gt(0) &&
        data.invoiceType !== 'PROFORMA' &&
        data.invoiceType !== 'CREDIT_NOTE' &&
        data.status !== 'DRAFT') {
        const openInvoices = await prisma_1.prisma.invoice.findMany({
            where: {
                clientId: client.id,
                isDeleted: false,
                status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
                invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
            },
            select: { balanceAmount: true },
        });
        const currentUsed = openInvoices.reduce((acc, inv) => acc.plus((0, money_1.toDecimal)(inv.balanceAmount)), (0, money_1.toDecimal)(0));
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
    const invoiceNumber = await (0, numbering_1.generateNextCode)('invoice');
    const created = await prisma_1.prisma.invoice.create({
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
            createdById: req.user.id,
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Invoice',
        entityId: created.id,
        summary: `Created ${created.invoiceType} ${created.invoiceNumber} for ${client.companyName} (Total: ${(0, money_1.roundMoney)(created.totalAmount).toFixed(2)})`,
    });
    res.status(201).json({ ...created, creditWarning });
}));
// Cancel invoice (Rule 12: Cancelled invoices remain in audit history)
router.post('/:id/cancel', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { reason } = zod_1.z.object({ reason: zod_1.z.string().min(2) }).parse(req.body);
    const existing = await prisma_1.prisma.invoice.findUnique({ where: { id: String(req.params.id) } });
    if (!existing)
        throw new errorHandler_1.AppError('Invoice not found', 404);
    if (existing.status === 'CANCELLED') {
        throw new errorHandler_1.AppError('Invoice is already cancelled', 400);
    }
    const updated = await prisma_1.prisma.invoice.update({
        where: { id: existing.id },
        data: {
            status: 'CANCELLED',
            cancelReason: reason,
            cancelledAt: new Date(),
            balanceAmount: 0,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CANCEL',
        entityType: 'Invoice',
        entityId: updated.id,
        summary: `Cancelled invoice ${updated.invoiceNumber}. Reason: ${reason}`,
        oldValues: { status: existing.status, balanceAmount: existing.balanceAmount },
        newValues: { status: 'CANCELLED', cancelReason: reason },
    });
    res.json(updated);
}));
// Edit invoice (notes, dueDate, status, paymentTerms, or items if unpaid)
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma_1.prisma.invoice.findUnique({ where: { id } });
    if (!existing)
        throw new errorHandler_1.AppError('Invoice not found', 404);
    if (existing.status === 'CANCELLED') {
        throw new errorHandler_1.AppError('Cancelled invoices cannot be edited', 400);
    }
    const schema = zod_1.z.object({
        dueDate: zod_1.z.string().optional(),
        invoiceType: zod_1.z.enum(enums_1.INVOICE_TYPES).optional(),
        revenueCategory: zod_1.z.enum(enums_1.REVENUE_CATEGORIES).optional(),
        paymentTerms: zod_1.z.string().optional().nullable(),
        notes: zod_1.z.string().optional().nullable(),
        status: zod_1.z.enum(['DRAFT', 'ISSUED']).optional(),
        items: zod_1.z.array(invoiceItemSchema).min(1).optional(),
    });
    const data = schema.parse(req.body);
    if (data.items && (0, money_1.toNumber)(existing.paidAmount) > 0) {
        throw new errorHandler_1.AppError('Cannot replace line items after payments have been recorded', 400);
    }
    const settings = await (0, settings_routes_1.ensureSettings)();
    let totalsUpdate = {};
    if (data.items) {
        const totals = (0, money_1.calculateDocumentTotals)(data.items, existing.isInterState, settings.defaultGstRate);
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
        await prisma_1.prisma.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await prisma_1.prisma.invoiceItem.createMany({
            data: totals.items.map((calc, idx) => ({
                invoiceId: id,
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
        });
    }
    const updated = await prisma_1.prisma.invoice.update({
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'UPDATE',
        entityType: 'Invoice',
        entityId: id,
        summary: `Updated invoice ${updated.invoiceNumber}`,
    });
    res.json(updated);
}));
// Soft delete invoice (moves to Trash Recovery Bin)
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const deleted = await prisma_1.prisma.invoice.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'DELETE',
        entityType: 'Invoice',
        entityId: deleted.id,
        summary: `Moved invoice ${deleted.invoiceNumber} to trash`,
    });
    res.json({ message: 'Invoice moved to trash', id: deleted.id });
}));
// Credit summary across clients
router.get('/credit/overview', auth_1.authenticate, (0, auth_1.requirePermission)('invoices'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const clients = await prisma_1.prisma.client.findMany({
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
        const creditLimit = (0, money_1.toNumber)(c.creditLimit);
        let outstanding = 0;
        let overdueAmount = 0;
        let maxOverdueDays = 0;
        let earliestDueDate = null;
        for (const inv of c.invoices) {
            const bal = (0, money_1.toNumber)(inv.balanceAmount);
            if (bal > 0) {
                outstanding += bal;
                const due = new Date(inv.dueDate);
                if (!earliestDueDate || due < earliestDueDate)
                    earliestDueDate = due;
                if (due < now) {
                    overdueAmount += bal;
                    const days = Math.floor((now.getTime() - due.getTime()) / 86400000);
                    if (days > maxOverdueDays)
                        maxOverdueDays = days;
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
}));
exports.default = router;
