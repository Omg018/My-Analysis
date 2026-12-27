import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { upload } from '../../config/upload';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import {
  BUSINESS_CATEGORIES,
  CLIENT_SIZES,
  CLIENT_STATUSES,
  LEAD_SOURCES,
  LOCATION_TYPES,
  MARKET_SCOPES,
} from '../../types/enums';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';
import { resolveDateRange, toNumber } from '../../utils/money';
import { ensureSettings } from '../settings/settings.routes';
import { parseMapCoordsFromText, resolveGoogleMapsUrl } from '../../utils/mapUrl';

const router = Router();

const clientBodySchema = z.object({
  companyName: z.string().min(1, 'Company / shop / customer name is required'),
  ownerName: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  primaryMobile: z.string().min(5, 'Primary mobile is required'),
  alternateMobile: z.string().optional().nullable(),
  whatsappNumber: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  website: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  businessType: z.string().optional().nullable(),
  industry: z.string().optional().nullable(),
  businessDescription: z.string().optional().nullable(),
  fullAddress: z.string().optional().nullable(),
  area: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().default('India'),
  pinCode: z.string().optional().nullable(),
  googleMapsUrl: z.string().optional().nullable(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  distanceKm: z.number().min(0).optional().nullable(),
  travelTimeMinutes: z.number().int().min(0).optional().nullable(),
  locationType: z.enum(LOCATION_TYPES).default('SAME_CITY'),
  marketScope: z.enum(MARKET_SCOPES).default('LOCAL'),
  clientSize: z.enum(CLIENT_SIZES).default('SMALL'),
  businessCategory: z.string().default('OTHER'),
  customCategory: z.string().optional().nullable(),
  isLead: z.boolean().default(true),
  status: z.enum(CLIENT_STATUSES).default('NEW_LEAD'),
  leadSource: z.enum(LEAD_SOURCES).default('DIRECT_VISIT'),
  notes: z.string().optional().nullable(),
  creditLimit: z.number().min(0).default(0),
  creditPeriodDays: z.number().int().min(0).default(30),
  assignedSalespersonId: z.string().optional().nullable(),
  assignedDeveloperId: z.string().optional().nullable(),
  referralPartnerId: z.string().optional().nullable(),
  campaignId: z.string().optional().nullable(),
});

// Resolve shortened or full Google Maps link to exact coordinates
router.post(
  '/resolve-map-url',
  authenticate,
  asyncHandler(async (req, res) => {
    const { url } = z.object({ url: z.string().min(1) }).parse(req.body);
    const result = await resolveGoogleMapsUrl(url);
    res.json(result);
  })
);

// List clients / leads with filtering, sorting & pagination
router.get(
  '/',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const {
      search,
      isLead,
      status,
      category,
      leadSource,
      clientSize,
      city,
      locationType,
      marketScope,
      salespersonId,
      includeDeleted,
      preset,
      from,
      to,
      day,
      month,
      year,
      page = '1',
      limit = '50',
      sortBy = 'updatedAt',
      sortOrder = 'desc',
    } = req.query as Record<string, string | undefined>;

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

    const where: Record<string, unknown> = {
      isDeleted: includeDeleted === 'true' ? undefined : false,
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            },
          }
        : {}),
    };

    // Sales executives only see their assigned leads/clients if not manager/admin
    if (req.user!.role === 'SALES_EXECUTIVE' && req.user!.employeeId) {
      where.assignedSalespersonId = req.user!.employeeId;
    }

    if (isLead === 'true') where.isLead = true;
    if (isLead === 'false') where.isLead = false;
    if (status) where.status = status;
    if (category) where.businessCategory = category;
    if (leadSource) where.leadSource = leadSource;
    if (clientSize) where.clientSize = clientSize;
    if (city) where.city = { contains: city };
    if (locationType) where.locationType = locationType;
    if (marketScope) where.marketScope = marketScope;
    if (salespersonId) where.assignedSalespersonId = salespersonId;

    if (search) {
      where.OR = [
        { clientCode: { contains: search } },
        { companyName: { contains: search } },
        { ownerName: { contains: search } },
        { contactPerson: { contains: search } },
        { primaryMobile: { contains: search } },
        { email: { contains: search } },
        { city: { contains: search } },
        { gstin: { contains: search } },
      ];
    }

    const take = Math.min(Number(limit) || 50, 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const allowedSort = ['updatedAt', 'createdAt', 'companyName', 'city', 'status', 'clientCode'];
    const orderField = allowedSort.includes(sortBy) ? sortBy : 'updatedAt';

    const [items, total] = await Promise.all([
      prisma.client.findMany({
        where,
        skip,
        take,
        orderBy: [{ [orderField]: sortOrder === 'asc' ? 'asc' : 'desc' }, { createdAt: 'desc' }],
        include: {
          assignedSalesperson: { select: { id: true, fullName: true, employeeCode: true } },
          assignedDeveloper: { select: { id: true, fullName: true, employeeCode: true } },
          referralPartner: { select: { id: true, name: true, shopName: true } },
          interactions: {
            orderBy: { interactionDate: 'desc' },
            take: 5,
            select: { id: true, type: true, subject: true, outcome: true, interactionDate: true },
          },
          followUps: {
            where: { status: 'PENDING' },
            orderBy: { dueDate: 'asc' },
            take: 3,
            select: { id: true, title: true, dueDate: true, priority: true },
          },
          _count: {
            select: {
              quotations: true,
              invoices: true,
              softwareAllocations: true,
              followUps: true,
              interactions: true,
            },
          },
        },
      }),
      prisma.client.count({ where }),
    ]);

    // Attach outstanding balance summary per client
    const clientIds = items.map((c) => c.id);
    const invoices = await prisma.invoice.findMany({
      where: {
        clientId: { in: clientIds },
        isDeleted: false,
        status: { notIn: ['CANCELLED', 'DRAFT'] },
        invoiceType: { notIn: ['PROFORMA', 'CREDIT_NOTE'] },
      },
      select: { clientId: true, totalAmount: true, paidAmount: true, balanceAmount: true },
    });

    const balanceMap = new Map<string, { billed: number; paid: number; outstanding: number }>();
    for (const inv of invoices) {
      const cur = balanceMap.get(inv.clientId) || { billed: 0, paid: 0, outstanding: 0 };
      cur.billed += toNumber(inv.totalAmount);
      cur.paid += toNumber(inv.paidAmount);
      cur.outstanding += toNumber(inv.balanceAmount);
      balanceMap.set(inv.clientId, cur);
    }

    const enriched = items.map((c) => {
      const fin = balanceMap.get(c.id) || { billed: 0, paid: 0, outstanding: 0 };
      return {
        ...c,
        creditLimit: toNumber(c.creditLimit),
        totalBilled: Number(fin.billed.toFixed(2)),
        totalPaid: Number(fin.paid.toFixed(2)),
        outstandingBalance: Number(fin.outstanding.toFixed(2)),
        lastFollowedAt: c.interactions?.[0]?.interactionDate || null,
        interactionCount: c._count?.interactions || 0,
      };
    });

    res.json({
      items: enriched,
      total,
      page: Number(page) || 1,
      limit: take,
      categories: BUSINESS_CATEGORIES,
    });
  })
);

