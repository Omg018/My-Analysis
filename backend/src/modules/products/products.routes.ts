import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { PLAN_NAMES, PRODUCT_CATEGORIES } from '../../types/enums';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { toNumber } from '../../utils/money';

const router = Router();

const productSchema = z.object({
  name: z.string().min(1),
  category: z.enum(PRODUCT_CATEGORIES),
  subCategory: z.string().min(1),
  description: z.string().optional().nullable(),
  basePrice: z.number().min(0).default(0),
  gstRate: z.number().min(0).max(100).default(18),
  defaultVersion: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

router.get(
  '/',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const { category, search, activeOnly } = req.query as Record<string, string | undefined>;
    const products = await prisma.product.findMany({
      where: {
        isDeleted: false,
        ...(category ? { category } : {}),
        ...(activeOnly === 'true' ? { isActive: true } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { code: { contains: search } },
                { subCategory: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        plans: { where: { isActive: true }, orderBy: { sellingPrice: 'asc' } },
        _count: { select: { clientAllocations: true, invoiceItems: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(
      products.map((p) => ({
        ...p,
        basePrice: toNumber(p.basePrice),
        gstRate: toNumber(p.gstRate),
        plans: p.plans.map((pl) => ({
          ...pl,
          sellingPrice: toNumber(pl.sellingPrice),
          gstRate: toNumber(pl.gstRate),
          renewalPrice: toNumber(pl.renewalPrice),
          features: JSON.parse(pl.featuresJson || '[]'),
        })),
      }))
    );
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = productSchema.parse(req.body);
    const code = await generateNextCode('product');
    const created = await prisma.product.create({
      data: {
        ...data,
        code,
      },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Product',
      entityId: created.id,
      summary: `Created product ${created.code} (${created.name})`,
    });
    res.status(201).json(created);
  })
);

router.put(
  '/:id',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = productSchema.partial().parse(req.body);
    const updated = await prisma.product.update({
      where: { id: String(req.params.id) },
      data,
    });
    res.json(updated);
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const updated = await prisma.product.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, isActive: false },
    });
    res.json(updated);
  })
);

// Pricing Plans
const planSchema = z.object({
  name: z.enum(PLAN_NAMES),
  displayName: z.string().optional().nullable(),
  features: z.array(z.string()).default([]),
  sellingPrice: z.number().min(0),
  gstRate: z.number().min(0).max(100).default(18),
  durationDays: z.number().int().min(1).default(365),
  billingCycle: z.enum(['LIFETIME', 'MONTHLY', 'YEARLY', 'ONE_TIME']).default('YEARLY'),
  renewalPrice: z.number().min(0).default(0),
  supportPeriodDays: z.number().int().min(0).default(365),
  upgradeNotes: z.string().optional().nullable(),
});

router.post(
  '/:productId/plans',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = planSchema.parse(req.body);
    const { features, ...rest } = data;
    const plan = await prisma.pricingPlan.create({
      data: {
        ...rest,
        productId: String(req.params.productId),
        featuresJson: JSON.stringify(features),
      },
    });
    res.status(201).json({ ...plan, features });
  })
);

router.put(
  '/plans/:planId',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = planSchema.partial().parse(req.body);
    const { features, ...rest } = data;
    const plan = await prisma.pricingPlan.update({
      where: { id: String(req.params.planId) },
      data: {
        ...rest,
        ...(features ? { featuresJson: JSON.stringify(features) } : {}),
      },
    });
    res.json(plan);
  })
);

router.delete(
  '/plans/:planId',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    await prisma.pricingPlan.update({
      where: { id: String(req.params.planId) },
      data: { isActive: false },
    });
    res.json({ message: 'Plan deactivated' });
  })
);

// Client Software Allocations (Rule 4: one client can have multiple software purchases)
const allocationSchema = z.object({
  clientId: z.string(),
  productId: z.string(),
  planId: z.string().optional().nullable(),
  version: z.string().optional().nullable(),
  planGiven: z.enum(PLAN_NAMES).default('STANDARD'),
  purchaseType: z.enum(['DEMO', 'TRIAL', 'PAID']).default('PAID'),
  licenseType: z.enum(['LIFETIME', 'MONTHLY', 'YEARLY']).default('YEARLY'),
  activationDate: z.string().optional(),
  expiryDate: z.string().optional().nullable(),
  deviceCount: z.number().int().min(1).default(1),
  userCount: z.number().int().min(1).default(1),
  installationStatus: z
    .enum(['PENDING', 'IN_PROGRESS', 'INSTALLED', 'ACTIVE', 'SUSPENDED', 'UNINSTALLED'])
    .default('INSTALLED'),
  hostingDetails: z.string().optional().nullable(),
  maintenanceStatus: z.enum(['ACTIVE', 'EXPIRED', 'NONE']).default('ACTIVE'),
  assignedDeveloperId: z.string().optional().nullable(),
  projectStatus: z.string().default('ACTIVE'),
  sellingPrice: z.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

router.get(
  '/allocations/list',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const { clientId, productId } = req.query as Record<string, string | undefined>;
    const allocations = await prisma.clientSoftware.findMany({
      where: {
        ...(clientId ? { clientId } : {}),
        ...(productId ? { productId } : {}),
      },
      include: {
        client: { select: { id: true, clientCode: true, companyName: true } },
        product: { select: { id: true, code: true, name: true, category: true } },
        plan: { select: { id: true, name: true, displayName: true } },
        assignedDeveloper: { select: { id: true, fullName: true } },
      },
      orderBy: { activationDate: 'desc' },
    });
    res.json(allocations);
  })
);

router.post(
  '/allocations',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = allocationSchema.parse(req.body);
    const client = await prisma.client.findUnique({ where: { id: data.clientId } });
    if (!client) throw new AppError('Client not found', 404);

    const created = await prisma.clientSoftware.create({
      data: {
        ...data,
        activationDate: data.activationDate ? new Date(data.activationDate) : new Date(),
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
      },
      include: {
        product: true,
        plan: true,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'ClientSoftware',
      entityId: created.id,
      summary: `Allocated ${created.product.name} (${created.planGiven}) to ${client.companyName}`,
    });

    res.status(201).json(created);
  })
);

router.put(
  '/allocations/:allocationId',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const data = allocationSchema.partial().parse(req.body);
    const updated = await prisma.clientSoftware.update({
      where: { id: String(req.params.allocationId) },
      data: {
        ...data,
        ...(data.activationDate ? { activationDate: new Date(data.activationDate) } : {}),
        ...(data.expiryDate !== undefined
          ? { expiryDate: data.expiryDate ? new Date(data.expiryDate) : null }
          : {}),
      },
    });
    res.json(updated);
  })
);

router.delete(
  '/allocations/:allocationId',
  authenticate,
  requirePermission('products'),
  asyncHandler(async (req, res) => {
    const allocation = await prisma.clientSoftware.findUnique({
      where: { id: String(req.params.allocationId) },
      include: { client: true, product: true },
    });
    if (!allocation) throw new AppError('Allocation not found', 404);

    await prisma.clientSoftware.delete({ where: { id: allocation.id } });

    await recordAudit({
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'ClientSoftware',
      entityId: allocation.id,
      summary: `Removed ${allocation.product.name} allocation for ${allocation.client.companyName}`,
    });

    res.json({ message: 'Allocation removed' });
  })
);

export default router;
