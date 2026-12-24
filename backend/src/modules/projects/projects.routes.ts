import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { PROJECT_STATUSES } from '../../types/enums';
import { toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';

const router = Router();

// Progress implied by each project stage. ON_HOLD keeps the current percentage.
const STATUS_PROGRESS: Record<string, number> = {
  PLANNING: 0,
  DESIGN: 20,
  DEVELOPMENT: 40,
  TESTING: 60,
  CLIENT_REVIEW: 75,
  DEPLOYMENT: 90,
  COMPLETED: 100,
};

/**
 * Resolves the special value "me" to the logged-in user's employee profile.
 * If the account is not linked to an employee yet, one is created (or restored)
 * so the user can assign projects and tasks to themselves.
 */
async function resolveEmployeeId(value: string | null | undefined, userId: string): Promise<string | null> {
  if (!value) return null;
  if (value !== 'me') return value;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;
  if (user.employeeId) return user.employeeId;

  let employee = await prisma.employee.findUnique({ where: { email: user.email } });
  if (!employee) {
    employee = await prisma.employee.create({
      data: {
        employeeCode: await generateNextCode('employee'),
        fullName: user.fullName,
        phone: '',
        email: user.email,
        roleTitle: user.role.replace(/_/g, ' '),
        category: 'OTHER',
        department: 'Engineering',
      },
    });
  } else if (employee.isDeleted) {
    employee = await prisma.employee.update({
      where: { id: employee.id },
      data: { isDeleted: false, deletedAt: null },
    });
  }

  await prisma.user.update({ where: { id: user.id }, data: { employeeId: employee.id } });
  return employee.id;
}

const projectSchema = z.object({
  name: z.string().min(1),
  clientId: z.string(),
  productId: z.string().optional().nullable(),
  projectValue: z.number().min(0).default(0),
  startDate: z.string().optional(),
  deadline: z.string().optional().nullable(),
  projectManagerId: z.string().optional().nullable(),
  status: z.enum(PROJECT_STATUSES).default('PLANNING'),
  completionPercentage: z.number().int().min(0).max(100).default(0),
  description: z.string().optional().nullable(),
  assignedMembers: z
    .array(z.object({ employeeId: z.string(), roleInProject: z.string().default('Developer') }))
    .default([]),
});

router.get(
  '/',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const { status, clientId, search } = req.query as Record<string, string | undefined>;
    const projects = await prisma.project.findMany({
      where: {
        isDeleted: false,
        ...(status ? { status } : {}),
        ...(clientId ? { clientId } : {}),
        ...(search
          ? {
              OR: [
                { projectCode: { contains: search } },
                { name: { contains: search } },
                { client: { companyName: { contains: search } } },
              ],
            }
          : {}),
      },
      include: {
        client: { select: { id: true, clientCode: true, companyName: true } },
        product: { select: { id: true, name: true } },
        projectManager: { select: { id: true, fullName: true } },
        assignments: {
          include: { employee: { select: { id: true, fullName: true, roleTitle: true } } },
        },
        milestones: true,
        tasks: {
          include: { assignedTo: { select: { id: true, fullName: true } } },
        },
        expenses: { where: { isDeleted: false }, select: { totalAmount: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(
      projects.map((p) => {
        const projectExpenses = p.expenses.reduce((acc, e) => acc + toNumber(e.totalAmount), 0);
        const projectValue = toNumber(p.projectValue);
        return {
          ...p,
          projectValue,
          projectExpenses: Number(projectExpenses.toFixed(2)),
          profitability: Number((projectValue - projectExpenses).toFixed(2)),
        };
      })
    );
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const data = projectSchema.parse(req.body);
    const projectCode = await generateNextCode('project');
    const { assignedMembers, ...rest } = data;
    const projectManagerId = await resolveEmployeeId(rest.projectManagerId, req.user!.id);

    const assignmentRows: { employeeId: string; roleInProject: string }[] = [];
    for (const member of assignedMembers) {
      const employeeId = await resolveEmployeeId(member.employeeId, req.user!.id);
      if (employeeId) assignmentRows.push({ employeeId, roleInProject: member.roleInProject });
    }

    const created = await prisma.project.create({
      data: {
        ...rest,
        projectCode,
        productId: rest.productId || null,
        projectManagerId,
        startDate: rest.startDate ? new Date(rest.startDate) : new Date(),
        deadline: rest.deadline ? new Date(rest.deadline) : null,
        assignments: {
          create: assignmentRows,
        },
      },
      include: { client: true, assignments: { include: { employee: true } } },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Project',
      entityId: created.id,
      summary: `Created project ${created.projectCode} (${created.name})`,
    });

    res.status(201).json(created);
  })
);

router.patch(
  '/:id',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(PROJECT_STATUSES).optional(),
      completionPercentage: z.number().int().min(0).max(100).optional(),
      deadline: z.string().optional().nullable(),
      description: z.string().optional().nullable(),
    });
    const data = schema.parse(req.body);
    const statusProgress = data.status && data.status !== 'ON_HOLD' ? STATUS_PROGRESS[data.status] : undefined;
    const completionPercentage = data.completionPercentage ?? statusProgress;
    const updated = await prisma.project.update({
      where: { id: String(req.params.id) },
      data: {
        ...data,
        ...(completionPercentage !== undefined ? { completionPercentage } : {}),
        ...(data.deadline !== undefined
          ? { deadline: data.deadline ? new Date(data.deadline) : null }
          : {}),
      },
    });
    res.json(updated);
  })
);

