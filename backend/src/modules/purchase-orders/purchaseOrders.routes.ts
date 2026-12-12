import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { upload } from '../../config/upload';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { PO_STATUSES } from '../../types/enums';
import { roundMoney, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';

const router = Router();

const poItemSchema = z.object({
  productId: z.string().optional().nullable(),
  itemName: z.string().min(1),
  description: z.string().optional().nullable(),
  quantity: z.number().positive().default(1),
  unitPrice: z.number().min(0),
  gstRate: z.number().min(0).max(100).default(18),
});

const poSchema = z.object({
  customerPoNumber: z.string().min(1, 'Customer PO Number is required'),
  clientId: z.string(),
  poDate: z.string().optional(),
  poValidityDate: z.string().optional().nullable(),
  poReference: z.string().optional().nullable(),
  quotationId: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  status: z.enum(PO_STATUSES).default('RECEIVED'),
  notes: z.string().optional().nullable(),
  items: z.array(poItemSchema).min(1),
});

router.get(
  '/',
  authenticate,
  requirePermission('purchase_orders'),
  asyncHandler(async (req, res) => {
    const { status, clientId, search } = req.query as Record<string, string | undefined>;
    const pos = await prisma.purchaseOrder.findMany({
      where: {
        isDeleted: false,
        ...(status ? { status } : {}),
        ...(clientId ? { clientId } : {}),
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

    res.json(
      pos.map((po) => ({
        ...po,
        poAmount: toNumber(po.poAmount),
        gstAmount: toNumber(po.gstAmount),
        totalAmount: toNumber(po.totalAmount),
      }))
    );
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('purchase_orders'),
  asyncHandler(async (req, res) => {
    const data = poSchema.parse(req.body);
    const poRecordId = await generateNextCode('po');

    let poAmount = 0;
    let gstAmount = 0;
    const computedItems = data.items.map((it) => {
      const base = roundMoney(it.quantity * it.unitPrice).toNumber();
      const gst = roundMoney((base * it.gstRate) / 100).toNumber();
      poAmount += base;
      gstAmount += gst;
      return {
        ...it,
        totalAmount: roundMoney(base + gst).toNumber(),
      };
    });

    const created = await prisma.purchaseOrder.create({
      data: {
        poRecordId,
        customerPoNumber: data.customerPoNumber,
        clientId: data.clientId,
        poDate: data.poDate ? new Date(data.poDate) : new Date(),
        poValidityDate: data.poValidityDate ? new Date(data.poValidityDate) : null,
        poReference: data.poReference,
        quotationId: data.quotationId || null,
        projectId: data.projectId || null,
        poAmount: roundMoney(poAmount),
        gstAmount: roundMoney(gstAmount),
        totalAmount: roundMoney(poAmount + gstAmount),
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

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'PurchaseOrder',
      entityId: created.id,
      summary: `Created PO ${created.poRecordId} (Customer PO: ${created.customerPoNumber})`,
    });

    res.status(201).json(created);
  })
);

router.patch(
  '/:id/status',
  authenticate,
  requirePermission('purchase_orders'),
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(PO_STATUSES) }).parse(req.body);
    const updated = await prisma.purchaseOrder.update({
      where: { id: String(req.params.id) },
      data: { status },
    });
    res.json(updated);
  })
);

router.post(
  '/:id/document',
  authenticate,
  requirePermission('purchase_orders'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('File is required', 400);
    const updated = await prisma.purchaseOrder.update({
      where: { id: String(req.params.id) },
      data: { documentPath: `/uploads/${req.file.filename}` },
    });
    res.json(updated);
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('purchase_orders'),
  asyncHandler(async (req, res) => {
    const deleted = await prisma.purchaseOrder.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Purchase Order moved to trash', id: deleted.id });
  })
);

export default router;
