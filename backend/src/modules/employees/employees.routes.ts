import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/errorHandler';
import { EMPLOYEE_CATEGORIES, PAYMENT_STRUCTURES } from '../../types/enums';
import { roundMoney, toDecimal, toNumber } from '../../utils/money';
import { generateNextCode } from '../../utils/numbering';
import { recordAudit } from '../../utils/audit';

const router = Router();

const employeeSchema = z.object({
  fullName: z.string().min(1),
  photoUrl: z.string().optional().nullable(),
  phone: z.string().min(5),
  email: z.string().email(),
  address: z.string().optional().nullable(),
  roleTitle: z.string().min(1),
  category: z.enum(EMPLOYEE_CATEGORIES),
  department: z.string().default('Engineering'),
  joiningDate: z.string().optional(),
  employmentType: z
    .enum(['FULL_TIME', 'PART_TIME', 'FREELANCER', 'CONTRACTOR', 'COMMISSION_PARTNER'])
    .default('FULL_TIME'),
  paymentStructure: z.enum(PAYMENT_STRUCTURES).default('FIXED_SALARY'),
  monthlySalary: z.number().min(0).default(0),
  hourlyRate: z.number().min(0).default(0),
  commissionPercentage: z.number().min(0).max(100).default(0),
  employmentStatus: z.enum(['ACTIVE', 'ON_LEAVE', 'TERMINATED', 'INACTIVE']).default('ACTIVE'),
});

