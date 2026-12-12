"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateNextCode = generateNextCode;
const prisma_1 = require("../config/prisma");
const DEFAULT_PREFIXES = {
    client: 'OL-C',
    quotation: 'OL-Q',
    po: 'OL-PO',
    invoice: 'OL-INV',
    receipt: 'OL-REC',
    project: 'OL-PRJ',
    employee: 'OL-EMP',
    expense: 'OL-EXP',
    commission: 'OL-COM',
    payroll: 'OL-PAY',
    product: 'OL-PRD',
    campaign: 'OL-CMP',
};
async function generateNextCode(entity) {
    const settings = await prisma_1.prisma.businessSettings.findUnique({ where: { id: 'default' } });
    let prefix = DEFAULT_PREFIXES[entity];
    if (settings) {
        const map = {
            client: settings.clientPrefix,
            quotation: settings.quotationPrefix,
            po: settings.poPrefix,
            invoice: settings.invoicePrefix,
            receipt: settings.receiptPrefix,
            project: settings.projectPrefix,
            employee: settings.employeePrefix,
            expense: settings.expensePrefix,
            commission: settings.commissionPrefix,
            payroll: settings.payrollPrefix,
        };
        prefix = map[entity] || prefix;
    }
    const yearPart = new Date().getFullYear().toString().slice(-2);
    let count = 0;
    switch (entity) {
        case 'client':
            count = await prisma_1.prisma.client.count();
            return `${prefix}-${String(count + 1).padStart(4, '0')}`;
        case 'quotation':
            count = await prisma_1.prisma.quotation.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'po':
            count = await prisma_1.prisma.purchaseOrder.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'invoice':
            count = await prisma_1.prisma.invoice.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'receipt':
            count = await prisma_1.prisma.payment.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'project':
            count = await prisma_1.prisma.project.count();
            return `${prefix}-${String(count + 1).padStart(4, '0')}`;
        case 'employee':
            count = await prisma_1.prisma.employee.count();
            return `${prefix}-${String(count + 1).padStart(4, '0')}`;
        case 'expense':
            count = await prisma_1.prisma.expense.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'commission':
            count = await prisma_1.prisma.commission.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'payroll':
            count = await prisma_1.prisma.payrollRecord.count();
            return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
        case 'product':
            count = await prisma_1.prisma.product.count();
            return `${prefix}-${String(count + 1).padStart(3, '0')}`;
        case 'campaign':
            count = await prisma_1.prisma.campaign.count();
            return `${prefix}-${String(count + 1).padStart(3, '0')}`;
    }
}