// Get full 360-degree client profile
router.get(
  '/:id',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const client = await prisma.client.findUnique({
      where: { id: String(req.params.id) },
      include: {
        assignedSalesperson: { select: { id: true, fullName: true, employeeCode: true, phone: true } },
        assignedDeveloper: { select: { id: true, fullName: true, employeeCode: true, phone: true } },
        referralPartner: true,
        campaign: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { fullName: true } } },
        },
        interactions: {
          orderBy: { interactionDate: 'desc' },
          include: { createdBy: { select: { fullName: true } } },
        },
        followUps: {
          orderBy: { dueDate: 'asc' },
          include: { assignedTo: { select: { id: true, fullName: true } } },
        },
        documents: { orderBy: { createdAt: 'desc' } },
        softwareAllocations: {
          orderBy: { activationDate: 'desc' },
          include: {
            product: true,
            plan: true,
            assignedDeveloper: { select: { id: true, fullName: true } },
          },
        },
        quotations: { where: { isDeleted: false }, orderBy: { issueDate: 'desc' } },
        purchaseOrders: { where: { isDeleted: false }, orderBy: { poDate: 'desc' } },
        invoices: { where: { isDeleted: false }, orderBy: { issueDate: 'desc' } },
        payments: { where: { isDeleted: false }, orderBy: { paymentDate: 'desc' } },
        projects: { where: { isDeleted: false }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!client) throw new AppError('Client not found', 404);
    res.json(client);
  })
);

