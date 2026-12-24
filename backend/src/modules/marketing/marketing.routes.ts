import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';
import { roundMoney, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';

const router = Router();

const campaignSchema = z.object({
  name: z.string().min(1),
  leadSource: z.string().min(1),
  startDate: z.string().optional(),
  endDate: z.string().optional().nullable(),
  budget: z.number().min(0).default(0),
  actualSpend: z.number().min(0).default(0),
  status: z.enum(['PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED']).default('ACTIVE'),
  targetCity: z.string().optional().nullable(),
  targetCategory: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.get(
  '/campaigns',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (_req, res) => {
    const campaigns = await prisma.campaign.findMany({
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
      const revenueGenerated = c.clients.reduce(
        (acc, cl) =>
          acc + cl.invoices.reduce((s, inv) => s + toNumber(inv.totalAmount), 0),
        0
      );
      const expenseSpend = c.expenses.reduce((acc, e) => acc + toNumber(e.totalAmount), 0);
      const spend = Math.max(toNumber(c.actualSpend), expenseSpend);

      const cac = customersConverted > 0 ? roundMoney(spend / customersConverted).toNumber() : 0;
      const romi =
        spend > 0
          ? roundMoney(toDecimal(revenueGenerated - spend).div(spend).mul(100)).toNumber()
          : 0;

      return {
        ...c,
        budget: toNumber(c.budget),
        actualSpend: spend,
        leadsGenerated,
        customersConverted,
        conversionRate:
          leadsGenerated > 0 ? Number(((customersConverted / leadsGenerated) * 100).toFixed(1)) : 0,
        revenueGenerated: Number(revenueGenerated.toFixed(2)),
        cac,
        romi,
        netReturn: Number((revenueGenerated - spend).toFixed(2)),
      };
    });

    res.json(enriched);
  })
);

router.post(
  '/campaigns',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    const data = campaignSchema.parse(req.body);
    const campaignCode = await generateNextCode('campaign');
    const created = await prisma.campaign.create({
      data: {
        ...data,
        campaignCode,
        startDate: data.startDate ? new Date(data.startDate) : new Date(),
        endDate: data.endDate ? new Date(data.endDate) : null,
      },
    });
    res.status(201).json(created);
  })
);

router.patch(
  '/campaigns/:id',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    const data = campaignSchema.partial().parse(req.body);
    const updated = await prisma.campaign.update({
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
  })
);

router.delete(
  '/campaigns/:id',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    await prisma.campaign.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Campaign deleted' });
  })
);

// Business Opportunity Tracker
const opportunitySchema = z.object({
  title: z.string().min(1),
  industry: z.string().min(1),
  city: z.string().min(1),
  state: z.string().optional().nullable(),
  country: z.string().default('India'),
  estimatedDealValue: z.number().min(0).default(0),
  estimatedAcquisitionCost: z.number().min(0).default(0),
  outreachStatus: z
    .enum(['IDENTIFIED', 'RESEARCHING', 'CONTACTED', 'PITCHED', 'WON', 'DROPPED'])
    .default('IDENTIFIED'),
  notes: z.string().optional().nullable(),
});

router.get(
  '/opportunities',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (_req, res) => {
    const items = await prisma.businessOpportunity.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json(
      items.map((o) => ({
        ...o,
        estimatedDealValue: toNumber(o.estimatedDealValue),
        estimatedAcquisitionCost: toNumber(o.estimatedAcquisitionCost),
      }))
    );
  })
);

router.post(
  '/opportunities',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    const data = opportunitySchema.parse(req.body);
    const created = await prisma.businessOpportunity.create({ data });
    res.status(201).json(created);
  })
);

router.patch(
  '/opportunities/:id',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    const data = opportunitySchema.partial().parse(req.body);
    const updated = await prisma.businessOpportunity.update({
      where: { id: String(req.params.id) },
      data,
    });
    res.json(updated);
  })
);

router.delete(
  '/opportunities/:id',
  authenticate,
  requirePermission('marketing'),
  asyncHandler(async (req, res) => {
    await prisma.businessOpportunity.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Opportunity deleted' });
  })
);

export default router;
