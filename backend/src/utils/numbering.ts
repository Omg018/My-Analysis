import { prisma } from '../config/prisma';

export type SequenceEntity =
  | 'client'
  | 'quotation'
  | 'po'
  | 'invoice'
  | 'receipt'
  | 'project'
  | 'employee'
  | 'expense'
  | 'commission'
  | 'payroll'
  | 'product'
  | 'campaign';

const DEFAULT_PREFIXES: Record<SequenceEntity, string> = {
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

export async function generateNextCode(entity: SequenceEntity): Promise<string> {
  const settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });

  let prefix = DEFAULT_PREFIXES[entity];
  if (settings) {
    const map: Partial<Record<SequenceEntity, string>> = {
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
      count = await prisma.client.count();
      return `${prefix}-${String(count + 1).padStart(4, '0')}`;
    case 'quotation':
      count = await prisma.quotation.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'po':
      count = await prisma.purchaseOrder.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'invoice':
      count = await prisma.invoice.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'receipt':
      count = await prisma.payment.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'project':
      count = await prisma.project.count();
      return `${prefix}-${String(count + 1).padStart(4, '0')}`;
    case 'employee':
      count = await prisma.employee.count();
      return `${prefix}-${String(count + 1).padStart(4, '0')}`;
    case 'expense':
      count = await prisma.expense.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'commission':
      count = await prisma.commission.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'payroll':
      count = await prisma.payrollRecord.count();
      return `${prefix}-${yearPart}-${String(count + 1).padStart(4, '0')}`;
    case 'product':
      count = await prisma.product.count();
      return `${prefix}-${String(count + 1).padStart(3, '0')}`;
    case 'campaign':
      count = await prisma.campaign.count();
      return `${prefix}-${String(count + 1).padStart(3, '0')}`;
  }
}

