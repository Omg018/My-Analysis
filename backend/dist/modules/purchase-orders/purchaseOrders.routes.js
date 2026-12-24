"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const upload_1 = require("../../config/upload");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const settings_routes_1 = require("../settings/settings.routes");
const router = (0, express_1.Router)();
const poItemSchema = zod_1.z.object({
    productId: zod_1.z.string().optional().nullable(),
    itemName: zod_1.z.string().min(1),
    description: zod_1.z.string().optional().nullable(),
    quantity: zod_1.z.number().positive().default(1),
    unitPrice: zod_1.z.number().min(0),
    gstRate: zod_1.z.number().min(0).max(100).default(18),
});
const poSchema = zod_1.z.object({
    customerPoNumber: zod_1.z.string().min(1, 'Customer PO Number is required'),
    clientId: zod_1.z.string(),
    poDate: zod_1.z.string().optional(),
    poValidityDate: zod_1.z.string().optional().nullable(),
    poReference: zod_1.z.string().optional().nullable(),
    quotationId: zod_1.z.string().optional().nullable(),
    projectId: zod_1.z.string().optional().nullable(),
    status: zod_1.z.enum(enums_1.PO_STATUSES).default('RECEIVED'),
    notes: zod_1.z.string().optional().nullable(),
    items: zod_1.z.array(poItemSchema).min(1),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status, clientId, search, preset, from, to, day, month, year } = req.query;
    const settings = await (0, settings_routes_1.ensureSettings)();
    const { startDate, endDate } = (0, money_1.resolveDateRange)(preset, from, to, settings.financialYearStartMonth, day, month, year);
    const pos = await prisma_1.prisma.purchaseOrder.findMany({
        where: {
            isDeleted: false,
            ...(status ? { status } : {}),
            ...(clientId ? { clientId } : {}),
            ...(startDate || endDate
                ? { poDate: { ...(startDate ? { gte: startDate } : {}), ...(endDate ? { lte: endDate } : {}) } }
                : {}),
            ...(search
                ? {
                    OR: [
                        { poRecordId: { contains: search } },
                        { customerPoNumber: { contains: search } },
                        { client: { companyName: { contains: search } } },
                    ],
                }
                : {}),
        },
        include: {
            client: { select: { id: true, clientCode: true, companyName: true, gstin: true } },
            quotation: { select: { id: true, quotationNumber: true } },
            project: { select: { id: true, projectCode: true, name: true } },
            items: true,
        },
        orderBy: { poDate: 'desc' },
    });
    res.json(pos.map((po) => ({
        ...po,
        poAmount: (0, money_1.toNumber)(po.poAmount),
        gstAmount: (0, money_1.toNumber)(po.gstAmount),
        totalAmount: (0, money_1.toNumber)(po.totalAmount),
    })));
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = poSchema.parse(req.body);
    const poRecordId = await (0, numbering_1.generateNextCode)('po');
    let poAmount = 0;
    let gstAmount = 0;
    const computedItems = data.items.map((it) => {
        const base = (0, money_1.roundMoney)(it.quantity * it.unitPrice).toNumber();
        const gst = (0, money_1.roundMoney)((base * it.gstRate) / 100).toNumber();
        poAmount += base;
        gstAmount += gst;
        return {
            ...it,
            totalAmount: (0, money_1.roundMoney)(base + gst).toNumber(),
        };
    });
    const created = await prisma_1.prisma.purchaseOrder.create({
        data: {
            poRecordId,
            customerPoNumber: data.customerPoNumber,
            clientId: data.clientId,
            poDate: data.poDate ? new Date(data.poDate) : new Date(),
            poValidityDate: data.poValidityDate ? new Date(data.poValidityDate) : null,
            poReference: data.poReference,
            quotationId: data.quotationId || null,
            projectId: data.projectId || null,
            poAmount: (0, money_1.roundMoney)(poAmount),
            gstAmount: (0, money_1.roundMoney)(gstAmount),
            totalAmount: (0, money_1.roundMoney)(poAmount + gstAmount),
            status: data.status,
            notes: data.notes,
            items: {
                create: computedItems.map((it) => ({
                    productId: it.productId || null,
                    itemName: it.itemName,
                    description: it.description || null,
                    quantity: it.quantity,
                    unitPrice: it.unitPrice,
                    gstRate: it.gstRate,
                    totalAmount: it.totalAmount,
                })),
            },
        },
        include: { client: true, items: true },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'PurchaseOrder',
        entityId: created.id,
        summary: `Created PO ${created.poRecordId} (Customer PO: ${created.customerPoNumber})`,
    });
    res.status(201).json(created);
}));
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const data = poSchema.partial().parse(req.body);
    let itemUpdates = {};
    if (data.items && data.items.length > 0) {
        let poAmount = 0;
        let gstAmount = 0;
        const computedItems = data.items.map((it) => {
            const base = (0, money_1.roundMoney)(it.quantity * it.unitPrice).toNumber();
            const gst = (0, money_1.roundMoney)((base * it.gstRate) / 100).toNumber();
            poAmount += base;
            gstAmount += gst;
            return { ...it, totalAmount: (0, money_1.roundMoney)(base + gst).toNumber() };
        });
        await prisma_1.prisma.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await prisma_1.prisma.purchaseOrderItem.createMany({
            data: computedItems.map((it) => ({
                purchaseOrderId: id,
                productId: it.productId || null,
                itemName: it.itemName,
                description: it.description || null,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                gstRate: it.gstRate,
                totalAmount: it.totalAmount,
            })),
        });
        itemUpdates = {
            poAmount: (0, money_1.roundMoney)(poAmount),
            gstAmount: (0, money_1.roundMoney)(gstAmount),
            totalAmount: (0, money_1.roundMoney)(poAmount + gstAmount),
        };
    }
    const updated = await prisma_1.prisma.purchaseOrder.update({
        where: { id },
        data: {
            ...(data.customerPoNumber ? { customerPoNumber: data.customerPoNumber } : {}),
            ...(data.poDate ? { poDate: new Date(data.poDate) } : {}),
            ...(data.poValidityDate !== undefined ? { poValidityDate: data.poValidityDate ? new Date(data.poValidityDate) : null } : {}),
            ...(data.poReference !== undefined ? { poReference: data.poReference } : {}),
            ...(data.status ? { status: data.status } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            ...itemUpdates,
        },
        include: { client: true, items: true },
    });
    res.json(updated);
}));
router.patch('/:id/status', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status } = zod_1.z.object({ status: zod_1.z.enum(enums_1.PO_STATUSES) }).parse(req.body);
    const updated = await prisma_1.prisma.purchaseOrder.update({
        where: { id: String(req.params.id) },
        data: { status },
    });
    res.json(updated);
}));
router.post('/:id/document', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), upload_1.upload.single('file'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!req.file)
        throw new errorHandler_1.AppError('File is required', 400);
    const updated = await prisma_1.prisma.purchaseOrder.update({
        where: { id: String(req.params.id) },
        data: { documentPath: `/uploads/${req.file.filename}` },
    });
    res.json(updated);
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('purchase_orders'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const deleted = await prisma_1.prisma.purchaseOrder.update({
        where: { id: String(req.params.id) },
        data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Purchase Order moved to trash', id: deleted.id });
}));
exports.default = router;
