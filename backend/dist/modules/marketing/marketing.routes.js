"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const router = (0, express_1.Router)();
const campaignSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    leadSource: zod_1.z.string().min(1),
    startDate: zod_1.z.string().optional(),
    endDate: zod_1.z.string().optional().nullable(),
    budget: zod_1.z.number().min(0).default(0),
    actualSpend: zod_1.z.number().min(0).default(0),
    status: zod_1.z.enum(['PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED']).default('ACTIVE'),
    targetCity: zod_1.z.string().optional().nullable(),
    targetCategory: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
});
router.get('/campaigns', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const campaigns = await prisma_1.prisma.campaign.findMany({
        include: {
            clients: {
                where: { isDeleted: false },
                include: {
                    invoices: {
                        where: {
                            isDeleted: false,
                            status: { notIn: ['CANCELLED', 'DRAFT'] },
                            invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
                        },
                        select: { totalAmount: true, paidAmount: true },
                    },
                },
            },
            expenses: { where: { isDeleted: false }, select: { totalAmount: true } },
        },
        orderBy: { startDate: 'desc' },
    });
    const enriched = campaigns.map((c) => {
        const leadsGenerated = c.clients.length;
        const customersConverted = c.clients.filter((cl) => !cl.isLead).length;
        const revenueGenerated = c.clients.reduce((acc, cl) => acc + cl.invoices.reduce((s, inv) => s + (0, money_1.toNumber)(inv.totalAmount), 0), 0);
        const expenseSpend = c.expenses.reduce((acc, e) => acc + (0, money_1.toNumber)(e.totalAmount), 0);
        const spend = Math.max((0, money_1.toNumber)(c.actualSpend), expenseSpend);
        const cac = customersConverted > 0 ? (0, money_1.roundMoney)(spend / customersConverted).toNumber() : 0;
        const romi = spend > 0
            ? (0, money_1.roundMoney)((0, money_1.toDecimal)(revenueGenerated - spend).div(spend).mul(100)).toNumber()
            : 0;
        return {
            ...c,
            budget: (0, money_1.toNumber)(c.budget),
            actualSpend: spend,
            leadsGenerated,
            customersConverted,
            conversionRate: leadsGenerated > 0 ? Number(((customersConverted / leadsGenerated) * 100).toFixed(1)) : 0,
            revenueGenerated: Number(revenueGenerated.toFixed(2)),
            cac,
            romi,
            netReturn: Number((revenueGenerated - spend).toFixed(2)),
        };
    });
    res.json(enriched);
}));
router.post('/campaigns', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = campaignSchema.parse(req.body);
    const campaignCode = await (0, numbering_1.generateNextCode)('campaign');
    const created = await prisma_1.prisma.campaign.create({
        data: {
            ...data,
            campaignCode,
            startDate: data.startDate ? new Date(data.startDate) : new Date(),
            endDate: data.endDate ? new Date(data.endDate) : null,
        },
    });
    res.status(201).json(created);
}));
router.patch('/campaigns/:id', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = campaignSchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.campaign.update({
        where: { id: String(req.params.id) },
        data: {
            ...data,
            ...(data.startDate ? { startDate: new Date(data.startDate) } : {}),
            ...(data.endDate !== undefined
                ? { endDate: data.endDate ? new Date(data.endDate) : null }
                : {}),
        },
    });
    res.json(updated);
}));
router.delete('/campaigns/:id', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.campaign.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Campaign deleted' });
}));
// Business Opportunity Tracker
const opportunitySchema = zod_1.z.object({
    title: zod_1.z.string().min(1),
    industry: zod_1.z.string().min(1),
    city: zod_1.z.string().min(1),
    state: zod_1.z.string().optional().nullable(),
    country: zod_1.z.string().default('India'),
    estimatedDealValue: zod_1.z.number().min(0).default(0),
    estimatedAcquisitionCost: zod_1.z.number().min(0).default(0),
    outreachStatus: zod_1.z
        .enum(['IDENTIFIED', 'RESEARCHING', 'CONTACTED', 'PITCHED', 'WON', 'DROPPED'])
        .default('IDENTIFIED'),
    notes: zod_1.z.string().optional().nullable(),
});
router.get('/opportunities', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const items = await prisma_1.prisma.businessOpportunity.findMany({
        orderBy: { createdAt: 'desc' },
    });
    res.json(items.map((o) => ({
        ...o,
        estimatedDealValue: (0, money_1.toNumber)(o.estimatedDealValue),
        estimatedAcquisitionCost: (0, money_1.toNumber)(o.estimatedAcquisitionCost),
    })));
}));
router.post('/opportunities', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = opportunitySchema.parse(req.body);
    const created = await prisma_1.prisma.businessOpportunity.create({ data });
    res.status(201).json(created);
}));
router.patch('/opportunities/:id', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = opportunitySchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.businessOpportunity.update({
        where: { id: String(req.params.id) },
        data,
    });
    res.json(updated);
}));
router.delete('/opportunities/:id', auth_1.authenticate, (0, auth_1.requirePermission)('marketing'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.businessOpportunity.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Opportunity deleted' });
}));
exports.default = router;
