import { Router } from 'express';
import { z } from 'zod';
import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { PAYMENT_MODES } from '../../types/enums';
import { resolveDateRange, roundMoney, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

const paymentSchema = z.object({
  clientId: z.string(),
  invoiceId: z.string().optional().nullable(),
  paymentDate: z.string().optional(),
  amount: z.number().positive('Payment amount must be greater than 0'),
  currency: z.string().default('INR'),
  paymentMode: z.enum(PAYMENT_MODES).default('UPI'),
  referenceNumber: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isRefund: z.boolean().default(false),
});

router.get(
  '/',
  authenticate,
  requirePermission('payments'),
  asyncHandler(async (req, res) => {
    const { clientId, invoiceId, paymentMode, search, preset, from, to, day, month, year } = req.query as Record<
      string,
      string | undefined
    >;

    const settings = await ensureSettings();
    const { startDate, endDate } = resolveDateRange(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const payments = await prisma.payment.findMany({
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

    res.json(
      payments.map((p) => ({
        ...p,
        amount: toNumber(p.amount),
      }))
    );
  })
);

// Record payment (Rule 7, 8, 9: linked to client & invoice, updates balances automatically)
router.post(
  '/',
  authenticate,
  requirePermission('payments'),
  asyncHandler(async (req, res) => {
    const data = paymentSchema.parse(req.body);
    const client = await prisma.client.findUnique({ where: { id: data.clientId } });
    if (!client) throw new AppError('Client not found', 404);

    if (data.invoiceId) {
      const invoice = await prisma.invoice.findUnique({ where: { id: data.invoiceId } });
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.clientId !== data.clientId) {
        throw new AppError('Invoice does not belong to the selected client', 400);
      }
      if (invoice.status === 'CANCELLED') {
        throw new AppError('Cannot record payment against a cancelled invoice', 400);
      }
      if (!data.isRefund && toDecimal(data.amount).gt(toDecimal(invoice.balanceAmount))) {
        throw new AppError(
          `Payment amount (${data.amount}) exceeds invoice balance (${toNumber(invoice.balanceAmount)})`,
          400
        );
      }
    }

    const receiptNumber = await generateNextCode('receipt');

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          clientId: data.clientId,
          invoiceId: data.invoiceId || null,
          paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
          amount: roundMoney(data.amount),
          currency: data.currency,
          paymentMode: data.paymentMode,
          referenceNumber: data.referenceNumber,
          notes: data.notes,
          isRefund: data.isRefund,
          recordedById: req.user!.id,
        },
        include: { client: true, invoice: true },
      });

      // Update invoice paid & balance amounts if not a CREDIT placeholder
      if (data.invoiceId && data.paymentMode !== 'CREDIT') {
        const inv = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
        if (inv) {
          const currentPaid = toDecimal(inv.paidAmount);
          const delta = toDecimal(data.amount);
          const nextPaid = data.isRefund
            ? roundMoney(currentPaid.minus(delta))
            : roundMoney(currentPaid.plus(delta));
          const totalAmt = toDecimal(inv.totalAmount);
          const nextBalance = roundMoney(totalAmt.minus(nextPaid));

          let nextStatus = inv.status;
          if (nextBalance.lte(0)) {
            nextStatus = 'PAID';
          } else if (nextPaid.gt(0)) {
            nextStatus = 'PARTIALLY_PAID';
          } else {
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

    await recordAudit({
      userId: req.user!.id,
      action: 'PAYMENT',
      entityType: 'Payment',
      entityId: result.id,
      summary: `Recorded ${data.isRefund ? 'refund' : 'payment'} ${result.receiptNumber} (${data.paymentMode}) ₹${toNumber(result.amount)} for ${client.companyName}`,
    });

    res.status(201).json(result);
  })
);

// Edit payment & recalculate linked invoice balance
router.put(
  '/:id',
  authenticate,
  requirePermission('payments'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.payment.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) throw new AppError('Payment not found', 404);

    const data = paymentSchema.partial().parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const nextPayment = await tx.payment.update({
        where: { id },
        data: {
          ...(data.amount !== undefined ? { amount: roundMoney(data.amount) } : {}),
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
          let paidSum = toDecimal(0);
          for (const p of allPayments) {
            paidSum = p.isRefund ? paidSum.minus(toDecimal(p.amount)) : paidSum.plus(toDecimal(p.amount));
          }
          const nextPaid = roundMoney(Decimal.max(paidSum, 0));
          const nextBalance = roundMoney(Decimal.max(toDecimal(inv.totalAmount).minus(nextPaid), 0));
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
  })
);

// Delete payment & recalculate invoice balance automatically
router.delete(
  '/:id',
  authenticate,
  requirePermission('payments'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.payment.findUnique({ where: { id } });
    if (!existing || existing.isDeleted) throw new AppError('Payment not found', 404);

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
      });

      if (existing.invoiceId && existing.paymentMode !== 'CREDIT') {
        const inv = await tx.invoice.findUnique({ where: { id: existing.invoiceId } });
        if (inv && inv.status !== 'CANCELLED') {
          const delta = toDecimal(existing.amount);
          const nextPaid = existing.isRefund
            ? roundMoney(toDecimal(inv.paidAmount).plus(delta))
            : roundMoney(Decimal.max(toDecimal(inv.paidAmount).minus(delta), 0));
          const nextBalance = roundMoney(Decimal.max(toDecimal(inv.totalAmount).minus(nextPaid), 0));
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

    await recordAudit({
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'Payment',
      entityId: id,
      summary: `Deleted payment ${existing.receiptNumber}`,
    });

    res.json({ message: 'Payment deleted and invoice balance recalculated', id });
  })
);

// Customer Ledger with Debit / Credit / Running Balance
router.get(
  '/ledger/:clientId',
  authenticate,
  requirePermission('payments'),
  asyncHandler(async (req, res) => {
    const client = await prisma.client.findUnique({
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
    if (!client) throw new AppError('Client not found', 404);

    const [invoices, payments] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          clientId: client.id,
          isDeleted: false,
          status: { notIn: ['CANCELLED', 'DRAFT'] },
          invoiceType: { notIn: ['PROFORMA'] },
        },
        orderBy: { issueDate: 'asc' },
      }),
      prisma.payment.findMany({
        where: {
          clientId: client.id,
          isDeleted: false,
          paymentMode: { not: 'CREDIT' },
        },
        include: { invoice: { select: { invoiceNumber: true } } },
        orderBy: { paymentDate: 'asc' },
      }),
    ]);

    type LedgerEvent = {
      id: string;
      date: Date;
      reference: string;
      description: string;
      debit: number;
      credit: number;
      type: 'INVOICE' | 'CREDIT_NOTE' | 'PAYMENT' | 'REFUND';
    };

    const events: LedgerEvent[] = [];

    for (const inv of invoices) {
      if (inv.invoiceType === 'CREDIT_NOTE') {
        events.push({
          id: inv.id,
          date: new Date(inv.issueDate),
          reference: inv.invoiceNumber,
          description: `Credit Note (${inv.invoiceNumber})`,
          debit: 0,
          credit: toNumber(inv.totalAmount),
          type: 'CREDIT_NOTE',
        });
      } else {
        events.push({
          id: inv.id,
          date: new Date(inv.issueDate),
          reference: inv.invoiceNumber,
          description: `${inv.invoiceType.replace('_', ' ')} (${inv.invoiceNumber})`,
          debit: toNumber(inv.totalAmount),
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
          debit: toNumber(p.amount),
          credit: 0,
          type: 'REFUND',
        });
      } else {
        events.push({
          id: p.id,
          date: new Date(p.paymentDate),
          reference: p.receiptNumber,
          description: `${p.paymentMode.replace('_', ' ')} Payment${
            p.invoice ? ` for ${p.invoice.invoiceNumber}` : ''
          }`,
          debit: 0,
          credit: toNumber(p.amount),
          type: 'PAYMENT',
        });
      }
    }

    events.sort((a, b) => a.date.getTime() - b.date.getTime());

    let runningBalance = toDecimal(0);
    let totalDebit = toDecimal(0);
    let totalCredit = toDecimal(0);

    const entries = events.map((ev) => {
      const d = toDecimal(ev.debit);
      const c = toDecimal(ev.credit);
      totalDebit = totalDebit.plus(d);
      totalCredit = totalCredit.plus(c);
      runningBalance = runningBalance.plus(d).minus(c);
      return {
        ...ev,
        date: ev.date.toISOString(),
        balance: roundMoney(runningBalance).toNumber(),
      };
    });

    res.json({
      client,
      entries,
      summary: {
        totalDebit: roundMoney(totalDebit).toNumber(),
        totalCredit: roundMoney(totalCredit).toNumber(),
        closingBalance: roundMoney(runningBalance).toNumber(),
      },
    });
  })
);

export default router;
