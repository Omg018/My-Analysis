"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../../config/prisma");
const auth_1 = require("../../middleware/auth");
const errorHandler_1 = require("../../middleware/errorHandler");
const enums_1 = require("../../types/enums");
const money_1 = require("../../utils/money");
const numbering_1 = require("../../utils/numbering");
const audit_1 = require("../../utils/audit");
const router = (0, express_1.Router)();
// Progress implied by each project stage. ON_HOLD keeps the current percentage.
const STATUS_PROGRESS = {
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
async function resolveEmployeeId(value, userId) {
    if (!value)
        return null;
    if (value !== 'me')
        return value;
    const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
    if (!user)
        return null;
    if (user.employeeId)
        return user.employeeId;
    let employee = await prisma_1.prisma.employee.findUnique({ where: { email: user.email } });
    if (!employee) {
        employee = await prisma_1.prisma.employee.create({
            data: {
                employeeCode: await (0, numbering_1.generateNextCode)('employee'),
                fullName: user.fullName,
                phone: '',
                email: user.email,
                roleTitle: user.role.replace(/_/g, ' '),
                category: 'OTHER',
                department: 'Engineering',
            },
        });
    }
    else if (employee.isDeleted) {
        employee = await prisma_1.prisma.employee.update({
            where: { id: employee.id },
            data: { isDeleted: false, deletedAt: null },
        });
    }
    await prisma_1.prisma.user.update({ where: { id: user.id }, data: { employeeId: employee.id } });
    return employee.id;
}
const projectSchema = zod_1.z.object({
    name: zod_1.z.string().min(1),
    clientId: zod_1.z.string(),
    productId: zod_1.z.string().optional().nullable(),
    projectValue: zod_1.z.number().min(0).default(0),
    startDate: zod_1.z.string().optional(),
    deadline: zod_1.z.string().optional().nullable(),
    projectManagerId: zod_1.z.string().optional().nullable(),
    status: zod_1.z.enum(enums_1.PROJECT_STATUSES).default('PLANNING'),
    completionPercentage: zod_1.z.number().int().min(0).max(100).default(0),
    description: zod_1.z.string().optional().nullable(),
    assignedMembers: zod_1.z
        .array(zod_1.z.object({ employeeId: zod_1.z.string(), roleInProject: zod_1.z.string().default('Developer') }))
        .default([]),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { status, clientId, search } = req.query;
    const projects = await prisma_1.prisma.project.findMany({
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
    res.json(projects.map((p) => {
        const projectExpenses = p.expenses.reduce((acc, e) => acc + (0, money_1.toNumber)(e.totalAmount), 0);
        const projectValue = (0, money_1.toNumber)(p.projectValue);
        return {
            ...p,
            projectValue,
            projectExpenses: Number(projectExpenses.toFixed(2)),
            profitability: Number((projectValue - projectExpenses).toFixed(2)),
        };
    }));
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = projectSchema.parse(req.body);
    const projectCode = await (0, numbering_1.generateNextCode)('project');
    const { assignedMembers, ...rest } = data;
    const projectManagerId = await resolveEmployeeId(rest.projectManagerId, req.user.id);
    const assignmentRows = [];
    for (const member of assignedMembers) {
        const employeeId = await resolveEmployeeId(member.employeeId, req.user.id);
        if (employeeId)
            assignmentRows.push({ employeeId, roleInProject: member.roleInProject });
    }
    const created = await prisma_1.prisma.project.create({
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
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Project',
        entityId: created.id,
        summary: `Created project ${created.projectCode} (${created.name})`,
    });
    res.status(201).json(created);
}));
router.patch('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const schema = zod_1.z.object({
        status: zod_1.z.enum(enums_1.PROJECT_STATUSES).optional(),
        completionPercentage: zod_1.z.number().int().min(0).max(100).optional(),
        deadline: zod_1.z.string().optional().nullable(),
        description: zod_1.z.string().optional().nullable(),
    });
    const data = schema.parse(req.body);
    const statusProgress = data.status && data.status !== 'ON_HOLD' ? STATUS_PROGRESS[data.status] : undefined;
    const completionPercentage = data.completionPercentage ?? statusProgress;
    const updated = await prisma_1.prisma.project.update({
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
}));
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const data = projectSchema.partial().parse(req.body);
    const managerId = data.projectManagerId !== undefined
        ? await resolveEmployeeId(data.projectManagerId, req.user.id)
        : undefined;
    const updated = await prisma_1.prisma.project.update({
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
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const deleted = await prisma_1.prisma.project.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ message: 'Project moved to trash', id: deleted.id });
}));
// Milestones
router.post('/:id/milestones', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { title, dueDate } = zod_1.z
        .object({ title: zod_1.z.string().min(1), dueDate: zod_1.z.string().optional().nullable() })
        .parse(req.body);
    const milestone = await prisma_1.prisma.projectMilestone.create({
        data: {
            projectId: String(req.params.id),
            title,
            dueDate: dueDate ? new Date(dueDate) : null,
        },
    });
    res.status(201).json(milestone);
}));
router.patch('/milestones/:milestoneId', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { isCompleted } = zod_1.z.object({ isCompleted: zod_1.z.boolean() }).parse(req.body);
    const updated = await prisma_1.prisma.projectMilestone.update({
        where: { id: String(req.params.milestoneId) },
        data: { isCompleted, completedAt: isCompleted ? new Date() : null },
    });
    res.json(updated);
}));
// Tasks (Kanban & List)
router.post('/:id/tasks', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = zod_1.z
        .object({
        title: zod_1.z.string().min(1),
        description: zod_1.z.string().optional().nullable(),
        assignedToId: zod_1.z.string().optional().nullable(),
        status: zod_1.z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']).default('TODO'),
        priority: zod_1.z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
        dueDate: zod_1.z.string().optional().nullable(),
    })
        .parse(req.body);
    const task = await prisma_1.prisma.projectTask.create({
        data: {
            projectId: String(req.params.id),
            title: data.title,
            description: data.description,
            assignedToId: await resolveEmployeeId(data.assignedToId, req.user.id),
            status: data.status,
            priority: data.priority,
            dueDate: data.dueDate ? new Date(data.dueDate) : null,
        },
        include: { assignedTo: { select: { id: true, fullName: true } } },
    });
    res.status(201).json(task);
}));
router.patch('/tasks/:taskId', auth_1.authenticate, (0, auth_1.requirePermission)('projects'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = zod_1.z
        .object({
        status: zod_1.z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']).optional(),
        priority: zod_1.z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
        assignedToId: zod_1.z.string().optional().nullable(),
    })
        .parse(req.body);
    const updated = await prisma_1.prisma.projectTask.update({
        where: { id: String(req.params.taskId) },
        data: {
            ...data,
            ...(data.assignedToId !== undefined
                ? { assignedToId: await resolveEmployeeId(data.assignedToId, req.user.id) }
                : {}),
        },
    });
    // Auto-update project completion percentage from tasks
    const tasks = await prisma_1.prisma.projectTask.findMany({ where: { projectId: updated.projectId } });
    if (tasks.length > 0) {
        const doneCount = tasks.filter((t) => t.status === 'DONE').length;
        const pct = Math.round((doneCount / tasks.length) * 100);
        await prisma_1.prisma.project.update({
            where: { id: updated.projectId },
            data: { completionPercentage: pct },
        });
    }
    res.json(updated);
}));
exports.default = router;
