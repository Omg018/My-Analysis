import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';
import { EXPENSE_CATEGORIES, PAYMENT_MODES } from '../../types/enums';
import { resolveDateRange, roundMoney, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { ensureSettings } from '../settings/settings.routes';

const router = Router();

const expenseSchema = z.object({
  category: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  amount: z.number().positive(),
  gstAmount: z.number().min(0).default(0),
  expenseDate: z.string().optional(),
  paymentMode: z.enum(PAYMENT_MODES).default('BANK_TRANSFER'),
  vendorName: z.string().optional().nullable(),
  referenceNumber: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  employeeId: z.string().optional().nullable(),
  campaignId: z.string().optional().nullable(),
});

router.get(
  '/expenses',
  authenticate,
  requirePermission('finance'),
  asyncHandler(async (req, res) => {
    const { category, preset, from, to, search, day, month, year } = req.query as Record<string, string | undefined>;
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

    const expenses = await prisma.expense.findMany({
      where: {
        isDeleted: false,
        ...(category ? { category } : {}),
        ...(startDate || endDate
          ? {
              expenseDate: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
        ...(search
          ? {
              OR: [
                { expenseCode: { contains: search } },
                { title: { contains: search } },
                { vendorName: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        project: { select: { id: true, projectCode: true, name: true } },
        employee: { select: { id: true, employeeCode: true, fullName: true } },
        campaign: { select: { id: true, campaignCode: true, name: true } },
      },
      orderBy: { expenseDate: 'desc' },
    });

    res.json({
      categories: EXPENSE_CATEGORIES,
      items: expenses.map((e) => ({
        ...e,
        amount: toNumber(e.amount),
        gstAmount: toNumber(e.gstAmount),
        totalAmount: toNumber(e.totalAmount),
      })),
    });
  })
);

router.post(
  '/expenses',
  authenticate,
  requirePermission('finance'),
  asyncHandler(async (req, res) => {
    const data = expenseSchema.parse(req.body);
    const expenseCode = await generateNextCode('expense');
    const totalAmount = roundMoney(toDecimal(data.amount).plus(toDecimal(data.gstAmount)));

    const created = await prisma.expense.create({
      data: {
        expenseCode,
        category: data.category,
        title: data.title,
        description: data.description,
        amount: roundMoney(data.amount),
        gstAmount: roundMoney(data.gstAmount),
        totalAmount,
        expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
        paymentMode: data.paymentMode,
        vendorName: data.vendorName,
        referenceNumber: data.referenceNumber,
        projectId: data.projectId || null,
        employeeId: data.employeeId || null,
        campaignId: data.campaignId || null,
        createdById: req.user!.id,
      },
    });

    if (data.campaignId) {
      await prisma.campaign.update({
        where: { id: data.campaignId },
        data: { actualSpend: { increment: totalAmount } },
      });
    }

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Expense',
      entityId: created.id,
      summary: `Logged expense ${created.expenseCode} (${created.category}) ₹${toNumber(created.totalAmount)}`,
    });

    res.status(201).json(created);
  })
);

router.put(
  '/expenses/:id',
  authenticate,
  requirePermission('finance'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const data = expenseSchema.partial().parse(req.body);
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Expense not found' });

    const nextAmount = data.amount !== undefined ? toDecimal(data.amount) : toDecimal(existing.amount);
    const nextGst = data.gstAmount !== undefined ? toDecimal(data.gstAmount) : toDecimal(existing.gstAmount);
    const totalAmount = roundMoney(nextAmount.plus(nextGst));

    const updated = await prisma.expense.update({
      where: { id },
      data: {
        ...data,
        ...(data.expenseDate ? { expenseDate: new Date(data.expenseDate) } : {}),
        amount: roundMoney(nextAmount),
        gstAmount: roundMoney(nextGst),
        totalAmount,
      },
    });
    res.json(updated);
  })
);

router.delete(
  '/expenses/:id',
  authenticate,
  requirePermission('finance'),
  asyncHandler(async (req, res) => {
    const deleted = await prisma.expense.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Expense moved to trash', id: deleted.id });
  })
);

// Comprehensive Financial Reports: P&L, Cash Flow, GST Summary, Receivables & Payables
router.get(
  '/summary',
  authenticate,
  requirePermission('finance'),
  asyncHandler(async (req, res) => {
    const { preset, from, to, category, day, month, year } = req.query as Record<string, string | undefined>;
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

    const dateFilter = (field: string) =>
      startDate || endDate
        ? {
            [field]: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            },
          }
        : {};

    const [invoices, payments, expenses, pendingCommissions, pendingPayrolls, activeAllocations, projects, activeCustomersCount] =
      await Promise.all([
        prisma.invoice.findMany({
          where: {
            isDeleted: false,
            status: { notIn: ['CANCELLED', 'DRAFT'] },
            invoiceType: { notIn: ['PROFORMA'] },
            ...dateFilter('issueDate'),
          },
          include: { client: { select: { id: true, companyName: true, clientCode: true } } },
        }),
        prisma.payment.findMany({
          where: {
            isDeleted: false,
            paymentMode: { not: 'CREDIT' },
            ...dateFilter('paymentDate'),
          },
          include: { client: { select: { id: true, companyName: true } } },
        }),
        prisma.expense.findMany({
          where: {
            isDeleted: false,
            ...(category ? { category } : {}),
            ...dateFilter('expenseDate'),
          },
        }),
        prisma.commission.findMany({
          where: { status: { in: ['PENDING', 'ELIGIBLE', 'APPROVED'] } },
          include: {
            referralPartner: { select: { name: true, shopName: true } },
            employee: { select: { fullName: true } },
          },
        }),
        prisma.payrollRecord.findMany({
          where: { paymentStatus: { in: ['PENDING', 'PROCESSED'] } },
          include: { employee: { select: { fullName: true, employeeCode: true } } },
        }),
        prisma.clientSoftware.findMany({
          where: {
            purchaseType: 'PAID',
            maintenanceStatus: 'ACTIVE',
            licenseType: { in: ['MONTHLY', 'YEARLY'] },
          },
        }),
        prisma.project.findMany({ where: { isDeleted: false } }),
        prisma.client.count({ where: { isDeleted: false, isLead: false } }),
      ]);

    // Invoiced Revenue vs Credit Notes (Accrual basis)
    let invoicedGross = toDecimal(0);
    let invoicedTaxable = toDecimal(0);
    let totalCgst = toDecimal(0);
    let totalSgst = toDecimal(0);
    let totalIgst = toDecimal(0);
    let creditNotesTotal = toDecimal(0);
    const revenueByCategory: Record<string, number> = {};

    for (const inv of invoices) {
      if (inv.invoiceType === 'CREDIT_NOTE') {
        creditNotesTotal = creditNotesTotal.plus(toDecimal(inv.totalAmount));
        continue;
      }
      const amt = toDecimal(inv.totalAmount);
      invoicedGross = invoicedGross.plus(amt);
      invoicedTaxable = invoicedTaxable.plus(toDecimal(inv.taxableAmount));
      totalCgst = totalCgst.plus(toDecimal(inv.cgstTotal));
      totalSgst = totalSgst.plus(toDecimal(inv.sgstTotal));
      totalIgst = totalIgst.plus(toDecimal(inv.igstTotal));

      const cat = inv.revenueCategory || 'OTHER_REVENUE';
      revenueByCategory[cat] = Number(
        toDecimal(revenueByCategory[cat] || 0).plus(amt).toFixed(2)
      );
    }

    const netInvoicedRevenue = roundMoney(invoicedGross.minus(creditNotesTotal));

    // Actual Cash Collected (Cash basis - never counts unpaid invoices!)
    let cashInflow = toDecimal(0);
    let refundsOutflow = toDecimal(0);
    const inflowByMode: Record<string, number> = {};

    for (const p of payments) {
      const amt = toDecimal(p.amount);
      if (p.isRefund) {
        refundsOutflow = refundsOutflow.plus(amt);
      } else {
        cashInflow = cashInflow.plus(amt);
        inflowByMode[p.paymentMode] = Number(
          toDecimal(inflowByMode[p.paymentMode] || 0).plus(amt).toFixed(2)
        );
      }
    }
    const netCashCollected = roundMoney(cashInflow.minus(refundsOutflow));

    // Expenses & Cash Outflow
    let totalExpenses = toDecimal(0);
    let inputGst = toDecimal(0);
    const expenseByCategory: Record<string, number> = {};

    for (const e of expenses) {
      const tot = toDecimal(e.totalAmount);
      totalExpenses = totalExpenses.plus(tot);
      inputGst = inputGst.plus(toDecimal(e.gstAmount));
      expenseByCategory[e.category] = Number(
        toDecimal(expenseByCategory[e.category] || 0).plus(tot).toFixed(2)
      );
    }

    const cashOutflow = roundMoney(totalExpenses.plus(refundsOutflow));
    const netCashFlow = roundMoney(cashInflow.minus(cashOutflow));

    // Accounts Receivable (all open unpaid balances across non-cancelled invoices)
    const allOpenInvoices = await prisma.invoice.findMany({
      where: {
        isDeleted: false,
        status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
        invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
        balanceAmount: { gt: 0 },
      },
      include: { client: { select: { id: true, clientCode: true, companyName: true, primaryMobile: true } } },
      orderBy: { dueDate: 'asc' },
    });

    const accountsReceivable = allOpenInvoices.reduce(
      (acc, inv) => acc.plus(toDecimal(inv.balanceAmount)),
      toDecimal(0)
    );

    // Accounts Payable (unpaid commissions + pending payroll)
    const commissionsPayable = pendingCommissions.reduce(
      (acc, c) => acc.plus(toDecimal(c.commissionAmount)),
      toDecimal(0)
    );
    const payrollPayable = pendingPayrolls.reduce(
      (acc, p) => acc.plus(toDecimal(p.finalPayable)),
      toDecimal(0)
    );
    const accountsPayable = roundMoney(commissionsPayable.plus(payrollPayable));

    // Direct project / delivery expenses vs operating expenses for Gross vs Net Profit
    const directCostCategories = new Set([
      'DEVELOPER_PAYMENTS',
      'HOSTING',
      'DOMAIN',
      'FREELANCER_PAYMENTS',
      'COMMISSIONS',
    ]);
    let directCosts = toDecimal(0);
    for (const e of expenses) {
      if (directCostCategories.has(e.category)) {
        directCosts = directCosts.plus(toDecimal(e.totalAmount));
      }
    }

    const grossProfit = roundMoney(netInvoicedRevenue.minus(directCosts));
    const netProfit = roundMoney(netInvoicedRevenue.minus(totalExpenses));
    const cashProfit = roundMoney(netCashCollected.minus(totalExpenses));
    const profitMargin = netInvoicedRevenue.gt(0)
      ? roundMoney(netProfit.div(netInvoicedRevenue).mul(100)).toNumber()
      : 0;

    // MRR & ARR from active recurring subscriptions/licenses
    let mrr = toDecimal(0);
    for (const alloc of activeAllocations) {
      const price = toDecimal(alloc.sellingPrice);
      if (alloc.licenseType === 'MONTHLY') {
        mrr = mrr.plus(price);
      } else if (alloc.licenseType === 'YEARLY') {
        mrr = mrr.plus(price.div(12));
      }
    }
    const arr = roundMoney(mrr.mul(12));

    // ARPC, CLV, APV
    const arpc =
      activeCustomersCount > 0
        ? roundMoney(netCashCollected.div(activeCustomersCount)).toNumber()
        : 0;
    const apv =
      projects.length > 0
        ? roundMoney(
            projects
              .reduce((acc, p) => acc.plus(toDecimal(p.projectValue)), toDecimal(0))
              .div(projects.length)
          ).toNumber()
        : 0;

    // Monthly P&L & Cash Flow trend (last 12 months)
    const monthlyTrend: Record<
      string,
      { month: string; invoicedRevenue: number; cashCollected: number; expenses: number; netProfit: number }
    > = {};

    const addMonth = (date: Date) => {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyTrend[key]) {
        monthlyTrend[key] = {
          month: key,
          invoicedRevenue: 0,
          cashCollected: 0,
          expenses: 0,
          netProfit: 0,
        };
      }
      return monthlyTrend[key];
    };

    for (const inv of invoices) {
      if (inv.invoiceType === 'CREDIT_NOTE') continue;
      const bucket = addMonth(new Date(inv.issueDate));
      bucket.invoicedRevenue = Number(
        (bucket.invoicedRevenue + toNumber(inv.totalAmount)).toFixed(2)
      );
    }
    for (const p of payments) {
      if (p.isRefund) continue;
      const bucket = addMonth(new Date(p.paymentDate));
      bucket.cashCollected = Number((bucket.cashCollected + toNumber(p.amount)).toFixed(2));
    }
    for (const e of expenses) {
      const bucket = addMonth(new Date(e.expenseDate));
      bucket.expenses = Number((bucket.expenses + toNumber(e.totalAmount)).toFixed(2));
    }

    const monthlySeries = Object.values(monthlyTrend)
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        ...m,
        netProfit: Number((m.invoicedRevenue - m.expenses).toFixed(2)),
      }));

    res.json({
      kpis: {
        invoicedRevenue: netInvoicedRevenue.toNumber(),
        invoicedTaxable: roundMoney(invoicedTaxable).toNumber(),
        cashCollected: netCashCollected.toNumber(),
        cashInflow: roundMoney(cashInflow).toNumber(),
        cashOutflow: cashOutflow.toNumber(),
        netCashFlow: netCashFlow.toNumber(),
        totalExpenses: roundMoney(totalExpenses).toNumber(),
        grossProfit: grossProfit.toNumber(),
        netProfit: netProfit.toNumber(),
        cashProfit: cashProfit.toNumber(),
        remainingCash: cashProfit.toNumber(),
        profitMargin,
        accountsReceivable: roundMoney(accountsReceivable).toNumber(),
        accountsPayable: accountsPayable.toNumber(),
        mrr: roundMoney(mrr).toNumber(),
        arr: arr.toNumber(),
        averageRevenuePerCustomer: arpc,
        averageProjectValue: apv,
      },
      gstSummary: {
        outputCgst: roundMoney(totalCgst).toNumber(),
        outputSgst: roundMoney(totalSgst).toNumber(),
        outputIgst: roundMoney(totalIgst).toNumber(),
        totalOutputGst: roundMoney(totalCgst.plus(totalSgst).plus(totalIgst)).toNumber(),
        inputGstCredit: roundMoney(inputGst).toNumber(),
        netGstPayable: roundMoney(
          totalCgst.plus(totalSgst).plus(totalIgst).minus(inputGst)
        ).toNumber(),
      },
      revenueByCategory,
      expenseByCategory,
      inflowByMode,
      monthlySeries,
      receivables: allOpenInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        clientId: inv.clientId,
        clientCode: inv.client.clientCode,
        companyName: inv.client.companyName,
        primaryMobile: inv.client.primaryMobile,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        totalAmount: toNumber(inv.totalAmount),
        paidAmount: toNumber(inv.paidAmount),
        balanceAmount: toNumber(inv.balanceAmount),
        isOverdue: new Date(inv.dueDate) < new Date(),
      })),
      payables: {
        commissions: pendingCommissions.map((c) => ({
          id: c.id,
          code: c.commissionCode,
          recipient: c.referralPartner?.name || c.employee?.fullName || 'Partner',
          amount: toNumber(c.commissionAmount),
          status: c.status,
        })),
        payroll: pendingPayrolls.map((p) => ({
          id: p.id,
          code: p.payrollCode,
          employee: p.employee.fullName,
          period: `${p.month}/${p.year}`,
          amount: toNumber(p.finalPayable),
          status: p.paymentStatus,
        })),
      },
    });
  })
);

export default router;
