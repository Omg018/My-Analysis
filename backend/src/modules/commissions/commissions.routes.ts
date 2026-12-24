import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { roundMoney, resolveDateRange, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

// Referral Partners CRUD
const partnerSchema = z.object({
  name: z.string().min(1),
  shopName: z.string().optional().nullable(),
  phone: z.string().min(5),
  email: z.string().email().optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  partnerType: z.enum(['SHOP_OWNER', 'MARKETING_PARTNER', 'OTHER']).default('SHOP_OWNER'),
  defaultCommissionType: z.enum(['FIXED', 'PERCENTAGE']).default('PERCENTAGE'),
  defaultCommissionRate: z.number().min(0).default(10),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

router.get(
  '/partners',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (_req, res) => {
    const partners = await prisma.referralPartner.findMany({
      include: {
        _count: { select: { clients: true, commissions: true } },
        commissions: { select: { commissionAmount: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(
      partners.map((p) => {
        const totalEarned = p.commissions
          .filter((c) => c.status !== 'CANCELLED')
          .reduce((acc, c) => acc + toNumber(c.commissionAmount), 0);
        const totalPaid = p.commissions
          .filter((c) => c.status === 'PAID')
          .reduce((acc, c) => acc + toNumber(c.commissionAmount), 0);
        return {
          ...p,
          defaultCommissionRate: toNumber(p.defaultCommissionRate),
          totalEarned: Number(totalEarned.toFixed(2)),
          totalPaid: Number(totalPaid.toFixed(2)),
          pendingPayable: Number((totalEarned - totalPaid).toFixed(2)),
        };
      })
    );
  })
);

router.post(
  '/partners',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const data = partnerSchema.parse(req.body);
    const created = await prisma.referralPartner.create({
      data: {
        ...data,
        email: data.email || null,
      },
    });
    res.status(201).json(created);
  })
);

// Edit Commission (allows editing invoice/eligible price, rate, type, status, notes)
router.put(
  '/:id',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.commission.findUnique({ where: { id } });
    if (!existing) throw new AppError('Commission not found', 404);

    const data = z
      .object({
        eligibleAmount: z.number().min(0).optional(),
        commissionType: z.enum(['FIXED', 'PERCENTAGE']).optional(),
        rate: z.number().min(0).optional(),
        status: z.enum(['PENDING', 'ELIGIBLE', 'APPROVED', 'PAID', 'CANCELLED']).optional(),
        notes: z.string().optional().nullable(),
      })
      .parse(req.body);

    const nextEligible =
      data.eligibleAmount !== undefined ? roundMoney(data.eligibleAmount) : toDecimal(existing.eligibleAmount);
    const nextType = data.commissionType ?? existing.commissionType;
    const nextRate = data.rate !== undefined ? toDecimal(data.rate) : toDecimal(existing.rate);
    const nextAmount =
      nextType === 'FIXED'
        ? roundMoney(nextRate)
        : roundMoney(nextEligible.mul(nextRate).div(100));

    const updated = await prisma.commission.update({
      where: { id },
      data: {
        eligibleAmount: nextEligible,
        commissionType: nextType,
        rate: nextRate,
        commissionAmount: nextAmount,
        ...(data.status ? { status: data.status } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      },
      include: {
        referralPartner: true,
        employee: true,
        client: true,
        invoice: true,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'Commission',
      entityId: id,
      summary: `Updated commission ${updated.commissionCode} (Eligible: ₹${toNumber(nextEligible)}, Payout: ₹${toNumber(nextAmount)})`,
    });

    res.json(updated);
  })
);

router.put(
  '/partners/:id',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const data = partnerSchema.partial().parse(req.body);
    const updated = await prisma.referralPartner.update({
      where: { id: String(req.params.id) },
      data: {
        ...data,
        ...(data.email !== undefined ? { email: data.email || null } : {}),
      },
    });
    res.json(updated);
  })
);

// List Commissions
router.get(
  '/',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const { status, recipientType, preset, from, to, day, month, year } = req.query as Record<string, string | undefined>;
    const settings = await ensureSettings();
    const { startDate, endDate } = resolveDateRange(
      preset,
      from,
      to,
      settings.financialYearStartMonth,
      day,
      month,
      year
    );
    const commissions = await prisma.commission.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(recipientType ? { recipientType } : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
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

    res.json(
      commissions.map((c) => ({
        ...c,
        rate: toNumber(c.rate),
        eligibleAmount: toNumber(c.eligibleAmount),
        commissionAmount: toNumber(c.commissionAmount),
      }))
    );
  })
);

// Calculate & create commission from an eligible invoice (prevents duplicates!)
const createCommissionSchema = z.object({
  recipientType: z.enum(['REFERRAL_PARTNER', 'EMPLOYEE', 'MARKETING_PARTNER']),
  referralPartnerId: z.string().optional().nullable(),
  employeeId: z.string().optional().nullable(),
  invoiceId: z.string(),
  commissionType: z.enum(['FIXED', 'PERCENTAGE']).default('PERCENTAGE'),
  rate: z.number().min(0),
  eligibleAmount: z.number().min(0).optional(),
  isRecurring: z.boolean().default(false),
  notes: z.string().optional().nullable(),
});

router.post(
  '/',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const data = createCommissionSchema.parse(req.body);
    const invoice = await prisma.invoice.findUnique({
      where: { id: data.invoiceId },
      include: { client: true },
    });
    if (!invoice) throw new AppError('Invoice not found', 404);
    if (invoice.status === 'CANCELLED' || invoice.invoiceType === 'PROFORMA') {
      throw new AppError('Invoice is not eligible for commission', 400);
    }

    // Rule 11: Commission eligibility - check if invoice has collected payment or paid status
    const isEligible = invoice.status === 'PAID' || toNumber(invoice.paidAmount) > 0;
    const eligibleAmount =
      data.eligibleAmount !== undefined
        ? roundMoney(data.eligibleAmount)
        : toDecimal(invoice.taxableAmount); // Commission on pre-tax revenue unless edited
    const commissionAmount =
      data.commissionType === 'FIXED'
        ? roundMoney(data.rate)
        : roundMoney(eligibleAmount.mul(data.rate).div(100));

    // Prevent duplicate commission for same invoice & recipient
    const existing = await prisma.commission.findFirst({
      where: {
        invoiceId: invoice.id,
        recipientType: data.recipientType,
        ...(data.referralPartnerId ? { referralPartnerId: data.referralPartnerId } : {}),
        ...(data.employeeId ? { employeeId: data.employeeId } : {}),
        status: { not: 'CANCELLED' },
      },
    });
    if (existing) {
      throw new AppError(
        `Duplicate commission prevented: commission ${existing.commissionCode} already exists for this invoice and recipient`,
        409
      );
    }

    const commissionCode = await generateNextCode('commission');
    const created = await prisma.commission.create({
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

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Commission',
      entityId: created.id,
      summary: `Created commission ${created.commissionCode} (₹${toNumber(created.commissionAmount)}) on ${invoice.invoiceNumber}`,
    });

    res.status(201).json(created);
  })
);

