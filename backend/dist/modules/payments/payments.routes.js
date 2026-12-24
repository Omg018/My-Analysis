"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const decimal_js_1 = __importDefault(require("decimal.js"));
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const settings_routes_1 = require("../settings/settings.routes");
const router = (0, express_1.Router)();
const paymentSchema = zod_1.z.object({
    clientId: zod_1.z.string(),
    invoiceId: zod_1.z.string().optional().nullable(),
    paymentDate: zod_1.z.string().optional(),
    amount: zod_1.z.number().positive('Payment amount must be greater than 0'),
    currency: zod_1.z.string().default('INR'),
    paymentMode: zod_1.z.enum(enums_1.PAYMENT_MODES).default('UPI'),
    referenceNumber: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
    isRefund: zod_1.z.boolean().default(false),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('payments'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { clientId, invoiceId, paymentMode, search, preset, from, to, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const payments = await prisma_1.prisma.payment.findMany({
        where: {
            isDeleted: false,
            ...(clientId ? { clientId } : {}),
            ...(invoiceId ? { invoiceId } : {}),
            ...(paymentMode ? { paymentMode } : {}),
            ...(startDate || endDate
                ? { paymentDate: { ...(startDate ? { gte: startDate } : {}), ...(endDate ? { lte: endDate } : {}) } }
                : {}),
            ...(search
                ? {
                    OR: [
                        { receiptNumber: { contains: search } },
                        { referenceNumber: { contains: search } },
                        { client: { companyName: { contains: search } } },
                    ],
                }
                : {}),
        },
        include: {
            client: { select: { id: true, clientCode: true, companyName: true, primaryMobile: true } },
            invoice: { select: { id: true, invoiceNumber: true, totalAmount: true, balanceAmount: true } },
        },
        orderBy: { paymentDate: 'desc' },
    });
    res.json(payments.map((p) => ({
        ...p,
        amount: (0, money_1.toNumber)(p.amount),
    })));
}));
// Record payment (Rule 7, 8, 9: linked to client & invoice, updates balances automatically)
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('payments'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = paymentSchema.parse(req.body);
    const client = await prisma_1.prisma.client.findUnique({ where: { id: data.clientId } });
    if (!client)
        throw new errorHandler_1.AppError('Client not found', 404);
    if (data.invoiceId) {
        const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: data.invoiceId } });
        if (!invoice)
            throw new errorHandler_1.AppError('Invoice not found', 404);
        if (invoice.clientId !== data.clientId) {
            throw new errorHandler_1.AppError('Invoice does not belong to the selected client', 400);
        }
        if (invoice.status === 'CANCELLED') {
            throw new errorHandler_1.AppError('Cannot record payment against a cancelled invoice', 400);
        }
        if (!data.isRefund && (0, money_1.toDecimal)(data.amount).gt((0, money_1.toDecimal)(invoice.balanceAmount))) {
            throw new errorHandler_1.AppError(`Payment amount (${data.amount}) exceeds invoice balance (${(0, money_1.toNumber)(invoice.balanceAmount)})`, 400);
        }
    }
    const receiptNumber = await (0, numbering_1.generateNextCode)('receipt');
    const result = await prisma_1.prisma.$transaction(async (tx) => {
        const payment = await tx.payment.create({
            data: {
                receiptNumber,
                clientId: data.clientId,
                invoiceId: data.invoiceId || null,
                paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
                amount: (0, money_1.roundMoney)(data.amount),
                currency: data.currency,
                paymentMode: data.paymentMode,
                referenceNumber: data.referenceNumber,
                notes: data.notes,
                isRefund: data.isRefund,
                recordedById: req.user.id,
            },
            include: { client: true, invoice: true },
        });
        // Update invoice paid & balance amounts if not a CREDIT placeholder
        if (data.invoiceId && data.paymentMode !== 'CREDIT') {
            const inv = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
            if (inv) {
                const currentPaid = (0, money_1.toDecimal)(inv.paidAmount);
                const delta = (0, money_1.toDecimal)(data.amount);
                const nextPaid = data.isRefund
                    ? (0, money_1.roundMoney)(currentPaid.minus(delta))
                    : (0, money_1.roundMoney)(currentPaid.plus(delta));
                const totalAmt = (0, money_1.toDecimal)(inv.totalAmount);
                const nextBalance = (0, money_1.roundMoney)(totalAmt.minus(nextPaid));
                let nextStatus = inv.status;
                if (nextBalance.lte(0)) {
                    nextStatus = 'PAID';
                }
                else if (nextPaid.gt(0)) {
                    nextStatus = 'PARTIALLY_PAID';
                }
                else {
                    nextStatus = 'ISSUED';
                }
                await tx.invoice.update({
                    where: { id: inv.id },
                    data: {
                        paidAmount: nextPaid,
                        balanceAmount: nextBalance.lt(0) ? 0 : nextBalance,
                        status: nextStatus,
                    },
                });
            }
        }
        return payment;
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'PAYMENT',
        entityType: 'Payment',
        entityId: result.id,
        summary: `Recorded ${data.isRefund ? 'refund' : 'payment'} ${result.receiptNumber} (${data.paymentMode}) ₹${(0, money_1.toNumber)(result.amount)} for ${client.companyName}`,
    });
    res.status(201).json(result);
}));
// Edit payment & recalculate linked invoice balance
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('payments'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma_1.prisma.payment.findUnique({ where: { id } });
    if (!existing || existing.isDeleted)
        throw new errorHandler_1.AppError('Payment not found', 404);
    const data = paymentSchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.$transaction(async (tx) => {
        const nextPayment = await tx.payment.update({
            where: { id },
            data: {
                ...(data.amount !== undefined ? { amount: (0, money_1.roundMoney)(data.amount) } : {}),
                ...(data.paymentMode ? { paymentMode: data.paymentMode } : {}),
                ...(data.paymentDate ? { paymentDate: new Date(data.paymentDate) } : {}),
                ...(data.referenceNumber !== undefined ? { referenceNumber: data.referenceNumber } : {}),
                ...(data.notes !== undefined ? { notes: data.notes } : {}),
            },
            include: { client: true, invoice: true },
        });
        if (existing.invoiceId && existing.paymentMode !== 'CREDIT') {
            const inv = await tx.invoice.findUnique({ where: { id: existing.invoiceId } });
            if (inv && inv.status !== 'CANCELLED') {
                const allPayments = await tx.payment.findMany({
                    where: { invoiceId: inv.id, isDeleted: false, paymentMode: { not: 'CREDIT' } },
                });
                let paidSum = (0, money_1.toDecimal)(0);
                for (const p of allPayments) {
                    paidSum = p.isRefund ? paidSum.minus((0, money_1.toDecimal)(p.amount)) : paidSum.plus((0, money_1.toDecimal)(p.amount));
                }
                const nextPaid = (0, money_1.roundMoney)(decimal_js_1.default.max(paidSum, 0));
                const nextBalance = (0, money_1.roundMoney)(decimal_js_1.default.max((0, money_1.toDecimal)(inv.totalAmount).minus(nextPaid), 0));
                const nextStatus = nextBalance.lte(0)
                    ? 'PAID'
                    : nextPaid.gt(0)
                        ? 'PARTIALLY_PAID'
                        : 'ISSUED';
                await tx.invoice.update({
                    where: { id: inv.id },
                    data: { paidAmount: nextPaid, balanceAmount: nextBalance, status: nextStatus },
                });
            }
        }
        return nextPayment;
    });
    res.json(updated);
}));
// Delete payment & recalculate invoice balance automatically
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('payments'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma_1.prisma.payment.findUnique({ where: { id } });
    if (!existing || existing.isDeleted)
        throw new errorHandler_1.AppError('Payment not found', 404);
    await prisma_1.prisma.$transaction(async (tx) => {
        await tx.payment.update({
            where: { id },
            data: { isDeleted: true, deletedAt: new Date() },
        });
        if (existing.invoiceId && existing.paymentMode !== 'CREDIT') {
            const inv = await tx.invoice.findUnique({ where: { id: existing.invoiceId } });
            if (inv && inv.status !== 'CANCELLED') {
                const delta = (0, money_1.toDecimal)(existing.amount);
                const nextPaid = existing.isRefund
                    ? (0, money_1.roundMoney)((0, money_1.toDecimal)(inv.paidAmount).plus(delta))
                    : (0, money_1.roundMoney)(decimal_js_1.default.max((0, money_1.toDecimal)(inv.paidAmount).minus(delta), 0));
                const nextBalance = (0, money_1.roundMoney)(decimal_js_1.default.max((0, money_1.toDecimal)(inv.totalAmount).minus(nextPaid), 0));
                const nextStatus = nextBalance.lte(0)
                    ? 'PAID'
                    : nextPaid.gt(0)
                        ? 'PARTIALLY_PAID'
                        : 'ISSUED';
                await tx.invoice.update({
                    where: { id: inv.id },
                    data: { paidAmount: nextPaid, balanceAmount: nextBalance, status: nextStatus },
                });
            }
        }
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'DELETE',
        entityType: 'Payment',
        entityId: id,
        summary: `Deleted payment ${existing.receiptNumber}`,
    });
    res.json({ message: 'Payment deleted and invoice balance recalculated', id });
}));
// Customer Ledger with Debit / Credit / Running Balance
router.get('/ledger/:clientId', auth_1.authenticate, (0, auth_1.requirePermission)('payments'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const client = await prisma_1.prisma.client.findUnique({
        where: { id: String(req.params.clientId) },
        select: {
            id: true,
            clientCode: true,
            companyName: true,
            primaryMobile: true,
            gstin: true,
            fullAddress: true,
            city: true,
            state: true,
        },
    });
    if (!client)
        throw new errorHandler_1.AppError('Client not found', 404);
    const [invoices, payments] = await Promise.all([
        prisma_1.prisma.invoice.findMany({
            where: {
                clientId: client.id,
                isDeleted: false,
                status: { notIn: ['CANCELLED', 'DRAFT'] },
                invoiceType: { notIn: ['PROFORMA'] },
            },
            orderBy: { issueDate: 'asc' },
        }),
        prisma_1.prisma.payment.findMany({
            where: {
                clientId: client.id,
                isDeleted: false,
                paymentMode: { not: 'CREDIT' },
            },
            include: { invoice: { select: { invoiceNumber: true } } },
            orderBy: { paymentDate: 'asc' },
        }),
    ]);
    const events = [];
    for (const inv of invoices) {
        if (inv.invoiceType === 'CREDIT_NOTE') {
            events.push({
                id: inv.id,
                date: new Date(inv.issueDate),
                reference: inv.invoiceNumber,
                description: `Credit Note (${inv.invoiceNumber})`,
                debit: 0,
                credit: (0, money_1.toNumber)(inv.totalAmount),
                type: 'CREDIT_NOTE',
            });
        }
        else {
            events.push({
                id: inv.id,
                date: new Date(inv.issueDate),
                reference: inv.invoiceNumber,
                description: `${inv.invoiceType.replace('_', ' ')} (${inv.invoiceNumber})`,
                debit: (0, money_1.toNumber)(inv.totalAmount),
                credit: 0,
                type: 'INVOICE',
            });
        }
    }
    for (const p of payments) {
        if (p.isRefund) {
            events.push({
                id: p.id,
                date: new Date(p.paymentDate),
                reference: p.receiptNumber,
                description: `Refund via ${p.paymentMode.replace('_', ' ')} (${p.receiptNumber})`,
                debit: (0, money_1.toNumber)(p.amount),
                credit: 0,
                type: 'REFUND',
            });
        }
        else {
            events.push({
                id: p.id,
                date: new Date(p.paymentDate),
                reference: p.receiptNumber,
                description: `${p.paymentMode.replace('_', ' ')} Payment${p.invoice ? ` for ${p.invoice.invoiceNumber}` : ''}`,
                debit: 0,
                credit: (0, money_1.toNumber)(p.amount),
                type: 'PAYMENT',
            });
        }
    }
    events.sort((a, b) => a.date.getTime() - b.date.getTime());
    let runningBalance = (0, money_1.toDecimal)(0);
    let totalDebit = (0, money_1.toDecimal)(0);
    let totalCredit = (0, money_1.toDecimal)(0);
    const entries = events.map((ev) => {
        const d = (0, money_1.toDecimal)(ev.debit);
        const c = (0, money_1.toDecimal)(ev.credit);
        totalDebit = totalDebit.plus(d);
        totalCredit = totalCredit.plus(c);
        runningBalance = runningBalance.plus(d).minus(c);
        return {
            ...ev,
            date: ev.date.toISOString(),
            balance: (0, money_1.roundMoney)(runningBalance).toNumber(),
        };
    });
    res.json({
        client,
        entries,
        summary: {
            totalDebit: (0, money_1.roundMoney)(totalDebit).toNumber(),
            totalCredit: (0, money_1.roundMoney)(totalCredit).toNumber(),
            closingBalance: (0, money_1.roundMoney)(runningBalance).toNumber(),
        },
    });
}));
exports.default = router;
