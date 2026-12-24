"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureSettings = ensureSettings;
const express_1 = require("express");
const zod_1 = require("zod");
const fs_1 = __importDefault(require("fs"));
const prisma_1 = require("../../config/prisma");
const upload_1 = require("../../config/upload");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const audit_1 = require("../../utils/audit");
const router = (0, express_1.Router)();
async function ensureSettings() {
    let settings = await prisma_1.prisma.businessSettings.findUnique({ where: { id: 'default' } });
    if (!settings) {
        settings = await prisma_1.prisma.businessSettings.create({ data: { id: 'default' } });
    }
    return settings;
}
router.get('/', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (_req, res) => {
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
        aiPermissions: JSON.parse(settings.aiPermissionsJson ||
            '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}'),
    });
}));
const updateSettingsSchema = zod_1.z.object({
    companyName: zod_1.z.string().min(1).optional(),
    tagline: zod_1.z.string().optional(),
    address: zod_1.z.string().optional(),
    city: zod_1.z.string().optional(),
    state: zod_1.z.string().optional(),
    country: zod_1.z.string().optional(),
    latitude: zod_1.z.number().nullable().optional(),
    longitude: zod_1.z.number().nullable().optional(),
    phone: zod_1.z.string().optional(),
    email: zod_1.z.string().optional(),
    website: zod_1.z.string().optional(),
    googleMapsUrl: zod_1.z.string().optional().nullable(),
    gstin: zod_1.z.string().optional(),
    pan: zod_1.z.string().optional(),
    bankName: zod_1.z.string().optional(),
    bankAccountNumber: zod_1.z.string().optional(),
    bankIfsc: zod_1.z.string().optional(),
    bankBranch: zod_1.z.string().optional(),
    upiId: zod_1.z.string().optional(),
    defaultGstRate: zod_1.z.number().min(0).max(100).optional(),
    defaultPaymentTerms: zod_1.z.string().optional(),
    defaultTermsConditions: zod_1.z.string().optional(),
    clientPrefix: zod_1.z.string().optional(),
    quotationPrefix: zod_1.z.string().optional(),
    poPrefix: zod_1.z.string().optional(),
    invoicePrefix: zod_1.z.string().optional(),
    receiptPrefix: zod_1.z.string().optional(),
    projectPrefix: zod_1.z.string().optional(),
    employeePrefix: zod_1.z.string().optional(),
    expensePrefix: zod_1.z.string().optional(),
    commissionPrefix: zod_1.z.string().optional(),
    payrollPrefix: zod_1.z.string().optional(),
    financialYearStartMonth: zod_1.z.number().int().min(1).max(12).optional(),
    defaultCurrency: zod_1.z.string().optional(),
    supportedCurrencies: zod_1.z.array(zod_1.z.string()).optional(),
    customClientCategories: zod_1.z.array(zod_1.z.string()).optional(),
    customProductCategories: zod_1.z.array(zod_1.z.string()).optional(),
    customExpenseCategories: zod_1.z.array(zod_1.z.string()).optional(),
    commissionRules: zod_1.z.record(zod_1.z.unknown()).optional(),
    discountSettings: zod_1.z.record(zod_1.z.unknown()).optional(),
    geminiApiKey: zod_1.z.string().optional().nullable(),
    aiPermissions: zod_1.z
        .object({
        read: zod_1.z.boolean(),
        create: zod_1.z.boolean(),
        edit: zod_1.z.boolean(),
        delete: zod_1.z.boolean(),
        finance: zod_1.z.boolean(),
    })
        .partial()
        .optional(),
});
router.put('/', auth_1.authenticate, (0, auth_1.requirePermission)('settings'), (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const existing = await ensureSettings();
    const parsed = updateSettingsSchema.parse(req.body);
    const { supportedCurrencies, customClientCategories, customProductCategories, customExpenseCategories, commissionRules, discountSettings, aiPermissions, ...rest } = parsed;
    const existingAiPerms = JSON.parse(existing.aiPermissionsJson ||
        '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}');
    const updated = await prisma_1.prisma.businessSettings.update({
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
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
        aiPermissions: JSON.parse(updated.aiPermissionsJson ||
            '{"read":true,"create":true,"edit":true,"delete":false,"finance":true}'),
    });
}));
router.post('/upload/:assetType', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), upload_1.upload.single('file'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }
    if (!req.file.mimetype.startsWith('image/')) {
        try {
            fs_1.default.unlinkSync(req.file.path);
        }
        catch { }
        return res.status(400).json({ error: 'Only image files are allowed for logo/signature' });
    }
    if (req.file.size > 2 * 1024 * 1024) {
        try {
            fs_1.default.unlinkSync(req.file.path);
        }
        catch { }
        return res.status(400).json({ error: 'Image must be smaller than 2 MB' });
    }
    // Store as Base64 Data URI directly in the database so it persists across Render restarts/domains
    const buf = fs_1.default.readFileSync(req.file.path);
    try {
        fs_1.default.unlinkSync(req.file.path);
    }
    catch { }
    const url = `data:${req.file.mimetype};base64,${buf.toString('base64')}`;
    const field = String(req.params.assetType) === 'signature' ? 'signatureUrl' : 'logoUrl';
    await ensureSettings();
    const updated = await prisma_1.prisma.businessSettings.update({
        where: { id: 'default' },
        data: { [field]: url },
    });
    res.json({ url, settings: updated });
}));
router.delete('/upload/:assetType', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const field = String(req.params.assetType) === 'signature' ? 'signatureUrl' : 'logoUrl';
    await ensureSettings();
    const updated = await prisma_1.prisma.businessSettings.update({
        where: { id: 'default' },
        data: { [field]: null },
    });
    res.json({ settings: updated });
}));
exports.default = router;
