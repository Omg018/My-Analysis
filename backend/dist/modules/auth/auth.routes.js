"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const env_1 = require("../../config/env");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const audit_1 = require("../../utils/audit");
const router = (0, express_1.Router)();
// Slows down password guessing on the two endpoints that check a password.
const authLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(4),
});
router.post('/login', authLimiter, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma_1.prisma.user.findUnique({
        where: { email: email.toLowerCase().trim() },
        include: { employee: { select: { id: true, employeeCode: true, fullName: true } } },
    });
    if (!user || !user.isActive) {
        throw new errorHandler_1.AppError('Invalid email or password', 401);
    }
    const valid = await bcryptjs_1.default.compare(password, user.passwordHash);
    if (!valid) {
        throw new errorHandler_1.AppError('Invalid email or password', 401);
    }
    await prisma_1.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
    });
    const token = jsonwebtoken_1.default.sign({ userId: user.id, role: user.role }, env_1.env.jwtSecret, {
        expiresIn: env_1.env.jwtExpiresIn,
    });
    await (0, audit_1.recordAudit)({
        userId: user.id,
        action: 'LOGIN',
        entityType: 'User',
        entityId: user.id,
        summary: `User ${user.email} logged in`,
    });
    res.json({
        token,
        user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            employeeId: user.employeeId,
            employee: user.employee,
            mustChangePassword: user.mustChangePassword,
            permissions: enums_1.ROLE_PERMISSIONS[user.role] || [],
        },
    });
}));
router.get('/me', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const user = await prisma_1.prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            employeeId: true,
            lastLoginAt: true,
            mustChangePassword: true,
            employee: { select: { id: true, employeeCode: true, roleTitle: true } },
        },
    });
    if (!user)
        throw new errorHandler_1.AppError('User not found', 404);
    res.json({
        ...user,
        permissions: enums_1.ROLE_PERMISSIONS[user.role] || [],
    });
}));
const createUserSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
    fullName: zod_1.z.string().min(2),
    role: zod_1.z.enum(enums_1.USER_ROLES),
    employeeId: zod_1.z.string().optional().nullable(),
});
router.get('/users', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const users = await prisma_1.prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            employeeId: true,
            lastLoginAt: true,
            createdAt: true,
            employee: { select: { employeeCode: true, fullName: true, roleTitle: true } },
        },
    });
    res.json(users);
}));
router.post('/users', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = createUserSchema.parse(req.body);
    const passwordHash = await bcryptjs_1.default.hash(data.password, 10);
    const user = await prisma_1.prisma.user.create({
        data: {
            email: data.email.toLowerCase().trim(),
            passwordHash,
            fullName: data.fullName,
            role: data.role,
            employeeId: data.employeeId || null,
            mustChangePassword: true,
        },
        select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            employeeId: true,
            createdAt: true,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'User',
        entityId: user.id,
        summary: `Created user ${user.email} (${user.role})`,
    });
    res.status(201).json(user);
}));
router.patch('/users/:id', auth_1.authenticate, (0, auth_1.requireRoles)('SUPER_ADMIN', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const schema = zod_1.z.object({
        fullName: zod_1.z.string().min(2).optional(),
        role: zod_1.z.enum(enums_1.USER_ROLES).optional(),
        isActive: zod_1.z.boolean().optional(),
        employeeId: zod_1.z.string().nullable().optional(),
        password: zod_1.z.string().min(6).optional(),
    });
    const data = schema.parse(req.body);
    const updateData = { ...data };
    if (data.password) {
        updateData.passwordHash = await bcryptjs_1.default.hash(data.password, 10);
        updateData.mustChangePassword = true;
        delete updateData.password;
    }
    const updated = await prisma_1.prisma.user.update({
        where: { id: String(req.params.id) },
        data: updateData,
        select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            employeeId: true,
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: updated.id,
        summary: `Updated user ${updated.email}`,
    });
    res.json(updated);
}));
router.post('/change-password', authLimiter, auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { currentPassword, newPassword } = zod_1.z
        .object({
        currentPassword: zod_1.z.string().min(4),
        newPassword: zod_1.z.string().min(6),
    })
        .parse(req.body);
    const user = await prisma_1.prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user)
        throw new errorHandler_1.AppError('User not found', 404);
    const valid = await bcryptjs_1.default.compare(currentPassword, user.passwordHash);
    if (!valid)
        throw new errorHandler_1.AppError('Current password is incorrect', 400);
    if (currentPassword === newPassword) {
        throw new errorHandler_1.AppError('New password must be different from the current password', 400);
    }
    const passwordHash = await bcryptjs_1.default.hash(newPassword, 10);
    await prisma_1.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
    });
    await (0, audit_1.recordAudit)({
        userId: user.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: user.id,
        summary: `User ${user.email} changed their password`,
    });
    res.json({ message: 'Password updated successfully' });
}));
exports.default = router;