router.put(
  '/:id',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const data = projectSchema.partial().parse(req.body);
    const managerId = data.projectManagerId !== undefined
      ? await resolveEmployeeId(data.projectManagerId, req.user!.id)
      : undefined;

    const updated = await prisma.project.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.clientId !== undefined ? { clientId: data.clientId } : {}),
        ...(data.productId !== undefined ? { productId: data.productId } : {}),
        ...(data.projectValue !== undefined ? { projectValue: data.projectValue } : {}),
        ...(data.startDate ? { startDate: new Date(data.startDate) } : {}),
        ...(data.deadline !== undefined ? { deadline: data.deadline ? new Date(data.deadline) : null } : {}),
        ...(managerId !== undefined ? { projectManagerId: managerId } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.completionPercentage !== undefined ? { completionPercentage: data.completionPercentage } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
      include: { client: true },
    });
    res.json(updated);
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const deleted = await prisma.project.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Project moved to trash', id: deleted.id });
  })
);

// Milestones
router.post(
  '/:id/milestones',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const { title, dueDate } = z
      .object({ title: z.string().min(1), dueDate: z.string().optional().nullable() })
      .parse(req.body);
    const milestone = await prisma.projectMilestone.create({
      data: {
        projectId: String(req.params.id),
        title,
        dueDate: dueDate ? new Date(dueDate) : null,
      },
    });
    res.status(201).json(milestone);
  })
);

router.patch(
  '/milestones/:milestoneId',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const { isCompleted } = z.object({ isCompleted: z.boolean() }).parse(req.body);
    const updated = await prisma.projectMilestone.update({
      where: { id: String(req.params.milestoneId) },
      data: { isCompleted, completedAt: isCompleted ? new Date() : null },
    });
    res.json(updated);
  })
);

// Tasks (Kanban & List)
router.post(
  '/:id/tasks',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        title: z.string().min(1),
        description: z.string().optional().nullable(),
        assignedToId: z.string().optional().nullable(),
        status: z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']).default('TODO'),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
        dueDate: z.string().optional().nullable(),
      })
      .parse(req.body);

    const task = await prisma.projectTask.create({
      data: {
        projectId: String(req.params.id),
        title: data.title,
        description: data.description,
        assignedToId: await resolveEmployeeId(data.assignedToId, req.user!.id),
        status: data.status,
        priority: data.priority,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
      },
      include: { assignedTo: { select: { id: true, fullName: true } } },
    });
    res.status(201).json(task);
  })
);

router.patch(
  '/tasks/:taskId',
  authenticate,
  requirePermission('projects'),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        status: z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']).optional(),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
        assignedToId: z.string().optional().nullable(),
      })
      .parse(req.body);
    const updated = await prisma.projectTask.update({
      where: { id: String(req.params.taskId) },
      data: {
        ...data,
        ...(data.assignedToId !== undefined
          ? { assignedToId: await resolveEmployeeId(data.assignedToId, req.user!.id) }
          : {}),
      },
    });

    // Auto-update project completion percentage from tasks
    const tasks = await prisma.projectTask.findMany({ where: { projectId: updated.projectId } });
    if (tasks.length > 0) {
      const doneCount = tasks.filter((t) => t.status === 'DONE').length;
      const pct = Math.round((doneCount / tasks.length) * 100);
      await prisma.project.update({
        where: { id: updated.projectId },
        data: { completionPercentage: pct },
      });
    }

    res.json(updated);
  })
);

export default router;
