"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordAudit = recordAudit;
const prisma_1 = require("../config/prisma");
async function recordAudit(params) {
    try {
        await prisma_1.prisma.auditLog.create({
            data: {
                userId: params.userId || null,
                action: params.action,
                entityType: params.entityType,
                entityId: params.entityId,
                summary: params.summary,
                oldValuesJson: params.oldValues ? JSON.stringify(params.oldValues) : null,
                newValuesJson: params.newValues ? JSON.stringify(params.newValues) : null,
            },
        });
    }
    catch (err) {
        // Audit logging should never crash primary business flow if secondary
        console.error('Audit log error:', err);
    }
}
