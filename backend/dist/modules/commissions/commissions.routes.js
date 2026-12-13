"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const router = (0, express_1.Router)();
// Referral Partners CRUD
const partnerSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    shopName: zod_1.z.string().optional().nullable(),
    phone: zod_1.z.string().min(5),
    email: zod_1.z.string().email().optional().nullable().or(zod_1.z.literal('')),
    address: zod_1.z.string().optional().nullable(),
    partnerType: zod_1.z.enum(['SHOP_OWNER', 'MARKETING_PARTNER', 'OTHER']).default('SHOP_OWNER'),
    defaultCommissionType: zod_1.z.enum(['FIXED', 'PERCENTAGE']).default('PERCENTAGE'),
    defaultCommissionRate: zod_1.z.number().min(0).default(10),
    notes: zod_1.z.string().optional().nullable(),
    isActive: zod_1.z.boolean().default(true),
});
router.get('/partners', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const partners = await prisma_1.prisma.referralPartner.findMany({
        include: {
            _count: { select: { clients: true, commissions: true } },
            commissions: { select: { commissionAmount: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json(partners.map((p) => {
        const totalEarned = p.commissions
            .filter((c) => c.status !== 'CANCELLED')
            .reduce((acc, c) => acc + (0, money_1.toNumber)(c.commissionAmount), 0);
        const totalPaid = p.commissions
            .filter((c) => c.status === 'PAID')
            .reduce((acc, c) => acc + (0, money_1.toNumber)(c.commissionAmount), 0);
        return {
            ...p,
            defaultCommissionRate: (0, money_1.toNumber)(p.defaultCommissionRate),
            totalEarned: Number(totalEarned.toFixed(2)),
            totalPaid: Number(totalPaid.toFixed(2)),
            pendingPayable: Number((totalEarned - totalPaid).toFixed(2)),
        };
    }));
}));
router.post('/partners', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = partnerSchema.parse(req.body);
    const created = await prisma_1.prisma.referralPartner.create({
        data: {
            ...data,
            email: data.email || null,
        },
    });
    res.status(201).json(created);
}));
// List Commissions
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status, recipientType } = req.query;
    const commissions = await prisma_1.prisma.commission.findMany({
        where: {
            ...(status ? { status } : {}),
            ...(recipientType ? { recipientType } : {}),
        },
        include: {
            referralPartner: { select: { id: true, name: true, shopName: true, phone: true } },
            employee: { select: { id: true, employeeCode: true, fullName: true } },
            client: { select: { id: true, clientCode: true, companyName: true } },
            invoice: {
                select: {
                    id: true,
                    invoiceNumber: true,
                    totalAmount: true,
                    paidAmount: true,
                    status: true,
                },
            },
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json(commissions.map((c) => ({
        ...c,
        rate: (0, money_1.toNumber)(c.rate),
        eligibleAmount: (0, money_1.toNumber)(c.eligibleAmount),
        commissionAmount: (0, money_1.toNumber)(c.commissionAmount),
    })));
}));
// Calculate & create commission from an eligible invoice (prevents duplicates!)
const createCommissionSchema = zod_1.z.object({
    recipientType: zod_1.z.enum(['REFERRAL_PARTNER', 'EMPLOYEE', 'MARKETING_PARTNER']),
    referralPartnerId: zod_1.z.string().optional().nullable(),
    employeeId: zod_1.z.string().optional().nullable(),
    invoiceId: zod_1.z.string(),
    commissionType: zod_1.z.enum(['FIXED', 'PERCENTAGE']).default('PERCENTAGE'),
    rate: zod_1.z.number().min(0),
    isRecurring: zod_1.z.boolean().default(false),
    notes: zod_1.z.string().optional().nullable(),
});
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = createCommissionSchema.parse(req.body);
    const invoice = await prisma_1.prisma.invoice.findUnique({
        where: { id: data.invoiceId },
        include: { client: true },
    });
    if (!invoice)
        throw new errorHandler_1.AppError('Invoice not found', 404);
    if (invoice.status === 'CANCELLED' || invoice.invoiceType === 'PROFORMA') {
        throw new errorHandler_1.AppError('Invoice is not eligible for commission', 400);
    }
    // Rule 11: Commission eligibility - check if invoice has collected payment or paid status
    const isEligible = invoice.status === 'PAID' || (0, money_1.toNumber)(invoice.paidAmount) > 0;
    const eligibleAmount = (0, money_1.toDecimal)(invoice.taxableAmount); // Commission on pre-tax revenue
    const commissionAmount = data.commissionType === 'FIXED'
        ? (0, money_1.roundMoney)(data.rate)
        : (0, money_1.roundMoney)(eligibleAmount.mul(data.rate).div(100));
    // Prevent duplicate commission for same invoice & recipient
    const existing = await prisma_1.prisma.commission.findFirst({
        where: {
            invoiceId: invoice.id,
            recipientType: data.recipientType,
            ...(data.referralPartnerId ? { referralPartnerId: data.referralPartnerId } : {}),
            ...(data.employeeId ? { employeeId: data.employeeId } : {}),
            status: { not: 'CANCELLED' },
        },
    });
    if (existing) {
        throw new errorHandler_1.AppError(`Duplicate commission prevented: commission ${existing.commissionCode} already exists for this invoice and recipient`, 409);
    }
    const commissionCode = await (0, numbering_1.generateNextCode)('commission');
    const created = await prisma_1.prisma.commission.create({
        data: {
            commissionCode,
            recipientType: data.recipientType,
            referralPartnerId: data.referralPartnerId || null,
            employeeId: data.employeeId || null,
            clientId: invoice.clientId,
            invoiceId: invoice.id,
            commissionType: data.commissionType,
            rate: data.rate,
            eligibleAmount,
            commissionAmount,
            isRecurring: data.isRecurring,
            status: isEligible ? 'ELIGIBLE' : 'PENDING',
            notes: data.notes,
        },
        include: {
            referralPartner: true,
            employee: true,
            client: true,
            invoice: true,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Commission',
        entityId: created.id,
        summary: `Created commission ${created.commissionCode} (₹${(0, money_1.toNumber)(created.commissionAmount)}) on ${invoice.invoiceNumber}`,
    });
    res.status(201).json(created);
}));
// Pay commission (prevents duplicate payments & logs Expense)
router.post('/:id/pay', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { paymentMode = 'BANK_TRANSFER', paymentReference } = zod_1.z
        .object({
        paymentMode: zod_1.z.string().default('BANK_TRANSFER'),
        paymentReference: zod_1.z.string().optional(),
    })
        .parse(req.body || {});
    const comm = await prisma_1.prisma.commission.findUnique({
        where: { id: String(req.params.id) },
        include: { referralPartner: true, employee: true, invoice: true },
    });
    if (!comm)
        throw new errorHandler_1.AppError('Commission not found', 404);
    if (comm.status === 'PAID') {
        throw new errorHandler_1.AppError('Duplicate payment prevented: commission is already paid', 409);
    }
    if (comm.status === 'CANCELLED') {
        throw new errorHandler_1.AppError('Cannot pay a cancelled commission', 400);
    }
    const expenseCode = await (0, numbering_1.generateNextCode)('expense');
    const recipientName = comm.referralPartner?.name || comm.employee?.fullName || 'Partner';
    const updated = await prisma_1.prisma.$transaction(async (tx) => {
        const paidComm = await tx.commission.update({
            where: { id: comm.id },
            data: {
                status: 'PAID',
                paidDate: new Date(),
                paymentReference: paymentReference || null,
            },
        });
        await tx.expense.create({
            data: {
                expenseCode,
                category: 'COMMISSIONS',
                title: `Commission Payout - ${recipientName} (${comm.commissionCode})`,
                description: `Commission for Invoice ${comm.invoice.invoiceNumber}`,
                amount: comm.commissionAmount,
                gstAmount: 0,
                totalAmount: comm.commissionAmount,
                expenseDate: new Date(),
                paymentMode,
                vendorName: recipientName,
                referenceNumber: paymentReference || null,
                employeeId: comm.employeeId,
                commissionId: comm.id,
                createdById: req.user.id,
            },
        });
        return paidComm;
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'PAYMENT',
        entityType: 'Commission',
        entityId: updated.id,
        summary: `Paid commission ${updated.commissionCode} to ${recipientName}`,
    });
    res.json(updated);
}));
router.delete('/partners/:id', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.referralPartner.update({
        where: { id: String(req.params.id) },
        data: { isActive: false },
    });
    res.json({ message: 'Referral partner deactivated' });
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('commissions'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.commission.update({
        where: { id: String(req.params.id) },
        data: { status: 'CANCELLED' },
    });
    res.json({ message: 'Commission cancelled' });
}));
exports.default = router;
