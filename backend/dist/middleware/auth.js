"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = authenticate;
exports.authenticateUpload = authenticateUpload;
exports.requirePermission = requirePermission;
exports.requireRoles = requireRoles;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const env_1 = require("../config/env");
const prisma_1 = require("../config/prisma");
const enums_1 = require("../types/enums");
// Routes a user can still reach while they must change their password.
const PASSWORD_CHANGE_ALLOWED = ['/api/auth/change-password', '/api/auth/me', '/api/auth/logout'];
async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
        if (!token) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const decoded = jsonwebtoken_1.default.verify(token, env_1.env.jwtSecret);
        const user = await prisma_1.prisma.user.findUnique({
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
            role: user.role,
            employeeId: user.employeeId,
            mustChangePassword: user.mustChangePassword,
        };
        if (user.mustChangePassword &&
            !PASSWORD_CHANGE_ALLOWED.some((path) => req.originalUrl.startsWith(path))) {
            return res.status(403).json({
                error: 'Password change required before continuing',
                code: 'PASSWORD_CHANGE_REQUIRED',
            });
        }
        next();
    }
    catch {
        return res.status(401).json({ error: 'Invalid or expired session token' });
    }
}
/**
 * Auth for uploaded files. Browsers cannot send an Authorization header for
 * <img>/<a> requests, so a `?token=` query parameter is also accepted.
 */
async function authenticateUpload(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
        const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;
        if (!token) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const decoded = jsonwebtoken_1.default.verify(token, env_1.env.jwtSecret);
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: decoded.userId },
            select: { id: true, isActive: true },
        });
        if (!user || !user.isActive) {
            return res.status(401).json({ error: 'Invalid or deactivated user account' });
        }
        next();
    }
    catch {
        return res.status(401).json({ error: 'Invalid or expired session token' });
    }
}
function requirePermission(module) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const allowed = enums_1.ROLE_PERMISSIONS[req.user.role] || [];
        if (!allowed.includes(module)) {
            return res.status(403).json({
                error: `Access denied: role ${req.user.role} cannot access ${module}`,
            });
        }
        next();
    };
}
function requireRoles(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Insufficient role privileges' });
        }
        next();
    };
}
