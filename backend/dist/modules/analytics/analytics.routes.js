"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const money_1 = require("../../utils/money");
const settings_routes_1 = require("../settings/settings.routes");
const router = (0, express_1.Router)();
// Executive Command Center Dashboard (All 15 KPIs, 10 Charts, 10 Widgets)
router.get('/dashboard', auth_1.authenticate, (0, auth_1.requirePermission)('dashboard'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { preset = 'all', from, to, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const inRange = (date) => {
        if (startDate && date < startDate)
            return false;
        if (endDate && date > endDate)
            return false;
        return true;
    };
    const [clients, quotations, purchaseOrders, invoices, payments, expenses, projects, employees, followUps, allocations, commissions,] = await Promise.all([
        prisma_1.prisma.client.findMany({
            where: { isDeleted: false },
            include: {
                assignedSalesperson: { select: { id: true, fullName: true } },
            },
            orderBy: { createdAt: 'desc' },
        }),
        prisma_1.prisma.quotation.findMany({
            where: { isDeleted: false },
            include: { client: { select: { id: true, companyName: true, clientCode: true } } },
            orderBy: { issueDate: 'desc' },
        }),
        prisma_1.prisma.purchaseOrder.findMany({
            where: { isDeleted: false },
            include: { client: { select: { id: true, companyName: true } } },
            orderBy: { poDate: 'desc' },
        }),
        prisma_1.prisma.invoice.findMany({
            where: { isDeleted: false, status: { notIn: ['CANCELLED', 'DRAFT'] } },
            include: {
                client: {
                    select: {
                        id: true,
                        companyName: true,
                        city: true,
                        locationType: true,
                        businessCategory: true,
                        assignedSalespersonId: true,
                    },
                },
                items: { include: { product: { select: { id: true, name: true } } } },
            },
            orderBy: { issueDate: 'desc' },
        }),
        prisma_1.prisma.payment.findMany({
            where: { isDeleted: false },
            include: { client: { select: { id: true, companyName: true } } },
            orderBy: { paymentDate: 'desc' },
        }),
        prisma_1.prisma.expense.findMany({
            where: { isDeleted: false },
            orderBy: { expenseDate: 'desc' },
        }),
        prisma_1.prisma.project.findMany({
            where: { isDeleted: false },
            include: { client: { select: { companyName: true } } },
            orderBy: { createdAt: 'desc' },
        }),
        prisma_1.prisma.employee.findMany({
            where: { isDeleted: false },
            include: {
                salesClients: { where: { isDeleted: false } },
            },
        }),
        prisma_1.prisma.followUp.findMany({
            where: { status: 'PENDING' },
            include: {
                client: { select: { id: true, companyName: true, primaryMobile: true } },
                assignedTo: { select: { id: true, fullName: true } },
            },
            orderBy: { dueDate: 'asc' },
        }),
        prisma_1.prisma.clientSoftware.findMany({
            where: { purchaseType: 'PAID', maintenanceStatus: 'ACTIVE' },
            include: { client: { select: { companyName: true } }, product: { select: { name: true } } },
        }),
        prisma_1.prisma.commission.findMany({
            where: { status: { in: ['ELIGIBLE', 'APPROVED', 'PENDING'] } },
        }),
    ]);
    // Filter date-scoped collections
    const scopedClients = clients.filter((c) => inRange(new Date(c.createdAt)));
    const scopedInvoices = invoices.filter((i) => i.invoiceType !== 'PROFORMA' && inRange(new Date(i.issueDate)));
    const scopedPayments = payments.filter((p) => inRange(new Date(p.paymentDate)));
    const scopedExpenses = expenses.filter((e) => inRange(new Date(e.expenseDate)));
    const scopedQuotes = quotations.filter((q) => inRange(new Date(q.issueDate)));
    const scopedPOs = purchaseOrders.filter((po) => inRange(new Date(po.poDate)));
    // 15 Main KPIs
    const totalClients = clients.length;
    const totalLeads = clients.filter((c) => c.isLead && c.status !== 'CONVERTED_CUSTOMER').length;
    const activeCustomers = clients.filter((c) => !c.isLead || c.status === 'CONVERTED_CUSTOMER').length;
    const convertedCustomers = scopedClients.filter((c) => !c.isLead || c.status === 'CONVERTED_CUSTOMER').length;
    const eligibleLeadsCount = scopedClients.filter((c) => c.status !== 'NOT_INTERESTED').length;
    const conversionRate = eligibleLeadsCount > 0
        ? Number(((convertedCustomers / eligibleLeadsCount) * 100).toFixed(1))
        : 0;
    // Total Revenue = Actual Cash Collected (excluding CREDIT mode & refunds subtracted) + also return invoicedRevenue separately
    let cashRevenue = (0, money_1.toDecimal)(0);
    let creditSalesAmount = (0, money_1.toDecimal)(0);
    let cashSalesAmount = (0, money_1.toDecimal)(0);
    for (const p of scopedPayments) {
        const amt = (0, money_1.toDecimal)(p.amount);
        if (p.paymentMode === 'CREDIT') {
            creditSalesAmount = creditSalesAmount.plus(amt);
            continue;
        }
        if (p.isRefund) {
            cashRevenue = cashRevenue.minus(amt);
        }
        else {
            cashRevenue = cashRevenue.plus(amt);
            cashSalesAmount = cashSalesAmount.plus(amt);
        }
    }
    const invoicedRevenue = scopedInvoices.reduce((acc, inv) => {
        if (inv.invoiceType === 'CREDIT_NOTE')
            return acc.minus((0, money_1.toDecimal)(inv.totalAmount));
        return acc.plus((0, money_1.toDecimal)(inv.totalAmount));
    }, (0, money_1.toDecimal)(0));
    const totalOutstandingPayments = invoices
        .filter((i) => i.invoiceType !== 'PROFORMA' && i.invoiceType !== 'CREDIT_NOTE')
        .reduce((acc, i) => acc.plus((0, money_1.toDecimal)(i.balanceAmount)), (0, money_1.toDecimal)(0));
    // Add unpaid invoice balances to credit sales chart visibility
    const unpaidInvoicesValue = invoices
        .filter((i) => i.invoiceType !== 'PROFORMA' && (0, money_1.toNumber)(i.balanceAmount) > 0 && inRange(new Date(i.issueDate)))
        .reduce((acc, i) => acc.plus((0, money_1.toDecimal)(i.balanceAmount)), (0, money_1.toDecimal)(0));
    const totalExpenses = scopedExpenses.reduce((acc, e) => acc.plus((0, money_1.toDecimal)(e.totalAmount)), (0, money_1.toDecimal)(0));
    const netProfit = (0, money_1.roundMoney)(invoicedRevenue.minus(totalExpenses));
    const remainingCash = (0, money_1.roundMoney)(cashRevenue.minus(totalExpenses));
    // MRR
    let mrr = (0, money_1.toDecimal)(0);
    for (const a of allocations) {
        if (a.licenseType === 'MONTHLY')
            mrr = mrr.plus((0, money_1.toDecimal)(a.sellingPrice));
        else if (a.licenseType === 'YEARLY')
            mrr = mrr.plus((0, money_1.toDecimal)(a.sellingPrice).div(12));
    }
    const totalQuotations = scopedQuotes.length;
    const pendingQuotations = quotations.filter((q) => ['DRAFT', 'SENT', 'VIEWED'].includes(q.status)).length;
    const totalPurchaseOrders = scopedPOs.length;
    const activeProjects = projects.filter((p) => !['COMPLETED', 'ON_HOLD'].includes(p.status)).length;
    const totalEmployees = employees.filter((e) => e.employmentStatus === 'ACTIVE').length;
    // 10 Dashboard Charts
    // 1 & 2 & 10: Monthly Revenue vs Expenses, Profit Growth, Monthly Customer Growth
    const monthBuckets = {};
    const getBucket = (d) => {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!monthBuckets[key]) {
            monthBuckets[key] = {
                month: key,
                revenue: 0,
                cashCollected: 0,
                expenses: 0,
                profit: 0,
                newCustomers: 0,
                leads: 0,
                converted: 0,
            };
        }
        return monthBuckets[key];
    };
    for (const inv of scopedInvoices) {
        if (inv.invoiceType === 'CREDIT_NOTE')
            continue;
        const b = getBucket(new Date(inv.issueDate));
        b.revenue = Number((b.revenue + (0, money_1.toNumber)(inv.totalAmount)).toFixed(2));
    }
    for (const p of scopedPayments) {
        if (p.isRefund || p.paymentMode === 'CREDIT')
            continue;
        const b = getBucket(new Date(p.paymentDate));
        b.cashCollected = Number((b.cashCollected + (0, money_1.toNumber)(p.amount)).toFixed(2));
    }
    for (const e of scopedExpenses) {
        const b = getBucket(new Date(e.expenseDate));
        b.expenses = Number((b.expenses + (0, money_1.toNumber)(e.totalAmount)).toFixed(2));
    }
    for (const c of scopedClients) {
        const b = getBucket(new Date(c.createdAt));
        b.leads += 1;
        if (!c.isLead || c.status === 'CONVERTED_CUSTOMER') {
            b.newCustomers += 1;
            b.converted += 1;
        }
    }
    const monthlySeries = Object.values(monthBuckets)
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((m) => ({
        ...m,
        profit: Number((m.revenue - m.expenses).toFixed(2)),
    }));
    // 4: Customer Acquisition by Category
    const categoryCountMap = {};
    for (const c of scopedClients) {
        const cat = c.customCategory || c.businessCategory;
        if (!categoryCountMap[cat])
            categoryCountMap[cat] = { category: cat, leads: 0, customers: 0 };
        categoryCountMap[cat].leads += 1;
        if (!c.isLead || c.status === 'CONVERTED_CUSTOMER') {
            categoryCountMap[cat].customers += 1;
        }
    }
    // 5: Revenue by Software Product
    const productRevMap = {};
    for (const inv of scopedInvoices) {
        if (inv.invoiceType === 'CREDIT_NOTE')
            continue;
        for (const it of inv.items) {
            const name = it.product?.name || it.itemName;
            productRevMap[name] = Number(((productRevMap[name] || 0) + (0, money_1.toNumber)(it.totalAmount)).toFixed(2));
        }
    }
    // 6: Revenue by City and Location
    const cityRevMap = {};
    for (const inv of scopedInvoices) {
        if (inv.invoiceType === 'CREDIT_NOTE')
            continue;
        const city = inv.client?.city || 'Unspecified';
        cityRevMap[city] = Number(((cityRevMap[city] || 0) + (0, money_1.toNumber)(inv.totalAmount)).toFixed(2));
    }
    // 7: Cash vs Credit Transactions
    const cashVsCredit = [
        { name: 'Cash / UPI / Bank Collected', value: (0, money_1.roundMoney)(cashSalesAmount).toNumber() },
        { name: 'Credit / Outstanding', value: (0, money_1.roundMoney)(unpaidInvoicesValue.plus(creditSalesAmount)).toNumber() },
    ];
    // 8: Outstanding Payments by Client
    const outstandingByClientMap = {};
    for (const inv of invoices) {
        const bal = (0, money_1.toNumber)(inv.balanceAmount);
        if (bal > 0 && inv.invoiceType !== 'PROFORMA') {
            const name = inv.client.companyName;
            outstandingByClientMap[name] = Number(((outstandingByClientMap[name] || 0) + bal).toFixed(2));
        }
    }
    // 9: Sales Performance by Employee
    const empPerf = employees
        .filter((e) => e.salesClients.length > 0 || ['SALES_EXECUTIVE', 'BUSINESS_DEVELOPMENT_EXECUTIVE'].includes(e.category))
        .map((e) => {
        const empInvoices = invoices.filter((inv) => inv.client.assignedSalespersonId === e.id && inv.invoiceType !== 'CREDIT_NOTE');
        const rev = empInvoices.reduce((acc, inv) => acc + (0, money_1.toNumber)(inv.totalAmount), 0);
        const converted = e.salesClients.filter((c) => !c.isLead).length;
        return {
            id: e.id,
            name: e.fullName,
            leads: e.salesClients.length,
            converted,
            revenue: Number(rev.toFixed(2)),
        };
    })
        .sort((a, b) => b.revenue - a.revenue);
    // 10 Dashboard Widgets
    const now = new Date();
    const pendingPaymentsList = invoices
        .filter((i) => (0, money_1.toNumber)(i.balanceAmount) > 0 && i.invoiceType !== 'PROFORMA')
        .slice(0, 8)
        .map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        clientName: i.client.companyName,
        dueDate: i.dueDate,
        balanceAmount: (0, money_1.toNumber)(i.balanceAmount),
        isOverdue: new Date(i.dueDate) < now,
    }));
    const upcomingDueDates = [...pendingPaymentsList]
        .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
        .slice(0, 6);
    const notifications = [];
    const overdueInvoices = pendingPaymentsList.filter((p) => p.isOverdue);
    if (overdueInvoices.length > 0) {
        notifications.push({
            severity: 'danger',
            title: `${overdueInvoices.length} Overdue Invoice(s)`,
            detail: `Immediate collection follow-up needed for ₹${overdueInvoices
                .reduce((a, b) => a + b.balanceAmount, 0)
                .toLocaleString('en-IN')}`,
            link: '/invoices',
        });
    }
    const overdueFollowUps = followUps.filter((f) => new Date(f.dueDate) < now);
    if (overdueFollowUps.length > 0) {
        notifications.push({
            severity: 'warning',
            title: `${overdueFollowUps.length} Overdue Follow-up(s)`,
            detail: `Next: ${overdueFollowUps[0].title} (${overdueFollowUps[0].client.companyName})`,
            link: '/leads',
        });
    }
    const expiringLicenses = allocations.filter((a) => a.expiryDate &&
        new Date(a.expiryDate).getTime() - now.getTime() <= 30 * 86400000);
    if (expiringLicenses.length > 0) {
        notifications.push({
            severity: 'info',
            title: `${expiringLicenses.length} License Renewal(s) Due`,
            detail: `${expiringLicenses[0].client.companyName} – ${expiringLicenses[0].product.name}`,
            link: '/products',
        });
    }
    if (commissions.length > 0) {
        notifications.push({
            severity: 'info',
            title: `${commissions.length} Pending Commission(s)`,
            detail: `Total unpaid commissions: ₹${commissions
                .reduce((a, c) => a + (0, money_1.toNumber)(c.commissionAmount), 0)
                .toLocaleString('en-IN')}`,
            link: '/commissions',
        });
    }
    res.json({
        kpis: {
            totalClients,
            totalLeads,
            activeCustomers,
            convertedCustomers,
            conversionRate,
            totalRevenue: (0, money_1.roundMoney)(cashRevenue).toNumber(),
            invoicedRevenue: (0, money_1.roundMoney)(invoicedRevenue).toNumber(),
            totalOutstandingPayments: (0, money_1.roundMoney)(totalOutstandingPayments).toNumber(),
            totalExpenses: (0, money_1.roundMoney)(totalExpenses).toNumber(),
            remainingCash: remainingCash.toNumber(),
            netProfit: netProfit.toNumber(),
            mrr: (0, money_1.roundMoney)(mrr).toNumber(),
            totalQuotations,
            pendingQuotations,
            totalPurchaseOrders,
            activeProjects,
            totalEmployees,
        },
        charts: {
            monthlySeries,
            leadsVsConverted: monthlySeries.map((m) => ({
                month: m.month,
                leads: m.leads,
                converted: m.converted,
            })),
            acquisitionByCategory: Object.values(categoryCountMap),
            revenueByProduct: Object.entries(productRevMap).map(([name, value]) => ({ name, value })),
            revenueByCity: Object.entries(cityRevMap).map(([city, value]) => ({ city, value })),
            cashVsCredit,
            outstandingByClient: Object.entries(outstandingByClientMap)
                .map(([client, amount]) => ({ client, amount }))
                .sort((a, b) => b.amount - a.amount)
                .slice(0, 8),
            salesByEmployee: empPerf,
        },
        widgets: {
            recentClients: clients.slice(0, 6).map((c) => ({
                id: c.id,
                clientCode: c.clientCode,
                companyName: c.companyName,
                businessCategory: c.businessCategory,
                city: c.city,
                status: c.status,
                isLead: c.isLead,
                createdAt: c.createdAt,
            })),
            recentTransactions: scopedPayments.slice(0, 6).map((p) => ({
                id: p.id,
                receiptNumber: p.receiptNumber,
                clientName: p.client.companyName,
                amount: (0, money_1.toNumber)(p.amount),
                paymentMode: p.paymentMode,
                isRefund: p.isRefund,
                paymentDate: p.paymentDate,
            })),
            pendingPayments: pendingPaymentsList,
            upcomingDueDates,
            followUpReminders: followUps.slice(0, 8),
            recentQuotations: quotations.slice(0, 6).map((q) => ({
                id: q.id,
                quotationNumber: q.quotationNumber,
                clientName: q.client.companyName,
                totalAmount: (0, money_1.toNumber)(q.totalAmount),
                status: q.status,
                expiryDate: q.expiryDate,
            })),
            projectsInProgress: projects
                .filter((p) => !['COMPLETED', 'ON_HOLD'].includes(p.status))
                .slice(0, 6)
                .map((p) => ({
                id: p.id,
                projectCode: p.projectCode,
                name: p.name,
                clientName: p.client.companyName,
                status: p.status,
                completionPercentage: p.completionPercentage,
                deadline: p.deadline,
            })),
            recentPurchaseOrders: purchaseOrders.slice(0, 6).map((po) => ({
                id: po.id,
                poRecordId: po.poRecordId,
                customerPoNumber: po.customerPoNumber,
                clientName: po.client.companyName,
                totalAmount: (0, money_1.toNumber)(po.totalAmount),
                status: po.status,
            })),
            employeePerformance: empPerf.slice(0, 6),
            notifications,
        },
    });
}));
// Section 10 & 17: Conversion Analytics, Category Performance, CLV, Risk Analysis, Growth & BI Insights
router.get('/intelligence', auth_1.authenticate, (0, auth_1.requirePermission)('analytics'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const [clients, invoices, payments, products, quotations, allocations, interactions, employees] = await Promise.all([
        prisma_1.prisma.client.findMany({
            where: { isDeleted: false },
            include: { assignedSalesperson: { select: { id: true, fullName: true } } },
        }),
        prisma_1.prisma.invoice.findMany({
            where: {
                isDeleted: false,
                status: { notIn: ['CANCELLED', 'DRAFT'] },
                invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
            },
            include: { items: { include: { product: true } } },
        }),
        prisma_1.prisma.payment.findMany({
            where: { isDeleted: false, isRefund: false, paymentMode: { not: 'CREDIT' } },
        }),
        prisma_1.prisma.product.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.quotation.findMany({
            where: { isDeleted: false },
            include: { client: { select: { id: true, companyName: true } } },
        }),
        prisma_1.prisma.clientSoftware.findMany({
            include: { client: { select: { id: true, companyName: true } }, product: true },
        }),
        prisma_1.prisma.clientInteraction.findMany(),
        prisma_1.prisma.employee.findMany({ where: { isDeleted: false } }),
    ]);
    const invoicesByClient = new Map();
    for (const inv of invoices) {
        invoicesByClient.set(inv.clientId, (invoicesByClient.get(inv.clientId) || 0) + (0, money_1.toNumber)(inv.totalAmount));
    }
    const paymentsByClient = new Map();
    for (const p of payments) {
        paymentsByClient.set(p.clientId, (paymentsByClient.get(p.clientId) || 0) + (0, money_1.toNumber)(p.amount));
    }
    const totalLeads = clients.length;
    const convertedClients = clients.filter((c) => !c.isLead || c.status === 'CONVERTED_CUSTOMER');
    const lostLeads = clients.filter((c) => c.status === 'LOST' || c.status === 'NOT_INTERESTED');
    const eligibleLeads = clients.filter((c) => c.status !== 'NOT_INTERESTED').length;
    const overallConversionRate = eligibleLeads > 0
        ? Number(((convertedClients.length / eligibleLeads) * 100).toFixed(1))
        : 0;
    // Generic dimension breakdown builder
    const buildBreakdown = (keyFn) => {
        const map = {};
        for (const c of clients) {
            const key = keyFn(c) || 'Unspecified';
            if (!map[key]) {
                map[key] = { key, leads: 0, converted: 0, lost: 0, conversionRate: 0, revenue: 0, avgCustomerValue: 0 };
            }
            map[key].leads += 1;
            if (!c.isLead || c.status === 'CONVERTED_CUSTOMER') {
                map[key].converted += 1;
                map[key].revenue = Number((map[key].revenue + (invoicesByClient.get(c.id) || 0)).toFixed(2));
            }
            if (c.status === 'LOST' || c.status === 'NOT_INTERESTED') {
                map[key].lost += 1;
            }
        }
        return Object.values(map)
            .map((row) => ({
            ...row,
            conversionRate: row.leads > 0 ? Number(((row.converted / row.leads) * 100).toFixed(1)) : 0,
            avgCustomerValue: row.converted > 0 ? Number((row.revenue / row.converted).toFixed(2)) : 0,
        }))
            .sort((a, b) => b.revenue - a.revenue || b.conversionRate - a.conversionRate);
    };
    const byCategory = buildBreakdown((c) => c.customCategory || c.businessCategory);
    const bySize = buildBreakdown((c) => c.clientSize);
    const byCity = buildBreakdown((c) => c.city || 'Unspecified');
    const byLeadSource = buildBreakdown((c) => c.leadSource);
    const bySalesperson = buildBreakdown((c) => c.assignedSalesperson?.fullName || 'Unassigned');
    // Product performance
    const productStatsMap = {};
    for (const inv of invoices) {
        for (const it of inv.items) {
            const name = it.product?.name || it.itemName;
            if (!productStatsMap[name])
                productStatsMap[name] = { name, buyers: 0, revenue: 0 };
            productStatsMap[name].buyers += 1;
            productStatsMap[name].revenue = Number((productStatsMap[name].revenue + (0, money_1.toNumber)(it.totalAmount)).toFixed(2));
        }
    }
    const byProduct = Object.values(productStatsMap).sort((a, b) => b.revenue - a.revenue);
    // CLV & Customer Risk Analysis
    const now = new Date();
    const clvList = convertedClients.map((c) => {
        const totalPaid = paymentsByClient.get(c.id) || 0;
        const totalBilled = invoicesByClient.get(c.id) || 0;
        const clientAllocs = allocations.filter((a) => a.clientId === c.id && a.purchaseType === 'PAID');
        const annualRenewalValue = clientAllocs.reduce((acc, a) => {
            if (a.licenseType === 'MONTHLY')
                return acc + (0, money_1.toNumber)(a.sellingPrice) * 12;
            if (a.licenseType === 'YEARLY')
                return acc + (0, money_1.toNumber)(a.sellingPrice);
            return acc;
        }, 0);
        // Estimated 3-year CLV based on actual payments + active recurring renewals
        const estimatedClv = Number((totalPaid + annualRenewalValue * 2).toFixed(2));
        return {
            clientId: c.id,
            clientCode: c.clientCode,
            companyName: c.companyName,
            category: c.businessCategory,
            city: c.city,
            totalPaid: Number(totalPaid.toFixed(2)),
            totalBilled: Number(totalBilled.toFixed(2)),
            annualRenewalValue: Number(annualRenewalValue.toFixed(2)),
            estimatedClv,
        };
    }).sort((a, b) => b.estimatedClv - a.estimatedClv);
    // Risk Analysis
    const delayedPaymentClients = invoices
        .filter((i) => (0, money_1.toNumber)(i.balanceAmount) > 0 && new Date(i.dueDate) < now)
        .map((i) => ({
        invoiceNumber: i.invoiceNumber,
        clientId: i.clientId,
        dueDate: i.dueDate,
        overdueDays: Math.floor((now.getTime() - new Date(i.dueDate).getTime()) / 86400000),
        balanceAmount: (0, money_1.toNumber)(i.balanceAmount),
    }));
    const supportCountsByClient = {};
    for (const inter of interactions) {
        if (inter.type === 'SUPPORT') {
            supportCountsByClient[inter.clientId] = (supportCountsByClient[inter.clientId] || 0) + 1;
        }
    }
    const highSupportClients = Object.entries(supportCountsByClient)
        .filter(([, count]) => count >= 2)
        .map(([clientId, count]) => ({
        clientId,
        companyName: clients.find((c) => c.id === clientId)?.companyName || 'Unknown',
        supportRequests: count,
    }));
    const expiredLicenses = allocations
        .filter((a) => a.expiryDate && new Date(a.expiryDate) < now)
        .map((a) => ({
        clientId: a.clientId,
        companyName: a.client.companyName,
        productName: a.product.name,
        expiryDate: a.expiryDate,
    }));
    const likelyToRenew = allocations
        .filter((a) => a.expiryDate &&
        new Date(a.expiryDate) >= now &&
        new Date(a.expiryDate).getTime() - now.getTime() <= 45 * 86400000)
        .map((a) => ({
        clientId: a.clientId,
        companyName: a.client.companyName,
        productName: a.product.name,
        expiryDate: a.expiryDate,
        sellingPrice: (0, money_1.toNumber)(a.sellingPrice),
    }));
    // Real Data-Driven Business Insights (never invent fake insights when insufficient data)
    const insights = [];
    if (clients.length < 3) {
        insights.push({
            type: 'action',
            title: 'Insufficient Data for Statistical Trends',
            message: `Only ${clients.length} client/lead record(s) exist. Add more leads, quotations, and invoices to unlock category conversion and city expansion insights.`,
        });
    }
    else {
        const bestCat = [...byCategory].filter((c) => c.leads >= 2).sort((a, b) => b.conversionRate - a.conversionRate)[0];
        if (bestCat) {
            insights.push({
                type: 'opportunity',
                title: `Best Converting Category: ${bestCat.key}`,
                message: `${bestCat.key} converts at ${bestCat.conversionRate}% (${bestCat.converted}/${bestCat.leads} leads) with ₹${bestCat.revenue.toLocaleString('en-IN')} revenue. Prioritize marketing here.`,
            });
        }
        const lowConvHighLead = byCategory.find((c) => c.leads >= 3 && c.conversionRate < 25);
        if (lowConvHighLead) {
            insights.push({
                type: 'warning',
                title: `Low Conversion Alert: ${lowConvHighLead.key}`,
                message: `${lowConvHighLead.leads} leads generated in ${lowConvHighLead.key} but only ${lowConvHighLead.conversionRate}% converted. Review pricing or demo pitch.`,
            });
        }
        const unrespondedQuotes = quotations.filter((q) => ['SENT', 'VIEWED'].includes(q.status));
        if (unrespondedQuotes.length > 0) {
            insights.push({
                type: 'action',
                title: `${unrespondedQuotes.length} Pending Quotation Follow-Up(s)`,
                message: `Follow up on sent quotations (${unrespondedQuotes.map((q) => q.quotationNumber).slice(0, 3).join(', ')}) worth ₹${unrespondedQuotes.reduce((a, q) => a + (0, money_1.toNumber)(q.totalAmount), 0).toLocaleString('en-IN')}.`,
            });
        }
        if (delayedPaymentClients.length > 0) {
            insights.push({
                type: 'warning',
                title: `${delayedPaymentClients.length} Overdue Payment(s)`,
                message: `₹${delayedPaymentClients.reduce((a, d) => a + d.balanceAmount, 0).toLocaleString('en-IN')} is overdue across ${delayedPaymentClients.length} invoice(s).`,
            });
        }
        const topCity = byCity.find((c) => c.key !== 'Unspecified' && c.revenue > 0);
        if (topCity) {
            insights.push({
                type: 'opportunity',
                title: `Strongest City Market: ${topCity.key}`,
                message: `${topCity.key} leads with ₹${topCity.revenue.toLocaleString('en-IN')} revenue across ${topCity.converted} customer(s).`,
            });
        }
    }
    // Business Growth Tracker
    const growthTracker = {
        totalCustomers: convertedClients.length,
        totalProducts: products.length,
        totalEmployees: employees.length,
        citiesServed: [...new Set(convertedClients.map((c) => c.city).filter(Boolean))].length,
        countriesServed: [...new Set(convertedClients.map((c) => c.country).filter(Boolean))].length,
    };
    res.json({
        summary: {
            totalLeads,
            totalConvertedCustomers: convertedClients.length,
            totalLostLeads: lostLeads.length,
            overallConversionRate,
        },
        highlights: {
            bestConvertingCategory: byCategory.sort((a, b) => b.conversionRate - a.conversionRate)[0] || null,
            highestRevenueCategory: byCategory.sort((a, b) => b.revenue - a.revenue)[0] || null,
            mostProfitableProduct: byProduct[0] || null,
            mostSuccessfulLeadSource: byLeadSource[0] || null,
            bestPerformingCity: byCity[0] || null,
            highestPerformingSalesperson: bySalesperson.find((s) => s.key !== 'Unassigned') || null,
        },
        breakdowns: {
            byCategory,
            bySize,
            byCity,
            byLeadSource,
            bySalesperson,
            byProduct,
        },
        clvList: clvList.slice(0, 20),
        riskAnalysis: {
            delayedPaymentClients,
            highSupportClients,
            expiredLicenses,
            likelyToRenew,
        },
        growthTracker,
        insights,
    });
}));
// Section 17A: Owner's AI Business Intelligence Assistant (Grounded 100% in live DB figures)
router.post('/assistant', auth_1.authenticate, (0, auth_1.requirePermission)('analytics'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { question } = zod_1.z.object({ question: zod_1.z.string().min(2) }).parse(req.body);
    const q = question.toLowerCase();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const [clients, invoices, payments, expenses, commissions, projects, followUps, campaigns] = await Promise.all([
        prisma_1.prisma.client.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.invoice.findMany({
            where: { isDeleted: false, status: { notIn: ['CANCELLED', 'DRAFT'] } },
            include: { client: true, items: { include: { product: true } } },
        }),
        prisma_1.prisma.payment.findMany({
            where: { isDeleted: false, isRefund: false, paymentMode: { not: 'CREDIT' } },
        }),
        prisma_1.prisma.expense.findMany({ where: { isDeleted: false } }),
        prisma_1.prisma.commission.findMany({
            where: { status: { in: ['PENDING', 'ELIGIBLE', 'APPROVED'] } },
        }),
        prisma_1.prisma.project.findMany({
            where: { isDeleted: false },
            include: { expenses: { where: { isDeleted: false } }, client: true },
        }),
        prisma_1.prisma.followUp.findMany({
            where: { status: 'PENDING' },
            include: { client: true },
            orderBy: { dueDate: 'asc' },
        }),
        prisma_1.prisma.campaign.findMany(),
    ]);
    const fmt = (n) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    const monthCash = payments
        .filter((p) => new Date(p.paymentDate) >= monthStart && new Date(p.paymentDate) <= monthEnd)
        .reduce((acc, p) => acc + (0, money_1.toNumber)(p.amount), 0);
    const monthInvoiced = invoices
        .filter((i) => i.invoiceType !== 'PROFORMA' &&
        i.invoiceType !== 'CREDIT_NOTE' &&
        new Date(i.issueDate) >= monthStart &&
        new Date(i.issueDate) <= monthEnd)
        .reduce((acc, i) => acc + (0, money_1.toNumber)(i.totalAmount), 0);
    const monthExpenses = expenses
        .filter((e) => new Date(e.expenseDate) >= monthStart && new Date(e.expenseDate) <= monthEnd)
        .reduce((acc, e) => acc + (0, money_1.toNumber)(e.totalAmount), 0);
    const totalPending = invoices
        .filter((i) => i.invoiceType !== 'PROFORMA' && (0, money_1.toNumber)(i.balanceAmount) > 0)
        .reduce((acc, i) => acc + (0, money_1.toNumber)(i.balanceAmount), 0);
    const totalCommissionOwed = commissions.reduce((a, c) => a + (0, money_1.toNumber)(c.commissionAmount), 0);
    // Compute product revenue
    const prodRev = {};
    for (const inv of invoices) {
        if (inv.invoiceType === 'PROFORMA' || inv.invoiceType === 'CREDIT_NOTE')
            continue;
        for (const it of inv.items) {
            const name = it.product?.name || it.itemName;
            prodRev[name] = (prodRev[name] || 0) + (0, money_1.toNumber)(it.totalAmount);
        }
    }
    const topProduct = Object.entries(prodRev).sort((a, b) => b[1] - a[1])[0];
    // Category conversion
    const catStats = {};
    for (const c of clients) {
        const k = c.customCategory || c.businessCategory;
        if (!catStats[k])
            catStats[k] = { leads: 0, converted: 0 };
        catStats[k].leads += 1;
        if (!c.isLead || c.status === 'CONVERTED_CUSTOMER')
            catStats[k].converted += 1;
    }
    const bestCat = Object.entries(catStats)
        .map(([cat, s]) => ({ cat, ...s, rate: s.leads > 0 ? (s.converted / s.leads) * 100 : 0 }))
        .sort((a, b) => b.rate - a.rate)[0];
    // City performance
    const cityRev = {};
    for (const inv of invoices) {
        if (inv.invoiceType === 'PROFORMA' || inv.invoiceType === 'CREDIT_NOTE')
            continue;
        const city = inv.client.city || 'Unknown';
        cityRev[city] = (cityRev[city] || 0) + (0, money_1.toNumber)(inv.totalAmount);
    }
    const topCities = Object.entries(cityRev).sort((a, b) => b[1] - a[1]);
    // Losing projects
    const losingProjects = projects
        .map((p) => {
        const exp = p.expenses.reduce((a, e) => a + (0, money_1.toNumber)(e.totalAmount), 0);
        const val = (0, money_1.toNumber)(p.projectValue);
        return { name: p.name, client: p.client.companyName, profit: val - exp, val, exp };
    })
        .filter((p) => p.profit < 0);
    let answer = '';
    const metricsUsed = {};
    if (q.includes('earn') || q.includes('month') || q.includes('revenue')) {
        answer = `For the current month (${now.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}): Actual cash collected is ${fmt(monthCash)}, total invoiced revenue is ${fmt(monthInvoiced)}, and expenses recorded are ${fmt(monthExpenses)}. Net accrual profit this month is ${fmt(monthInvoiced - monthExpenses)}.`;
        metricsUsed.monthCashCollected = monthCash;
        metricsUsed.monthInvoiced = monthInvoiced;
        metricsUsed.monthExpenses = monthExpenses;
    }
    else if (q.includes('software') || q.includes('product') || q.includes('profit')) {
        answer = topProduct
            ? `Based on actual invoice records, "${topProduct[0]}" has generated the highest revenue at ${fmt(topProduct[1])}.`
            : 'No product invoice records exist yet to determine top-performing software.';
        metricsUsed.productRevenue = prodRev;
    }
    else if (q.includes('category') || q.includes('conversion')) {
        answer = bestCat
            ? `The best-converting category is ${bestCat.cat} with a ${bestCat.rate.toFixed(1)}% conversion rate (${bestCat.converted} converted out of ${bestCat.leads} leads).`
            : 'No lead/category data is available yet.';
        metricsUsed.categoryStats = catStats;
    }
    else if (q.includes('pending') || q.includes('receivable') || q.includes('owe')) {
        if (q.includes('commission')) {
            answer = `You currently owe ${fmt(totalCommissionOwed)} across ${commissions.length} unpaid commission record(s).`;
            metricsUsed.totalCommissionOwed = totalCommissionOwed;
        }
        else {
            const debtors = invoices
                .filter((i) => (0, money_1.toNumber)(i.balanceAmount) > 0 && i.invoiceType !== 'PROFORMA')
                .slice(0, 5)
                .map((i) => `${i.client.companyName} (${i.invoiceNumber}: ${fmt((0, money_1.toNumber)(i.balanceAmount))})`);
            answer = `Total pending receivables from customers is ${fmt(totalPending)}.${debtors.length > 0 ? ` Top pending invoices: ${debtors.join('; ')}.` : ''}`;
            metricsUsed.totalPending = totalPending;
        }
    }
    else if (q.includes('follow up') || q.includes('followup')) {
        const list = followUps
            .slice(0, 5)
            .map((f) => `${f.client.companyName} — ${f.title} (Due: ${new Date(f.dueDate).toLocaleDateString('en-IN')})`);
        answer =
            list.length > 0
                ? `There are ${followUps.length} pending follow-up(s). Priority list: ${list.join(' | ')}.`
                : 'All scheduled follow-ups are currently cleared.';
        metricsUsed.pendingFollowUps = followUps.length;
    }
    else if (q.includes('commission')) {
        answer = `Total unpaid commissions owed across partners and employees is ${fmt(totalCommissionOwed)} (${commissions.length} record(s)).`;
        metricsUsed.totalCommissionOwed = totalCommissionOwed;
    }
    else if (q.includes('marketing') || q.includes('spend') || q.includes('budget')) {
        const totalAllCash = payments.reduce((a, p) => a + (0, money_1.toNumber)(p.amount), 0);
        const totalAllExp = expenses.reduce((a, e) => a + (0, money_1.toNumber)(e.totalAmount), 0);
        const freeCash = Math.max(totalAllCash - totalAllExp, 0);
        const suggestedCap = Math.round(freeCash * 0.15);
        answer = `Based on net cash surplus of ${fmt(freeCash)} (Cash collected ${fmt(totalAllCash)} minus Expenses ${fmt(totalAllExp)}), a safe 15% marketing allocation is ${fmt(suggestedCap)}. You currently have ${campaigns.filter((c) => c.status === 'ACTIVE').length} active campaign(s).`;
        metricsUsed.freeCash = freeCash;
        metricsUsed.suggestedMarketingBudget = suggestedCap;
    }
    else if (q.includes('city') || q.includes('target') || q.includes('location')) {
        answer =
            topCities.length > 0
                ? `Top revenue cities from actual invoices: ${topCities
                    .slice(0, 4)
                    .map(([c, v]) => `${c} (${fmt(v)})`)
                    .join(', ')}. Consider expanding into adjacent districts around ${topCities[0][0]}.`
                : 'Not enough invoiced city data yet to recommend geographic targeting.';
        metricsUsed.cityRevenue = topCities;
    }
    else if (q.includes('losing') || q.includes('loss') || q.includes('project')) {
        answer =
            losingProjects.length > 0
                ? `${losingProjects.length} project(s) currently have expenses exceeding project value: ${losingProjects
                    .map((p) => `${p.name} (${p.client}): Loss of ${fmt(Math.abs(p.profit))}`)
                    .join('; ')}.`
                : `None of your ${projects.length} tracked project(s) are currently losing money.`;
        metricsUsed.losingProjects = losingProjects;
    }
    else {
        answer = `Live Company Snapshot: ${clients.length} total records (${clients.filter((c) => !c.isLead).length} customers, ${clients.filter((c) => c.isLead).length} leads) | Cash this month: ${fmt(monthCash)} | Total pending receivables: ${fmt(totalPending)} | Pending commissions: ${fmt(totalCommissionOwed)} | Pending follow-ups: ${followUps.length}. Ask me about monthly earnings, top software, conversion rates, pending payments, commissions, marketing budget, cities, or losing projects.`;
    }
    res.json({
        question,
        answer,
        metricsUsed,
        generatedAt: new Date().toISOString(),
    });
}));
exports.default = router;