// Edit Commission (allows editing invoice/eligible price, rate, type, status, notes)
router.put(
  '/:id',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.commission.findUnique({ where: { id } });
    if (!existing) throw new AppError('Commission not found', 404);

    const data = z
      .object({
        eligibleAmount: z.number().min(0).optional(),
        commissionType: z.enum(['FIXED', 'PERCENTAGE']).optional(),
        rate: z.number().min(0).optional(),
        status: z.enum(['PENDING', 'ELIGIBLE', 'APPROVED', 'PAID', 'CANCELLED']).optional(),
        notes: z.string().optional().nullable(),
      })
      .parse(req.body);

    const nextEligible =
      data.eligibleAmount !== undefined ? roundMoney(data.eligibleAmount) : toDecimal(existing.eligibleAmount);
    const nextType = data.commissionType ?? existing.commissionType;
    const nextRate = data.rate !== undefined ? toDecimal(data.rate) : toDecimal(existing.rate);
    const nextAmount =
      nextType === 'FIXED'
        ? roundMoney(nextRate)
        : roundMoney(nextEligible.mul(nextRate).div(100));

    const updated = await prisma.commission.update({
      where: { id },
      data: {
        eligibleAmount: nextEligible,
        commissionType: nextType,
        rate: nextRate,
        commissionAmount: nextAmount,
        ...(data.status ? { status: data.status } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      },
      include: {
        referralPartner: true,
        employee: true,
        client: true,
        invoice: true,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'Commission',
      entityId: id,
      summary: `Updated commission ${updated.commissionCode} (Eligible: ₹${toNumber(nextEligible)}, Payout: ₹${toNumber(nextAmount)})`,
    });

    res.json(updated);
  })
);

// Pay commission (prevents duplicate payments & logs Expense)
router.post(
  '/:id/pay',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    const { paymentMode = 'BANK_TRANSFER', paymentReference } = z
      .object({
        paymentMode: z.string().default('BANK_TRANSFER'),
        paymentReference: z.string().optional(),
      })
      .parse(req.body || {});

    const comm = await prisma.commission.findUnique({
      where: { id: String(req.params.id) },
      include: { referralPartner: true, employee: true, invoice: true },
    });
    if (!comm) throw new AppError('Commission not found', 404);
    if (comm.status === 'PAID') {
      throw new AppError('Duplicate payment prevented: commission is already paid', 409);
    }
    if (comm.status === 'CANCELLED') {
      throw new AppError('Cannot pay a cancelled commission', 400);
    }

    const expenseCode = await generateNextCode('expense');
    const recipientName =
      comm.referralPartner?.name || comm.employee?.fullName || 'Partner';

    const updated = await prisma.$transaction(async (tx) => {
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
          createdById: req.user!.id,
        },
      });

      return paidComm;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'PAYMENT',
      entityType: 'Commission',
      entityId: updated.id,
      summary: `Paid commission ${updated.commissionCode} to ${recipientName}`,
    });

    res.json(updated);
  })
);

router.delete(
  '/partners/:id',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    await prisma.referralPartner.update({
      where: { id: String(req.params.id) },
      data: { isActive: false },
    });
    res.json({ message: 'Referral partner deactivated' });
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('commissions'),
  asyncHandler(async (req, res) => {
    await prisma.commission.update({
      where: { id: String(req.params.id) },
      data: { status: 'CANCELLED' },
    });
    res.json({ message: 'Commission cancelled' });
  })
);

export default router;