router.get(
  '/',
  authenticate,
  requirePermission('employees'),
  asyncHandler(async (req, res) => {
    const { category, status, search } = req.query as Record<string, string | undefined>;
    const employees = await prisma.employee.findMany({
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
      const revenueGenerated = emp.salesClients.reduce(
        (acc, c) =>
          acc +
          c.invoices.reduce((s, inv) => s + toNumber(inv.totalAmount), 0),
        0
      );
      const projectsCompleted = emp.projectAssignments.filter(
        (pa) => pa.project.status === 'COMPLETED'
      ).length;
      const tasksCompleted = emp.assignedTasks.filter((t) => t.status === 'DONE').length;
      const commissionEarned = emp.commissions.reduce(
        (acc, c) => acc + toNumber(c.commissionAmount),
        0
      );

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
        monthlySalary: toNumber(emp.monthlySalary),
        hourlyRate: toNumber(emp.hourlyRate),
        commissionPercentage: toNumber(emp.commissionPercentage),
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
  })
);

router.post(
  '/',
  authenticate,
  requirePermission('employees'),
  asyncHandler(async (req, res) => {
    const data = employeeSchema.parse(req.body);
    const employeeCode = await generateNextCode('employee');
    const created = await prisma.employee.create({
      data: {
        ...data,
        employeeCode,
        joiningDate: data.joiningDate ? new Date(data.joiningDate) : new Date(),
      },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'Employee',
      entityId: created.id,
      summary: `Added employee ${created.employeeCode} (${created.fullName})`,
    });
    res.status(201).json(created);
  })
);

router.put(
  '/:id',
  authenticate,
  requirePermission('employees'),
  asyncHandler(async (req, res) => {
    const data = employeeSchema.partial().parse(req.body);
    const updated = await prisma.employee.update({
      where: { id: String(req.params.id) },
      data: {
        ...data,
        ...(data.joiningDate ? { joiningDate: new Date(data.joiningDate) } : {}),
      },
    });
    res.json(updated);
  })
);

// Payroll Management
router.get(
  '/payroll/list',
  authenticate,
  requirePermission('payroll'),
  asyncHandler(async (req, res) => {
    const { month, year, status } = req.query as Record<string, string | undefined>;
    const records = await prisma.payrollRecord.findMany({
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

    res.json(
      records.map((r) => ({
        ...r,
        baseSalary: toNumber(r.baseSalary),
        incentives: toNumber(r.incentives),
        bonuses: toNumber(r.bonuses),
        commissionAmount: toNumber(r.commissionAmount),
        deductions: toNumber(r.deductions),
        advanceDeduction: toNumber(r.advanceDeduction),
        finalPayable: toNumber(r.finalPayable),
      }))
    );
  })
);

const payrollSchema = z.object({
  employeeId: z.string(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2020).max(2100),
  workingDays: z.number().int().min(1).max(31).default(26),
  presentDays: z.number().int().min(0).max(31).default(26),
  leaveDays: z.number().int().min(0).max(31).default(0),
  baseSalary: z.number().min(0).optional(),
  incentives: z.number().min(0).default(0),
  bonuses: z.number().min(0).default(0),
  commissionAmount: z.number().min(0).default(0),
  deductions: z.number().min(0).default(0),
  advanceDeduction: z.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

router.post(
  '/payroll',
  authenticate,
  requirePermission('payroll'),
  asyncHandler(async (req, res) => {
    const data = payrollSchema.parse(req.body);
    const emp = await prisma.employee.findUnique({ where: { id: data.employeeId } });
    if (!emp) throw new AppError('Employee not found', 404);

    const rawBase = data.baseSalary !== undefined ? toDecimal(data.baseSalary) : toDecimal(emp.monthlySalary);
    // Prorate base salary by attendance if presentDays < workingDays
    const proratedBase =
      data.workingDays > 0 && data.presentDays < data.workingDays
        ? roundMoney(rawBase.mul(data.presentDays).div(data.workingDays))
        : roundMoney(rawBase);

    const gross = proratedBase
      .plus(data.incentives)
      .plus(data.bonuses)
      .plus(data.commissionAmount);
    const totalDeductions = toDecimal(data.deductions).plus(data.advanceDeduction);
    const finalPayable = roundMoney(gross.minus(totalDeductions));

    const payrollCode = await generateNextCode('payroll');
    const created = await prisma.payrollRecord.create({
      data: {
        payrollCode,
        employeeId: data.employeeId,
        month: data.month,
        year: data.year,
        workingDays: data.workingDays,
        presentDays: data.presentDays,
        leaveDays: data.leaveDays,
        baseSalary: proratedBase,
        incentives: roundMoney(data.incentives),
        bonuses: roundMoney(data.bonuses),
        commissionAmount: roundMoney(data.commissionAmount),
        deductions: roundMoney(data.deductions),
        advanceDeduction: roundMoney(data.advanceDeduction),
        finalPayable: finalPayable.lt(0) ? 0 : finalPayable,
        paymentStatus: 'PENDING',
        notes: data.notes,
      },
      include: { employee: true },
    });

    res.status(201).json(created);
  })
);

router.post(
  '/payroll/:id/pay',
  authenticate,
  requirePermission('payroll'),
  asyncHandler(async (req, res) => {
    const { paymentMode = 'BANK_TRANSFER' } = z
      .object({ paymentMode: z.string().default('BANK_TRANSFER') })
      .parse(req.body || {});

    const record = await prisma.payrollRecord.findUnique({
      where: { id: String(req.params.id) },
      include: { employee: true },
    });
    if (!record) throw new AppError('Payroll record not found', 404);
    if (record.paymentStatus === 'PAID') {
      throw new AppError('Salary is already marked as paid', 409);
    }

    const expenseCode = await generateNextCode('expense');
    const updated = await prisma.$transaction(async (tx) => {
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
          category:
            record.employee.employmentType === 'FREELANCER'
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
          createdById: req.user!.id,
        },
      });

      return paid;
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'PAYMENT',
      entityType: 'PayrollRecord',
      entityId: updated.id,
      summary: `Paid salary ${updated.payrollCode} to ${record.employee.fullName}`,
    });

    res.json(updated);
  })
);

router.put(
  '/payroll/:id',
  authenticate,
  requirePermission('payroll'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.payrollRecord.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!existing) throw new AppError('Payroll record not found', 404);

    const data = payrollSchema.partial().parse(req.body);
    const workingDays = data.workingDays ?? existing.workingDays;
    const presentDays = data.presentDays ?? existing.presentDays;
    const leaveDays = data.leaveDays ?? existing.leaveDays;
    const rawBase = data.baseSalary !== undefined ? toDecimal(data.baseSalary) : toDecimal(existing.employee.monthlySalary);
    const proratedBase =
      workingDays > 0 && presentDays < workingDays
        ? roundMoney(rawBase.mul(presentDays).div(workingDays))
        : roundMoney(rawBase);

    const incentives = data.incentives !== undefined ? toDecimal(data.incentives) : toDecimal(existing.incentives);
    const bonuses = data.bonuses !== undefined ? toDecimal(data.bonuses) : toDecimal(existing.bonuses);
    const commissionAmount = data.commissionAmount !== undefined ? toDecimal(data.commissionAmount) : toDecimal(existing.commissionAmount);
    const deductions = data.deductions !== undefined ? toDecimal(data.deductions) : toDecimal(existing.deductions);
    const advanceDeduction = data.advanceDeduction !== undefined ? toDecimal(data.advanceDeduction) : toDecimal(existing.advanceDeduction);
    const finalPayable = roundMoney(proratedBase.plus(incentives).plus(bonuses).plus(commissionAmount).minus(deductions).minus(advanceDeduction));

    const updated = await prisma.payrollRecord.update({
      where: { id },
      data: {
        workingDays,
        presentDays,
        leaveDays,
        baseSalary: proratedBase,
        incentives: roundMoney(incentives),
        bonuses: roundMoney(bonuses),
        commissionAmount: roundMoney(commissionAmount),
        deductions: roundMoney(deductions),
        advanceDeduction: roundMoney(advanceDeduction),
        finalPayable: finalPayable.lt(0) ? 0 : finalPayable,
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      },
      include: { employee: true },
    });
    res.json(updated);
  })
);

router.delete(
  '/payroll/:id',
  authenticate,
  requirePermission('payroll'),
  asyncHandler(async (req, res) => {
    await prisma.payrollRecord.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Payroll record deleted' });
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('employees'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Employee not found', 404);

    await prisma.employee.update({
      where: { id: existing.id },
      data: { isDeleted: true, deletedAt: new Date(), employmentStatus: 'INACTIVE' },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'Employee',
      entityId: existing.id,
      summary: `Moved employee ${existing.employeeCode} (${existing.fullName}) to trash`,
    });

    res.json({ message: 'Employee moved to trash' });
  })
);

export default router;
