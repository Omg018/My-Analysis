import { prisma } from '../config/prisma';

export async function recordAudit(params: {
  userId?: string | null;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'CANCEL' | 'PAYMENT' | 'LOGIN' | 'BACKUP';
  entityType: string;
  entityId: string;
  summary: string;
  oldValues?: unknown;
  newValues?: unknown;
}) {
  try {
    await prisma.auditLog.create({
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
  } catch (err) {
    // Audit logging should never crash primary business flow if secondary
    console.error('Audit log error:', err);
  }
}

