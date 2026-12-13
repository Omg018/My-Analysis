"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const money_1 = require("../../utils/money");
const router = (0, express_1.Router)();
const productSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    category: zod_1.z.enum(enums_1.PRODUCT_CATEGORIES),
    subCategory: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    basePrice: zod_1.z.number().min(0).default(0),
    gstRate: zod_1.z.number().min(0).max(100).default(18),
    defaultVersion: zod_1.z.string().optional().nullable(),
    isActive: zod_1.z.boolean().default(true),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { category, search, activeOnly } = req.query;
    const products = await prisma_1.prisma.product.findMany({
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
    res.json(products.map((p) => ({
        ...p,
        basePrice: (0, money_1.toNumber)(p.basePrice),
        gstRate: (0, money_1.toNumber)(p.gstRate),
        plans: p.plans.map((pl) => ({
            ...pl,
            sellingPrice: (0, money_1.toNumber)(pl.sellingPrice),
            gstRate: (0, money_1.toNumber)(pl.gstRate),
            renewalPrice: (0, money_1.toNumber)(pl.renewalPrice),
            features: JSON.parse(pl.featuresJson || '[]'),
        })),
    })));
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = productSchema.parse(req.body);
    const code = await (0, numbering_1.generateNextCode)('product');
    const created = await prisma_1.prisma.product.create({
        data: {
            ...data,
            code,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Product',
        entityId: created.id,
        summary: `Created product ${created.code} (${created.name})`,
    });
    res.status(201).json(created);
}));
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = productSchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.product.update({
        where: { id: String(req.params.id) },
        data,
    });
    res.json(updated);
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const updated = await prisma_1.prisma.product.update({
        where: { id: String(req.params.id) },
        data: { isDeleted: true, isActive: false },
    });
    res.json(updated);
}));
// Pricing Plans
const planSchema = zod_1.z.object({
    name: zod_1.z.enum(enums_1.PLAN_NAMES),
    displayName: zod_1.z.string().optional().nullable(),
    features: zod_1.z.array(zod_1.z.string()).default([]),
    sellingPrice: zod_1.z.number().min(0),
    gstRate: zod_1.z.number().min(0).max(100).default(18),
    durationDays: zod_1.z.number().int().min(1).default(365),
    billingCycle: zod_1.z.enum(['LIFETIME', 'MONTHLY', 'YEARLY', 'ONE_TIME']).default('YEARLY'),
    renewalPrice: zod_1.z.number().min(0).default(0),
    supportPeriodDays: zod_1.z.number().int().min(0).default(365),
    upgradeNotes: zod_1.z.string().optional().nullable(),
});
router.post('/:productId/plans', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = planSchema.parse(req.body);
    const { features, ...rest } = data;
    const plan = await prisma_1.prisma.pricingPlan.create({
        data: {
            ...rest,
            productId: String(req.params.productId),
            featuresJson: JSON.stringify(features),
        },
    });
    res.status(201).json({ ...plan, features });
}));
router.put('/plans/:planId', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = planSchema.partial().parse(req.body);
    const { features, ...rest } = data;
    const plan = await prisma_1.prisma.pricingPlan.update({
        where: { id: String(req.params.planId) },
        data: {
            ...rest,
            ...(features ? { featuresJson: JSON.stringify(features) } : {}),
        },
    });
    res.json(plan);
}));
router.delete('/plans/:planId', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.pricingPlan.update({
        where: { id: String(req.params.planId) },
        data: { isActive: false },
    });
    res.json({ message: 'Plan deactivated' });
}));
// Client Software Allocations (Rule 4: one client can have multiple software purchases)
const allocationSchema = zod_1.z.object({
    clientId: zod_1.z.string(),
    productId: zod_1.z.string(),
    planId: zod_1.z.string().optional().nullable(),
    version: zod_1.z.string().optional().nullable(),
    planGiven: zod_1.z.enum(enums_1.PLAN_NAMES).default('STANDARD'),
    purchaseType: zod_1.z.enum(['DEMO', 'TRIAL', 'PAID']).default('PAID'),
    licenseType: zod_1.z.enum(['LIFETIME', 'MONTHLY', 'YEARLY']).default('YEARLY'),
    activationDate: zod_1.z.string().optional(),
    expiryDate: zod_1.z.string().optional().nullable(),
    deviceCount: zod_1.z.number().int().min(1).default(1),
    userCount: zod_1.z.number().int().min(1).default(1),
    installationStatus: zod_1.z
        .enum(['PENDING', 'IN_PROGRESS', 'INSTALLED', 'ACTIVE', 'SUSPENDED', 'UNINSTALLED'])
        .default('INSTALLED'),
    hostingDetails: zod_1.z.string().optional().nullable(),
    maintenanceStatus: zod_1.z.enum(['ACTIVE', 'EXPIRED', 'NONE']).default('ACTIVE'),
    assignedDeveloperId: zod_1.z.string().optional().nullable(),
    projectStatus: zod_1.z.string().default('ACTIVE'),
    sellingPrice: zod_1.z.number().min(0).default(0),
    notes: zod_1.z.string().optional().nullable(),
});
router.get('/allocations/list', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { clientId, productId } = req.query;
    const allocations = await prisma_1.prisma.clientSoftware.findMany({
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
}));
router.post('/allocations', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = allocationSchema.parse(req.body);
    const client = await prisma_1.prisma.client.findUnique({ where: { id: data.clientId } });
    if (!client)
        throw new errorHandler_1.AppError('Client not found', 404);
    const created = await prisma_1.prisma.clientSoftware.create({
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'ClientSoftware',
        entityId: created.id,
        summary: `Allocated ${created.product.name} (${created.planGiven}) to ${client.companyName}`,
    });
    res.status(201).json(created);
}));
router.put('/allocations/:allocationId', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = allocationSchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.clientSoftware.update({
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
}));
router.delete('/allocations/:allocationId', auth_1.authenticate, (0, auth_1.requirePermission)('products'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const allocation = await prisma_1.prisma.clientSoftware.findUnique({
        where: { id: String(req.params.allocationId) },
        include: { client: true, product: true },
    });
    if (!allocation)
        throw new errorHandler_1.AppError('Allocation not found', 404);
    await prisma_1.prisma.clientSoftware.delete({ where: { id: allocation.id } });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'DELETE',
        entityType: 'ClientSoftware',
        entityId: allocation.id,
        summary: `Removed ${allocation.product.name} allocation for ${allocation.client.companyName}`,
    });
    res.json({ message: 'Allocation removed' });
}));
exports.default = router;
