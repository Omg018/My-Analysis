import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { PermissionModule, ROLE_PERMISSIONS, UserRole } from '../types/enums';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId?: string | null;
  mustChangePassword?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// Routes a user can still reach while they must change their password.
const PASSWORD_CHANGE_ALLOWED = ['/api/auth/change-password', '/api/auth/me', '/api/auth/logout'];

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string };
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        employeeId: true,
        mustChangePassword: true,
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid or deactivated user account' });
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role as UserRole,
      employeeId: user.employeeId,
      mustChangePassword: user.mustChangePassword,
    };

    if (
      user.mustChangePassword &&
      !PASSWORD_CHANGE_ALLOWED.some((path) => req.originalUrl.startsWith(path))
    ) {
      return res.status(403).json({
        error: 'Password change required before continuing',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }

    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

/**
 * Auth for uploaded files. Browsers cannot send an Authorization header for
 * <img>/<a> requests, so a `?token=` query parameter is also accepted.
 */
export async function authenticateUpload(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string };
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid or deactivated user account' });
    }

    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requirePermission(module: PermissionModule) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const allowed = ROLE_PERMISSIONS[req.user.role] || [];
    if (!allowed.includes(module)) {
      return res.status(403).json({
        error: `Access denied: role ${req.user.role} cannot access ${module}`,
      });
    }
    next();
  };
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient role privileges' });
    }
    next();
  };
}