// Create client / lead (Rule 1 & 2: auto clientCode; lead doesn't become customer until confirmed)
router.post(
  '/',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const data = clientBodySchema.parse(req.body);
    const clientCode = await generateNextCode('client');
    const derived =
      (data.latitude == null || data.longitude == null) && data.googleMapsUrl
        ? parseMapCoordsFromText(data.googleMapsUrl)
        : null;

    // Enforce Rule 2: Only CONVERTED_CUSTOMER sets isLead = false and conversionDate
    const isConverted = data.status === 'CONVERTED_CUSTOMER';

    const created = await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          ...data,
          latitude: data.latitude ?? derived?.lat ?? null,
          longitude: data.longitude ?? derived?.lng ?? null,
          email: data.email || null,
          clientCode,
          isLead: isConverted ? false : data.isLead,
          conversionDate: isConverted ? new Date() : null,
        },
      });

      await tx.clientStatusHistory.create({
        data: {
          clientId: client.id,
          fromStatus: null,
          toStatus: client.status,
          note: 'Initial registration',
          changedById: req.user!.id,
        },
      });

      return client;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Client',
      entityId: created.id,
      summary: `Created ${created.isLead ? 'lead' : 'client'} ${created.clientCode} (${created.companyName})`,
      newValues: created,
    });

    res.status(201).json(created);
  })
);

// Update client
router.put(
  '/:id',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.client.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Client not found', 404);

    const data = clientBodySchema.partial().parse(req.body);
    const derived =
      data.googleMapsUrl && data.latitude === undefined && data.longitude === undefined
        ? parseMapCoordsFromText(data.googleMapsUrl)
        : null;
    const nextStatus = data.status ?? existing.status;
    const becameConverted =
      nextStatus === 'CONVERTED_CUSTOMER' && existing.status !== 'CONVERTED_CUSTOMER';

    const updated = await prisma.$transaction(async (tx) => {
      const client = await tx.client.update({
        where: { id: existing.id },
        data: {
          ...data,
          ...(derived ? { latitude: derived.lat, longitude: derived.lng } : {}),
          email: data.email === '' ? null : data.email,
          isLead: nextStatus === 'CONVERTED_CUSTOMER' ? false : data.isLead ?? existing.isLead,
          conversionDate: becameConverted
            ? new Date()
            : existing.conversionDate,
        },
      });

      if (data.status && data.status !== existing.status) {
        await tx.clientStatusHistory.create({
          data: {
            clientId: client.id,
            fromStatus: existing.status,
            toStatus: data.status,
            note: (req.body.statusNote as string) || 'Status updated',
            changedById: req.user!.id,
          },
        });
      }

      return client;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'Client',
      entityId: updated.id,
      summary: `Updated client ${updated.clientCode} (${updated.companyName})`,
    });

    res.json(updated);
  })
);

// Confirm Lead Conversion endpoint (Rule 2 & 3)
router.post(
  '/:id/convert',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      note: z.string().optional(),
      conversionDate: z.string().optional(),
      leadSource: z.enum(LEAD_SOURCES).optional(),
    });
    const { note, conversionDate, leadSource } = schema.parse(req.body || {});
    const existing = await prisma.client.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Lead/Client not found', 404);

    const updated = await prisma.$transaction(async (tx) => {
      const client = await tx.client.update({
        where: { id: existing.id },
        data: {
          isLead: false,
          status: 'CONVERTED_CUSTOMER',
          conversionDate: conversionDate ? new Date(conversionDate) : new Date(),
          ...(leadSource ? { leadSource } : {}),
        },
      });

      await tx.clientStatusHistory.create({
        data: {
          clientId: client.id,
          fromStatus: existing.status,
          toStatus: 'CONVERTED_CUSTOMER',
          note: note || 'Lead converted to customer',
          changedById: req.user!.id,
        },
      });

      return client;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'Client',
      entityId: updated.id,
      summary: `Converted lead ${updated.clientCode} (${updated.companyName}) to customer`,
    });

    res.json(updated);
  })
);

