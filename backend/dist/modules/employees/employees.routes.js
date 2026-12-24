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
const employeeSchema = zod_1.z.object({
    fullName: zod_1.z.string().min(1),
    photoUrl: zod_1.z.string().optional().nullable(),
    phone: zod_1.z.string().min(5),
    email: zod_1.z.string().email(),
    address: zod_1.z.string().optional().nullable(),
    roleTitle: zod_1.z.string().min(1),
    category: zod_1.z.enum(enums_1.EMPLOYEE_CATEGORIES),
    department: zod_1.z.string().default('Engineering'),
    joiningDate: zod_1.z.string().optional(),
    employmentType: zod_1.z
        .enum(['FULL_TIME', 'PART_TIME', 'FREELANCER', 'CONTRACTOR', 'COMMISSION_PARTNER'])
        .default('FULL_TIME'),
    paymentStructure: zod_1.z.enum(enums_1.PAYMENT_STRUCTURES).default('FIXED_SALARY'),
    monthlySalary: zod_1.z.number().min(0).default(0),
    hourlyRate: zod_1.z.number().min(0).default(0),
    commissionPercentage: zod_1.z.number().min(0).max(100).default(0),
    employmentStatus: zod_1.z.enum(['ACTIVE', 'ON_LEAVE', 'TERMINATED', 'INACTIVE']).default('ACTIVE'),
});
router.get('/', auth_1.authenticate, (0, auth_1.requirePermission)('employees'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { category, status, search } = req.query;
    const employees = await prisma_1.prisma.employee.findMany({
        where: {
            isDeleted: false,
            ...(category ? { category } : {}),
            ...(status ? { employmentStatus: status } : {}),
            ...(search
                ? {
                    OR: [
                        { employeeCode: { contains: search } },
                        { fullName: { contains: search } },
                        { roleTitle: { contains: search } },
                        { email: { contains: search } },
                    ],
                }
                : {}),
        },
        include: {
            _count: {
                select: {
                    salesClients: true,
                    devClients: true,
                    projectAssignments: true,
                    assignedTasks: true,
                },
            },
            salesClients: {
                select: {
                    id: true,
                    isLead: true,
                    status: true,
                    invoices: {
                        where: { isDeleted: false, status: { notIn: ['CANCELLED', 'DRAFT'] }, invoiceType: { not: 'PROFORMA' } },
                        select: { totalAmount: true, paidAmount: true },
                    },
                },
            },
            projectAssignments: {
                include: { project: { select: { status: true } } },
            },
            assignedTasks: { select: { status: true } },
            commissions: {
                where: { status: { not: 'CANCELLED' } },
                select: { commissionAmount: true },
            },
        },
        orderBy: { createdAt: 'desc' },
    });
    const enriched = employees.map((emp) => {
        const convertedClients = emp.salesClients.filter((c) => !c.isLead).length;
        const revenueGenerated = emp.salesClients.reduce((acc, c) => acc +
            c.invoices.reduce((s, inv) => s + (0, money_1.toNumber)(inv.totalAmount), 0), 0);
        const projectsCompleted = emp.projectAssignments.filter((pa) => pa.project.status === 'COMPLETED').length;
        const tasksCompleted = emp.assignedTasks.filter((t) => t.status === 'DONE').length;
        const commissionEarned = emp.commissions.reduce((acc, c) => acc + (0, money_1.toNumber)(c.commissionAmount), 0);
        return {
            id: emp.id,
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            photoUrl: emp.photoUrl,
            phone: emp.phone,
            email: emp.email,
            address: emp.address,
            roleTitle: emp.roleTitle,
            category: emp.category,
            department: emp.department,
            joiningDate: emp.joiningDate,
            employmentType: emp.employmentType,
            paymentStructure: emp.paymentStructure,
            monthlySalary: (0, money_1.toNumber)(emp.monthlySalary),
            hourlyRate: (0, money_1.toNumber)(emp.hourlyRate),
            commissionPercentage: (0, money_1.toNumber)(emp.commissionPercentage),
            employmentStatus: emp.employmentStatus,
            performance: {
                totalAssignedLeads: emp.salesClients.length,
                clientsAcquired: convertedClients,
                leadsConverted: convertedClients,
                revenueGenerated: Number(revenueGenerated.toFixed(2)),
                projectsCompleted,
                tasksCompleted,
                commissionEarned: Number(commissionEarned.toFixed(2)),
            },
        };
    });
    res.json(enriched);
}));
router.post('/', auth_1.authenticate, (0, auth_1.requirePermission)('employees'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = employeeSchema.parse(req.body);
    const employeeCode = await (0, numbering_1.generateNextCode)('employee');
    const created = await prisma_1.prisma.employee.create({
        data: {
            ...data,
            employeeCode,
            joiningDate: data.joiningDate ? new Date(data.joiningDate) : new Date(),
        },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'CREATE',
        entityType: 'Employee',
        entityId: created.id,
        summary: `Added employee ${created.employeeCode} (${created.fullName})`,
    });
    res.status(201).json(created);
}));
router.put('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('employees'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = employeeSchema.partial().parse(req.body);
    const updated = await prisma_1.prisma.employee.update({
        where: { id: String(req.params.id) },
        data: {
            ...data,
            ...(data.joiningDate ? { joiningDate: new Date(data.joiningDate) } : {}),
        },
    });
    res.json(updated);
}));
// Payroll Management
router.get('/payroll/list', auth_1.authenticate, (0, auth_1.requirePermission)('payroll'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { month, year, status } = req.query;
    const records = await prisma_1.prisma.payrollRecord.findMany({
        where: {
            ...(month ? { month: Number(month) } : {}),
            ...(year ? { year: Number(year) } : {}),
            ...(status ? { paymentStatus: status } : {}),
        },
        include: {
            employee: {
                select: {
                    id: true,
                    employeeCode: true,
                    fullName: true,
                    roleTitle: true,
                    department: true,
                    paymentStructure: true,
                },
            },
        },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    res.json(records.map((r) => ({
        ...r,
        baseSalary: (0, money_1.toNumber)(r.baseSalary),
        incentives: (0, money_1.toNumber)(r.incentives),
        bonuses: (0, money_1.toNumber)(r.bonuses),
        commissionAmount: (0, money_1.toNumber)(r.commissionAmount),
        deductions: (0, money_1.toNumber)(r.deductions),
        advanceDeduction: (0, money_1.toNumber)(r.advanceDeduction),
        finalPayable: (0, money_1.toNumber)(r.finalPayable),
    })));
}));
const payrollSchema = zod_1.z.object({
    employeeId: zod_1.z.string(),
    month: zod_1.z.number().int().min(1).max(12),
    year: zod_1.z.number().int().min(2020).max(2100),
    workingDays: zod_1.z.number().int().min(1).max(31).default(26),
    presentDays: zod_1.z.number().int().min(0).max(31).default(26),
    leaveDays: zod_1.z.number().int().min(0).max(31).default(0),
    baseSalary: zod_1.z.number().min(0).optional(),
    incentives: zod_1.z.number().min(0).default(0),
    bonuses: zod_1.z.number().min(0).default(0),
    commissionAmount: zod_1.z.number().min(0).default(0),
    deductions: zod_1.z.number().min(0).default(0),
    advanceDeduction: zod_1.z.number().min(0).default(0),
    notes: zod_1.z.string().optional().nullable(),
});
router.post('/payroll', auth_1.authenticate, (0, auth_1.requirePermission)('payroll'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = payrollSchema.parse(req.body);
    const emp = await prisma_1.prisma.employee.findUnique({ where: { id: data.employeeId } });
    if (!emp)
        throw new errorHandler_1.AppError('Employee not found', 404);
    const rawBase = data.baseSalary !== undefined ? (0, money_1.toDecimal)(data.baseSalary) : (0, money_1.toDecimal)(emp.monthlySalary);
    // Prorate base salary by attendance if presentDays < workingDays
    const proratedBase = data.workingDays > 0 && data.presentDays < data.workingDays
        ? (0, money_1.roundMoney)(rawBase.mul(data.presentDays).div(data.workingDays))
        : (0, money_1.roundMoney)(rawBase);
    const gross = proratedBase
        .plus(data.incentives)
        .plus(data.bonuses)
        .plus(data.commissionAmount);
    const totalDeductions = (0, money_1.toDecimal)(data.deductions).plus(data.advanceDeduction);
    const finalPayable = (0, money_1.roundMoney)(gross.minus(totalDeductions));
    const payrollCode = await (0, numbering_1.generateNextCode)('payroll');
    const created = await prisma_1.prisma.payrollRecord.create({
        data: {
            payrollCode,
            employeeId: data.employeeId,
            month: data.month,
            year: data.year,
            workingDays: data.workingDays,
            presentDays: data.presentDays,
            leaveDays: data.leaveDays,
            baseSalary: proratedBase,
            incentives: (0, money_1.roundMoney)(data.incentives),
            bonuses: (0, money_1.roundMoney)(data.bonuses),
            commissionAmount: (0, money_1.roundMoney)(data.commissionAmount),
            deductions: (0, money_1.roundMoney)(data.deductions),
            advanceDeduction: (0, money_1.roundMoney)(data.advanceDeduction),
            finalPayable: finalPayable.lt(0) ? 0 : finalPayable,
            paymentStatus: 'PENDING',
            notes: data.notes,
        },
        include: { employee: true },
    });
    res.status(201).json(created);
}));
router.post('/payroll/:id/pay', auth_1.authenticate, (0, auth_1.requirePermission)('payroll'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { paymentMode = 'BANK_TRANSFER' } = zod_1.z
        .object({ paymentMode: zod_1.z.string().default('BANK_TRANSFER') })
        .parse(req.body || {});
    const record = await prisma_1.prisma.payrollRecord.findUnique({
        where: { id: String(req.params.id) },
        include: { employee: true },
    });
    if (!record)
        throw new errorHandler_1.AppError('Payroll record not found', 404);
    if (record.paymentStatus === 'PAID') {
        throw new errorHandler_1.AppError('Salary is already marked as paid', 409);
    }
    const expenseCode = await (0, numbering_1.generateNextCode)('expense');
    const updated = await prisma_1.prisma.$transaction(async (tx) => {
        const paid = await tx.payrollRecord.update({
            where: { id: record.id },
            data: {
                paymentStatus: 'PAID',
                paymentDate: new Date(),
                paymentMode,
            },
        });
        await tx.expense.create({
            data: {
                expenseCode,
                category: record.employee.employmentType === 'FREELANCER'
                    ? 'FREELANCER_PAYMENTS'
                    : 'EMPLOYEE_SALARIES',
                title: `Salary ${record.month}/${record.year} - ${record.employee.fullName}`,
                description: `Payroll ${record.payrollCode}`,
                amount: record.finalPayable,
                gstAmount: 0,
                totalAmount: record.finalPayable,
                expenseDate: new Date(),
                paymentMode,
                vendorName: record.employee.fullName,
                employeeId: record.employeeId,
                createdById: req.user.id,
            },
        });
        return paid;
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'PAYMENT',
        entityType: 'PayrollRecord',
        entityId: updated.id,
        summary: `Paid salary ${updated.payrollCode} to ${record.employee.fullName}`,
    });
    res.json(updated);
}));
router.put('/payroll/:id', auth_1.authenticate, (0, auth_1.requirePermission)('payroll'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma_1.prisma.payrollRecord.findUnique({
        where: { id },
        include: { employee: true },
    });
    if (!existing)
        throw new errorHandler_1.AppError('Payroll record not found', 404);
    const data = payrollSchema.partial().parse(req.body);
    const workingDays = data.workingDays ?? existing.workingDays;
    const presentDays = data.presentDays ?? existing.presentDays;
    const leaveDays = data.leaveDays ?? existing.leaveDays;
    const rawBase = data.baseSalary !== undefined ? (0, money_1.toDecimal)(data.baseSalary) : (0, money_1.toDecimal)(existing.employee.monthlySalary);
    const proratedBase = workingDays > 0 && presentDays < workingDays
        ? (0, money_1.roundMoney)(rawBase.mul(presentDays).div(workingDays))
        : (0, money_1.roundMoney)(rawBase);
    const incentives = data.incentives !== undefined ? (0, money_1.toDecimal)(data.incentives) : (0, money_1.toDecimal)(existing.incentives);
    const bonuses = data.bonuses !== undefined ? (0, money_1.toDecimal)(data.bonuses) : (0, money_1.toDecimal)(existing.bonuses);
    const commissionAmount = data.commissionAmount !== undefined ? (0, money_1.toDecimal)(data.commissionAmount) : (0, money_1.toDecimal)(existing.commissionAmount);
    const deductions = data.deductions !== undefined ? (0, money_1.toDecimal)(data.deductions) : (0, money_1.toDecimal)(existing.deductions);
    const advanceDeduction = data.advanceDeduction !== undefined ? (0, money_1.toDecimal)(data.advanceDeduction) : (0, money_1.toDecimal)(existing.advanceDeduction);
    const finalPayable = (0, money_1.roundMoney)(proratedBase.plus(incentives).plus(bonuses).plus(commissionAmount).minus(deductions).minus(advanceDeduction));
    const updated = await prisma_1.prisma.payrollRecord.update({
        where: { id },
        data: {
            workingDays,
            presentDays,
            leaveDays,
            baseSalary: proratedBase,
            incentives: (0, money_1.roundMoney)(incentives),
            bonuses: (0, money_1.roundMoney)(bonuses),
            commissionAmount: (0, money_1.roundMoney)(commissionAmount),
            deductions: (0, money_1.roundMoney)(deductions),
            advanceDeduction: (0, money_1.roundMoney)(advanceDeduction),
            finalPayable: finalPayable.lt(0) ? 0 : finalPayable,
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
        },
        include: { employee: true },
    });
    res.json(updated);
}));
router.delete('/payroll/:id', auth_1.authenticate, (0, auth_1.requirePermission)('payroll'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.prisma.payrollRecord.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Payroll record deleted' });
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.requirePermission)('employees'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const existing = await prisma_1.prisma.employee.findUnique({ where: { id: String(req.params.id) } });
    if (!existing)
        throw new errorHandler_1.AppError('Employee not found', 404);
    await prisma_1.prisma.employee.update({
        where: { id: existing.id },
        data: { isDeleted: true, deletedAt: new Date(), employmentStatus: 'INACTIVE' },
    });
    await (0, audit_1.recordAudit)({
        userId: req.user.id,
        action: 'DELETE',
        entityType: 'Employee',
        entityId: existing.id,
        summary: `Moved employee ${existing.employeeCode} (${existing.fullName}) to trash`,
    });
    res.json({ message: 'Employee moved to trash' });
}));
exports.default = router;
