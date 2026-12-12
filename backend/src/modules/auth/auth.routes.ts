import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requireRoles } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { ROLE_PERMISSIONS, USER_ROLES, UserRole } from '../../types/enums';
import { recordAudit } from '../../utils/audit';

const router = Router();

// Slows down password guessing on the two endpoints that check a password.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { employee: { select: { id: true, employeeCode: true, fullName: true } } },
    });

    if (!user || !user.isActive) {
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = jwt.sign({ userId: user.id, role: user.role }, env.jwtSecret, {
      expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });

    await recordAudit({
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
        permissions: ROLE_PERMISSIONS[user.role as UserRole] || [],
      },
    });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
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
    if (!user) throw new AppError('User not found', 404);
    res.json({
      ...user,
      permissions: ROLE_PERMISSIONS[user.role as UserRole] || [],
    });
  })
);

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(2),
  role: z.enum(USER_ROLES),
  employeeId: z.string().optional().nullable(),
});

router.get(
  '/users',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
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
  })
);

router.post(
  '/users',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const data = createUserSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await prisma.user.create({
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

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'User',
      entityId: user.id,
      summary: `Created user ${user.email} (${user.role})`,
    });

    res.status(201).json(user);
  })
);

router.patch(
  '/users/:id',
  authenticate,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).optional(),
      role: z.enum(USER_ROLES).optional(),
      isActive: z.boolean().optional(),
      employeeId: z.string().nullable().optional(),
      password: z.string().min(6).optional(),
    });
    const data = schema.parse(req.body);
    const updateData: Record<string, unknown> = { ...data };
    if (data.password) {
      updateData.passwordHash = await bcrypt.hash(data.password, 10);
      updateData.mustChangePassword = true;
      delete updateData.password;
    }

    const updated = await prisma.user.update({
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

    await recordAudit({
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'User',
      entityId: updated.id,
      summary: `Updated user ${updated.email}`,
    });

    res.json(updated);
  })
);

router.post(
  '/change-password',
  authLimiter,
  authenticate,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = z
      .object({
        currentPassword: z.string().min(4),
        newPassword: z.string().min(6),
      })
      .parse(req.body);

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('User not found', 404);

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw new AppError('Current password is incorrect', 400);

    if (currentPassword === newPassword) {
      throw new AppError('New password must be different from the current password', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });

    await recordAudit({
      userId: user.id,
      action: 'UPDATE',
      entityType: 'User',
      entityId: user.id,
      summary: `User ${user.email} changed their password`,
    });

    res.json({ message: 'Password updated successfully' });
  })
);

export default router;
