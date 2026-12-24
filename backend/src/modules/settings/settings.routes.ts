import { Router } from 'express';
import { z } from 'zod';
import fs from 'fs';
import { prisma } from '../../config/prisma';
import { upload } from '../../config/upload';
import { authenticate, requirePermission, requireRoles } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';
import { recordAudit } from '../../utils/audit';

const router = Router();

export async function ensureSettings() {
  let settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
  if (!settings) {
    settings = await prisma.businessSettings.create({ data: { id: 'default' } });
  }
  return settings;
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const settings = await ensureSettings();
    res.json({
      ...settings,
      defaultGstRate: Number(settings.defaultGstRate),
      supportedCurrencies: JSON.parse(settings.supportedCurrencies || '["INR"]'),
      customClientCategories: JSON.parse(settings.customClientCategories || '[]'),
      customProductCategories: JSON.parse(settings.customProductCategories || '[]'),
      customExpenseCategories: JSON.parse(settings.customExpenseCategories || '[]'),
      commissionRules: JSON.parse(settings.commissionRulesJson || '{}'),
      discountSettings: JSON.parse(settings.discountSettingsJson || '{}'),
      aiPermissions: JSON.parse(
        settings.aiPermissionsJson ||
          '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}'
      ),
    });
  })
);

const updateSettingsSchema = z.object({
  companyName: z.string().min(1).optional(),
  tagline: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  website: z.string().optional(),
  googleMapsUrl: z.string().optional().nullable(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc: z.string().optional(),
  bankBranch: z.string().optional(),
  upiId: z.string().optional(),
  defaultGstRate: z.number().min(0).max(100).optional(),
  defaultPaymentTerms: z.string().optional(),
  defaultTermsConditions: z.string().optional(),
  clientPrefix: z.string().optional(),
  quotationPrefix: z.string().optional(),
  poPrefix: z.string().optional(),
  invoicePrefix: z.string().optional(),
  receiptPrefix: z.string().optional(),
  projectPrefix: z.string().optional(),
  employeePrefix: z.string().optional(),
  expensePrefix: z.string().optional(),
  commissionPrefix: z.string().optional(),
  payrollPrefix: z.string().optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).optional(),
  defaultCurrency: z.string().optional(),
  supportedCurrencies: z.array(z.string()).optional(),
  customClientCategories: z.array(z.string()).optional(),
  customProductCategories: z.array(z.string()).optional(),
  customExpenseCategories: z.array(z.string()).optional(),
  commissionRules: z.record(z.unknown()).optional(),
  discountSettings: z.record(z.unknown()).optional(),
  geminiApiKey: z.string().optional().nullable(),
  aiPermissions: z
    .object({
      read: z.boolean(),
      create: z.boolean(),
      edit: z.boolean(),
      delete: z.boolean(),
      finance: z.boolean(),
    })
    .partial()
    .optional(),
});

router.put(
  '/',
  authenticate,
  requirePermission('settings'),
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const existing = await ensureSettings();
    const parsed = updateSettingsSchema.parse(req.body);
    const {
      supportedCurrencies,
      customClientCategories,
      customProductCategories,
      customExpenseCategories,
      commissionRules,
      discountSettings,
      aiPermissions,
      ...rest
    } = parsed;

    const existingAiPerms = JSON.parse(
      existing.aiPermissionsJson ||
        '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}'
    );

    const updated = await prisma.businessSettings.update({
      where: { id: 'default' },
      data: {
        ...rest,
        ...(supportedCurrencies && { supportedCurrencies: JSON.stringify(supportedCurrencies) }),
        ...(customClientCategories && {
          customClientCategories: JSON.stringify(customClientCategories),
        }),
        ...(customProductCategories && {
          customProductCategories: JSON.stringify(customProductCategories),
        }),
        ...(customExpenseCategories && {
          customExpenseCategories: JSON.stringify(customExpenseCategories),
        }),
        ...(commissionRules && { commissionRulesJson: JSON.stringify(commissionRules) }),
        ...(discountSettings && { discountSettingsJson: JSON.stringify(discountSettings) }),
        ...(aiPermissions && {
          aiPermissionsJson: JSON.stringify({ ...existingAiPerms, ...aiPermissions }),
        }),
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'BusinessSettings',
      entityId: 'default',
      summary: 'Updated business settings & configuration',
    });

    res.json({
      ...updated,
      defaultGstRate: Number(updated.defaultGstRate),
      supportedCurrencies: JSON.parse(updated.supportedCurrencies || '["INR"]'),
      customClientCategories: JSON.parse(updated.customClientCategories || '[]'),
      customProductCategories: JSON.parse(updated.customProductCategories || '[]'),
      customExpenseCategories: JSON.parse(updated.customExpenseCategories || '[]'),
      commissionRules: JSON.parse(updated.commissionRulesJson || '{}'),
      discountSettings: JSON.parse(updated.discountSettingsJson || '{}'),
      aiPermissions: JSON.parse(
        updated.aiPermissionsJson ||
          '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}'
      ),
    });
  })
);

router.post(
  '/upload/:assetType',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    if (!req.file.mimetype.startsWith('image/')) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({ error: 'Only image files are allowed for logo/signature' });
    }
    if (req.file.size > 2 * 1024 * 1024) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({ error: 'Image must be smaller than 2 MB' });
    }

    // Store as Base64 Data URI directly in the database so it persists across Render restarts/domains
    const buf = fs.readFileSync(req.file.path);
    try { fs.unlinkSync(req.file.path); } catch {}
    const url = `data:${req.file.mimetype};base64,${buf.toString('base64')}`;

    const field = String(req.params.assetType) === 'signature' ? 'signatureUrl' : 'logoUrl';
    await ensureSettings();
    const updated = await prisma.businessSettings.update({
      where: { id: 'default' },
      data: { [field]: url },
    });
    res.json({ url, settings: updated });
  })
);

router.delete(
  '/upload/:assetType',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const field = String(req.params.assetType) === 'signature' ? 'signatureUrl' : 'logoUrl';
    await ensureSettings();
    const updated = await prisma.businessSettings.update({
      where: { id: 'default' },
      data: { [field]: null },
    });
    res.json({ settings: updated });
  })
);

export default router;