// Change status with history
router.post(
  '/:id/status',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const { status, note } = z
      .object({
        status: z.enum(CLIENT_STATUSES),
        note: z.string().optional(),
      })
      .parse(req.body);

    const existing = await prisma.client.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Client not found', 404);

    const isConverted = status === 'CONVERTED_CUSTOMER';
    const updated = await prisma.$transaction(async (tx) => {
      const client = await tx.client.update({
        where: { id: existing.id },
        data: {
          status,
          isLead: isConverted ? false : existing.isLead,
          conversionDate:
            isConverted && !existing.conversionDate ? new Date() : existing.conversionDate,
        },
      });
      await tx.clientStatusHistory.create({
        data: {
          clientId: client.id,
          fromStatus: existing.status,
          toStatus: status,
          note: note || null,
          changedById: req.user!.id,
        },
      });
      return client;
    });

    res.json(updated);
  })
);

// Add interaction (call, meeting, note, etc.)
router.post(
  '/:id/interactions',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      type: z.enum(['CALL', 'MEETING', 'EMAIL', 'WHATSAPP', 'NOTE', 'SUPPORT']),
      subject: z.string().min(1),
      summary: z.string().optional(),
      outcome: z.string().optional(),
      interactionDate: z.string().optional(),
      nextFollowUpDate: z.string().optional().nullable(),
      clientStatus: z.enum(CLIENT_STATUSES).optional(),
      completeFollowUpId: z.string().optional().nullable(),
    });
    const data = schema.parse(req.body);
    const clientId = String(req.params.id);

    const existingClient = await prisma.client.findUnique({ where: { id: clientId } });
    if (!existingClient) throw new AppError('Client not found', 404);

    const interaction = await prisma.clientInteraction.create({
      data: {
        clientId,
        type: data.type,
        subject: data.subject,
        summary: data.summary,
        outcome: data.outcome,
        interactionDate: data.interactionDate ? new Date(data.interactionDate) : new Date(),
        nextFollowUpDate: data.nextFollowUpDate ? new Date(data.nextFollowUpDate) : null,
        createdById: req.user!.id,
      },
    });

    if (data.completeFollowUpId) {
      await prisma.followUp.update({
        where: { id: data.completeFollowUpId },
        data: { status: 'COMPLETED', completedAt: new Date() },
      }).catch(() => {});
    }

    if (data.nextFollowUpDate) {
      await prisma.followUp.create({
        data: {
          clientId,
          createdById: req.user!.id,
          type: 'FOLLOW_UP',
          title: `Follow-up: ${data.subject}`,
          description: data.summary,
          dueDate: new Date(data.nextFollowUpDate),
        },
      });
    }

    // Touch client.updatedAt and optionally update lead/client CRM status
    if (data.clientStatus && data.clientStatus !== existingClient.status) {
      const isConverted = data.clientStatus === 'CONVERTED_CUSTOMER';
      await prisma.client.update({
        where: { id: clientId },
        data: {
          status: data.clientStatus,
          isLead: isConverted ? false : existingClient.isLead,
          conversionDate: isConverted && !existingClient.conversionDate ? new Date() : existingClient.conversionDate,
        },
      });
      await prisma.clientStatusHistory.create({
        data: {
          clientId,
          fromStatus: existingClient.status,
          toStatus: data.clientStatus,
          note: `Logged via ${data.type}: ${data.subject}`,
          changedById: req.user!.id,
        },
      });
    } else {
      await prisma.client.update({
        where: { id: clientId },
        data: { updatedAt: new Date() },
      });
    }

    res.status(201).json(interaction);
  })
);

