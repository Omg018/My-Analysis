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
const expenseSchema = zod_1.z.object({
    category: zod_1.z.string().min(1),
    title: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    amount: zod_1.z.number().positive(),
    gstAmount: zod_1.z.number().min(0).default(0),
    expenseDate: zod_1.z.string().optional(),
    paymentMode: zod_1.z.enum(enums_1.PAYMENT_MODES).default('BANK_TRANSFER'),
    vendorName: zod_1.z.string().optional().nullable(),
    referenceNumber: zod_1.z.string().optional().nullable(),
    projectId: zod_1.z.string().optional().nullable(),
    employeeId: zod_1.z.string().optional().nullable(),
    campaignId: zod_1.z.string().optional().nullable(),
});
router.get('/expenses', auth_1.authenticate, (0, auth_1.requirePermission)('finance'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { category, preset, from, to, search, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const expenses = await prisma_1.prisma.expense.findMany({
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
        categories: enums_1.EXPENSE_CATEGORIES,
        items: expenses.map((e) => ({
            ...e,
            amount: (0, money_1.toNumber)(e.amount),
            gstAmount: (0, money_1.toNumber)(e.gstAmount),
            totalAmount: (0, money_1.toNumber)(e.totalAmount),
        })),
    });
}));
router.post('/expenses', auth_1.authenticate, (0, auth_1.requirePermission)('finance'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = expenseSchema.parse(req.body);
    const expenseCode = await (0, numbering_1.generateNextCode)('expense');
    const totalAmount = (0, money_1.roundMoney)((0, money_1.toDecimal)(data.amount).plus((0, money_1.toDecimal)(data.gstAmount)));
    const created = await prisma_1.prisma.expense.create({
        data: {
            expenseCode,
            category: data.category,
            title: data.title,
            description: data.description,
            amount: (0, money_1.roundMoney)(data.amount),
            gstAmount: (0, money_1.roundMoney)(data.gstAmount),
            totalAmount,
            expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
            paymentMode: data.paymentMode,
            vendorName: data.vendorName,
            referenceNumber: data.referenceNumber,
            projectId: data.projectId || null,
            employeeId: data.employeeId || null,
            campaignId: data.campaignId || null,
            createdById: req.user.id,
        },
    });
    if (data.campaignId) {
        await prisma_1.prisma.campaign.update({
            where: { id: data.campaignId },
            data: { actualSpend: { increment: totalAmount } },
        });
    }
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Expense',
        entityId: created.id,
        summary: `Logged expense ${created.expenseCode} (${created.category}) ₹${(0, money_1.toNumber)(created.totalAmount)}`,
    });
    res.status(201).json(created);
}));
router.put('/expenses/:id', auth_1.authenticate, (0, auth_1.requirePermission)('finance'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const data = expenseSchema.partial().parse(req.body);
    const existing = await prisma_1.prisma.expense.findUnique({ where: { id } });
    if (!existing)
        return res.status(404).json({ error: 'Expense not found' });
    const nextAmount = data.amount !== undefined ? (0, money_1.toDecimal)(data.amount) : (0, money_1.toDecimal)(existing.amount);
    const nextGst = data.gstAmount !== undefined ? (0, money_1.toDecimal)(data.gstAmount) : (0, money_1.toDecimal)(existing.gstAmount);
    const totalAmount = (0, money_1.roundMoney)(nextAmount.plus(nextGst));
    const updated = await prisma_1.prisma.expense.update({
        where: { id },
        data: {
            ...data,
            ...(data.expenseDate ? { expenseDate: new Date(data.expenseDate) } : {}),
            amount: (0, money_1.roundMoney)(nextAmount),
            gstAmount: (0, money_1.roundMoney)(nextGst),
            totalAmount,
        },
    });
    res.json(updated);
}));
router.delete('/expenses/:id', auth_1.authenticate, (0, auth_1.requirePermission)('finance'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const deleted = await prisma_1.prisma.expense.update({
        where: { id: String(req.params.id) },
        data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Expense moved to trash', id: deleted.id });
}));
// Comprehensive Financial Reports: P&L, Cash Flow, GST Summary, Receivables & Payables
router.get('/summary', auth_1.authenticate, (0, auth_1.requirePermission)('finance'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { preset, from, to, category, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const dateFilter = (field) => startDate || endDate
        ? {
            [field]: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
            },
        }
        : {};
    const [invoices, payments, expenses, pendingCommissions, pendingPayrolls, activeAllocations, projects, activeCustomersCount] = await Promise.all([
        prisma_1.prisma.invoice.findMany({
            where: {
                isDeleted: false,
                status: { notIn: ['CANCELLED', 'DRAFT'] },
                invoiceType: { notIn: ['PROFORMA'] },
                ...dateFilter('issueDate'),
            },
            include: { client: { select: { id: true, companyName: true, clientCode: true } } },
        }),
        prisma_1.prisma.payment.findMany({
            where: {
                isDeleted: false,
                paymentMode: { not: 'CREDIT' },
                ...dateFilter('paymentDate'),
            },
            include: { client: { select: { id: true, companyName: true } } },
        }),
        prisma_1.prisma.expense.findMany({
            where: {
                isDeleted: false,
                ...(category ? { category } : {}),
                ...dateFilter('expenseDate'),
            },
        }),
        prisma_1.prisma.commission.findMany({
            where: { status: { in: ['PENDING', 'ELIGIBLE', 'APPROVED'] } },
            include: {
                referralPartner: { select: { name: true, shopName: true } },
                employee: { select: { fullName: true } },
            },
        }),
        prisma_1.prisma.payrollRecord.findMany({
            where: { paymentStatus: { in: ['PENDING', 'PROCESSED'] } },
            include: { employee: { select: { fullName: true, employeeCode: true } } },
        }),
        prisma_1.prisma.clientSoftware.findMany({
            where: {
                purchaseType: 'PAID',
                maintenanceStatus: 'ACTIVE',
                licenseType: { in: ['MONTHLY', 'YEARLY'] },
            },
        }),
        prisma_1.prisma.project.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.client.count({ where: { isDeleted: false, isLead: false } }),
    ]);
    // Invoiced Revenue vs Credit Notes (Accrual basis)
    let invoicedGross = (0, money_1.toDecimal)(0);
    let invoicedTaxable = (0, money_1.toDecimal)(0);
    let totalCgst = (0, money_1.toDecimal)(0);
    let totalSgst = (0, money_1.toDecimal)(0);
    let totalIgst = (0, money_1.toDecimal)(0);
    let creditNotesTotal = (0, money_1.toDecimal)(0);
    const revenueByCategory = {};
    for (const inv of invoices) {
        if (inv.invoiceType === 'CREDIT_NOTE') {
            creditNotesTotal = creditNotesTotal.plus((0, money_1.toDecimal)(inv.totalAmount));
            continue;
        }
        const amt = (0, money_1.toDecimal)(inv.totalAmount);
        invoicedGross = invoicedGross.plus(amt);
        invoicedTaxable = invoicedTaxable.plus((0, money_1.toDecimal)(inv.taxableAmount));
        totalCgst = totalCgst.plus((0, money_1.toDecimal)(inv.cgstTotal));
        totalSgst = totalSgst.plus((0, money_1.toDecimal)(inv.sgstTotal));
        totalIgst = totalIgst.plus((0, money_1.toDecimal)(inv.igstTotal));
        const cat = inv.revenueCategory || 'OTHER_REVENUE';
        revenueByCategory[cat] = Number((0, money_1.toDecimal)(revenueByCategory[cat] || 0).plus(amt).toFixed(2));
    }
    const netInvoicedRevenue = (0, money_1.roundMoney)(invoicedGross.minus(creditNotesTotal));
    // Actual Cash Collected (Cash basis - never counts unpaid invoices!)
    let cashInflow = (0, money_1.toDecimal)(0);
    let refundsOutflow = (0, money_1.toDecimal)(0);
    const inflowByMode = {};
    for (const p of payments) {
        const amt = (0, money_1.toDecimal)(p.amount);
        if (p.isRefund) {
            refundsOutflow = refundsOutflow.plus(amt);
        }
        else {
            cashInflow = cashInflow.plus(amt);
            inflowByMode[p.paymentMode] = Number((0, money_1.toDecimal)(inflowByMode[p.paymentMode] || 0).plus(amt).toFixed(2));
        }
    }
    const netCashCollected = (0, money_1.roundMoney)(cashInflow.minus(refundsOutflow));
    // Expenses & Cash Outflow
    let totalExpenses = (0, money_1.toDecimal)(0);
    let inputGst = (0, money_1.toDecimal)(0);
    const expenseByCategory = {};
    for (const e of expenses) {
        const tot = (0, money_1.toDecimal)(e.totalAmount);
        totalExpenses = totalExpenses.plus(tot);
        inputGst = inputGst.plus((0, money_1.toDecimal)(e.gstAmount));
        expenseByCategory[e.category] = Number((0, money_1.toDecimal)(expenseByCategory[e.category] || 0).plus(tot).toFixed(2));
    }
    const cashOutflow = (0, money_1.roundMoney)(totalExpenses.plus(refundsOutflow));
    const netCashFlow = (0, money_1.roundMoney)(cashInflow.minus(cashOutflow));
    // Accounts Receivable (all open unpaid balances across non-cancelled invoices)
    const allOpenInvoices = await prisma_1.prisma.invoice.findMany({
        where: {
            isDeleted: false,
            status: { notIn: ['CANCELLED', 'DRAFT', 'PAID'] },
            invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
            balanceAmount: { gt: 0 },
        },
        include: { client: { select: { id: true, clientCode: true, companyName: true, primaryMobile: true } } },
        orderBy: { dueDate: 'asc' },
    });
    const accountsReceivable = allOpenInvoices.reduce((acc, inv) => acc.plus((0, money_1.toDecimal)(inv.balanceAmount)), (0, money_1.toDecimal)(0));
    // Accounts Payable (unpaid commissions + pending payroll)
    const commissionsPayable = pendingCommissions.reduce((acc, c) => acc.plus((0, money_1.toDecimal)(c.commissionAmount)), (0, money_1.toDecimal)(0));
    const payrollPayable = pendingPayrolls.reduce((acc, p) => acc.plus((0, money_1.toDecimal)(p.finalPayable)), (0, money_1.toDecimal)(0));
    const accountsPayable = (0, money_1.roundMoney)(commissionsPayable.plus(payrollPayable));
    // Direct project / delivery expenses vs operating expenses for Gross vs Net Profit
    const directCostCategories = new Set([
        'DEVELOPER_PAYMENTS',
        'HOSTING',
        'DOMAIN',
        'FREELANCER_PAYMENTS',
        'COMMISSIONS',
    ]);
    let directCosts = (0, money_1.toDecimal)(0);
    for (const e of expenses) {
        if (directCostCategories.has(e.category)) {
            directCosts = directCosts.plus((0, money_1.toDecimal)(e.totalAmount));
        }
    }
    const grossProfit = (0, money_1.roundMoney)(netInvoicedRevenue.minus(directCosts));
    const netProfit = (0, money_1.roundMoney)(netInvoicedRevenue.minus(totalExpenses));
    const cashProfit = (0, money_1.roundMoney)(netCashCollected.minus(totalExpenses));
    const profitMargin = netInvoicedRevenue.gt(0)
        ? (0, money_1.roundMoney)(netProfit.div(netInvoicedRevenue).mul(100)).toNumber()
        : 0;
    // MRR & ARR from active recurring subscriptions/licenses
    let mrr = (0, money_1.toDecimal)(0);
    for (const alloc of activeAllocations) {
        const price = (0, money_1.toDecimal)(alloc.sellingPrice);
        if (alloc.licenseType === 'MONTHLY') {
            mrr = mrr.plus(price);
        }
        else if (alloc.licenseType === 'YEARLY') {
            mrr = mrr.plus(price.div(12));
        }
    }
    const arr = (0, money_1.roundMoney)(mrr.mul(12));
    // ARPC, CLV, APV
    const arpc = activeCustomersCount > 0
        ? (0, money_1.roundMoney)(netCashCollected.div(activeCustomersCount)).toNumber()
        : 0;
    const apv = projects.length > 0
        ? (0, money_1.roundMoney)(projects
            .reduce((acc, p) => acc.plus((0, money_1.toDecimal)(p.projectValue)), (0, money_1.toDecimal)(0))
            .div(projects.length)).toNumber()
        : 0;
    // Monthly P&L & Cash Flow trend (last 12 months)
    const monthlyTrend = {};
    const addMonth = (date) => {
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
        if (inv.invoiceType === 'CREDIT_NOTE')
            continue;
        const bucket = addMonth(new Date(inv.issueDate));
        bucket.invoicedRevenue = Number((bucket.invoicedRevenue + (0, money_1.toNumber)(inv.totalAmount)).toFixed(2));
    }
    for (const p of payments) {
        if (p.isRefund)
            continue;
        const bucket = addMonth(new Date(p.paymentDate));
        bucket.cashCollected = Number((bucket.cashCollected + (0, money_1.toNumber)(p.amount)).toFixed(2));
    }
    for (const e of expenses) {
        const bucket = addMonth(new Date(e.expenseDate));
        bucket.expenses = Number((bucket.expenses + (0, money_1.toNumber)(e.totalAmount)).toFixed(2));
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
            invoicedTaxable: (0, money_1.roundMoney)(invoicedTaxable).toNumber(),
            cashCollected: netCashCollected.toNumber(),
            cashInflow: (0, money_1.roundMoney)(cashInflow).toNumber(),
            cashOutflow: cashOutflow.toNumber(),
            netCashFlow: netCashFlow.toNumber(),
            totalExpenses: (0, money_1.roundMoney)(totalExpenses).toNumber(),
            grossProfit: grossProfit.toNumber(),
            netProfit: netProfit.toNumber(),
            cashProfit: cashProfit.toNumber(),
            remainingCash: cashProfit.toNumber(),
            profitMargin,
            accountsReceivable: (0, money_1.roundMoney)(accountsReceivable).toNumber(),
            accountsPayable: accountsPayable.toNumber(),
            mrr: (0, money_1.roundMoney)(mrr).toNumber(),
            arr: arr.toNumber(),
            averageRevenuePerCustomer: arpc,
            averageProjectValue: apv,
        },
        gstSummary: {
            outputCgst: (0, money_1.roundMoney)(totalCgst).toNumber(),
            outputSgst: (0, money_1.roundMoney)(totalSgst).toNumber(),
            outputIgst: (0, money_1.roundMoney)(totalIgst).toNumber(),
            totalOutputGst: (0, money_1.roundMoney)(totalCgst.plus(totalSgst).plus(totalIgst)).toNumber(),
            inputGstCredit: (0, money_1.roundMoney)(inputGst).toNumber(),
            netGstPayable: (0, money_1.roundMoney)(totalCgst.plus(totalSgst).plus(totalIgst).minus(inputGst)).toNumber(),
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
            totalAmount: (0, money_1.toNumber)(inv.totalAmount),
            paidAmount: (0, money_1.toNumber)(inv.paidAmount),
            balanceAmount: (0, money_1.toNumber)(inv.balanceAmount),
            isOverdue: new Date(inv.dueDate) < new Date(),
        })),
        payables: {
            commissions: pendingCommissions.map((c) => ({
                id: c.id,
                code: c.commissionCode,
                recipient: c.referralPartner?.name || c.employee?.fullName || 'Partner',
                amount: (0, money_1.toNumber)(c.commissionAmount),
                status: c.status,
            })),
            payroll: pendingPayrolls.map((p) => ({
                id: p.id,
                code: p.payrollCode,
                employee: p.employee.fullName,
                period: `${p.month}/${p.year}`,
                amount: (0, money_1.toNumber)(p.finalPayable),
                status: p.paymentStatus,
            })),
        },
    });
}));
exports.default = router;