// Follow-ups management
router.get(
  '/follow-ups/list',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const { status, assignedToId } = req.query as Record<string, string | undefined>;
    const followUps = await prisma.followUp.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(assignedToId ? { assignedToId } : {}),
      },
      orderBy: { dueDate: 'asc' },
      include: {
        client: {
          select: {
            id: true,
            clientCode: true,
            companyName: true,
            ownerName: true,
            primaryMobile: true,
            whatsappNumber: true,
            status: true,
            businessCategory: true,
            notes: true,
            interactions: {
              orderBy: { interactionDate: 'desc' },
              take: 6,
              select: { id: true, type: true, subject: true, outcome: true, interactionDate: true },
            },
          },
        },
        assignedTo: { select: { id: true, fullName: true } },
      },
    });
    res.json(followUps);
  })
);

router.post(
  '/:id/follow-ups',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      type: z.enum([
        'FOLLOW_UP',
        'MEETING',
        'DEMO',
        'QUOTATION',
        'PAYMENT',
        'LICENSE_EXPIRY',
        'MAINTENANCE',
        'BIRTHDAY',
      ]).default('FOLLOW_UP'),
      title: z.string().min(1),
      description: z.string().optional(),
      dueDate: z.string(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
      assignedToId: z.string().optional().nullable(),
    });
    const data = schema.parse(req.body);
    const created = await prisma.followUp.create({
      data: {
        clientId: String(req.params.id),
        createdById: req.user!.id,
        assignedToId: data.assignedToId || null,
        type: data.type,
        title: data.title,
        description: data.description,
        dueDate: new Date(data.dueDate),
        priority: data.priority,
      },
    });
    res.status(201).json(created);
  })
);

router.patch(
  '/follow-ups/:followUpId',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        title: z.string().min(1).optional(),
        description: z.string().optional().nullable(),
        type: z
          .enum([
            'FOLLOW_UP',
            'MEETING',
            'DEMO',
            'QUOTATION',
            'PAYMENT',
            'LICENSE_EXPIRY',
            'MAINTENANCE',
            'BIRTHDAY',
          ])
          .optional(),
        status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED']).optional(),
        dueDate: z.string().optional(),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
        assignedToId: z.string().optional().nullable(),
      })
      .parse(req.body);

    const updated = await prisma.followUp.update({
      where: { id: String(req.params.followUpId) },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.status ? { status: data.status, completedAt: data.status === 'COMPLETED' ? new Date() : null } : {}),
        ...(data.dueDate ? { dueDate: new Date(data.dueDate) } : {}),
        ...(data.priority ? { priority: data.priority } : {}),
        ...(data.assignedToId !== undefined ? { assignedToId: data.assignedToId } : {}),
      },
    });
    res.json(updated);
  })
);

router.delete(
  '/follow-ups/:followUpId',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    await prisma.followUp.delete({ where: { id: String(req.params.followUpId) } });
    res.json({ message: 'Follow-up deleted' });
  })
);

// Upload client document
router.post(
  '/:id/documents',
  authenticate,
  requirePermission('clients'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('File is required', 400);
    const doc = await prisma.clientDocument.create({
      data: {
        clientId: String(req.params.id),
        title: (req.body.title as string) || req.file.originalname,
        fileName: req.file.originalname,
        filePath: `/uploads/${req.file.filename}`,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        uploadedById: req.user!.id,
      },
    });
    res.status(201).json(doc);
  })
);

// Soft delete & restore
router.delete(
  '/:id',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const deleted = await prisma.client.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'Client',
      entityId: deleted.id,
      summary: `Soft deleted client ${deleted.clientCode} (${deleted.companyName})`,
    });
    res.json({ message: 'Client moved to trash', id: deleted.id });
  })
);

router.post(
  '/:id/restore',
  authenticate,
  requirePermission('clients'),
  asyncHandler(async (req, res) => {
    const restored = await prisma.client.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: false, deletedAt: null },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'RESTORE',
      entityType: 'Client',
      entityId: restored.id,
      summary: `Restored client ${restored.clientCode}`,
    });
    res.json(restored);
  })
);

export default router;
