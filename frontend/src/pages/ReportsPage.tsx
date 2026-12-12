import React, { useEffect, useState } from 'react';
import { Printer, Download } from 'lucide-react';
import { apiRequest, downloadFile } from '../api/client';
import { useApp } from '../context/AppContext';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function ReportsPage() {
  const { formatMoney } = useApp();
  const [finance, setFinance] = useState<any | null>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  useEffect(() => {
    apiRequest('/finance/summary').then(setFinance).catch(() => {});
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/commissions').then(setCommissions).catch(() => {});
  }, []);

  const reportActions = [
    {
      title: 'Outstanding Payment Report',
      desc: 'All unpaid & overdue customer invoices with balances.',
      onPrint: () =>
        finance &&
        setPrintDoc({
          docTitle: 'OUTSTANDING PAYMENT REPORT',
          docNumber: `OSR-${new Date().toISOString().slice(0, 10)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Invoice #' }, { header: 'Client' }, { header: 'Due Date' }, { header: 'Total', align: 'right' }, { header: 'Balance', align: 'right' }],
          rows: finance.receivables.map((r: any) => [
            r.invoiceNumber,
            r.companyName,
            new Date(r.dueDate).toLocaleDateString('en-IN'),
            formatMoney(r.totalAmount),
            formatMoney(r.balanceAmount),
          ]),
          totals: [{ label: 'Total Receivable', value: formatMoney(finance.kpis.accountsReceivable), bold: true }],
        }),
    },
    {
      title: 'Expense Report',
      desc: 'Category-wise business expenditure summary.',
      onPrint: () =>
        finance &&
        setPrintDoc({
          docTitle: 'EXPENSE SUMMARY REPORT',
          docNumber: `EXP-RPT-${new Date().toISOString().slice(0, 7)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Expense Category' }, { header: 'Amount', align: 'right' }],
          rows: Object.entries(finance.expenseByCategory).map(([k, v]) => [k.replace(/_/g, ' '), formatMoney(v as number)]),
          totals: [{ label: 'Total Expenses', value: formatMoney(finance.kpis.totalExpenses), bold: true }],
        }),
    },
    {
      title: 'Profit & Loss Statement',
      desc: 'Invoiced revenue, cash collected, expenses, gross & net profit.',
      onPrint: () =>
        finance &&
        setPrintDoc({
          docTitle: 'PROFIT & LOSS STATEMENT',
          docNumber: `PNL-${new Date().toISOString().slice(0, 7)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Particulars' }, { header: 'Amount', align: 'right' }],
          rows: [
            ['Invoiced Revenue (Accrual)', formatMoney(finance.kpis.invoicedRevenue)],
            ['Actual Cash Collected', formatMoney(finance.kpis.cashCollected)],
            ['Total Expenses', formatMoney(finance.kpis.totalExpenses)],
            ['Gross Profit', formatMoney(finance.kpis.grossProfit)],
          ],
          totals: [{ label: 'Net Profit', value: formatMoney(finance.kpis.netProfit), bold: true }],
        }),
    },
    {
      title: 'Cash Flow Statement',
      desc: 'Cash inflow vs outflow, receivables & payables.',
      onPrint: () =>
        finance &&
        setPrintDoc({
          docTitle: 'CASH FLOW STATEMENT',
          docNumber: `CF-${new Date().toISOString().slice(0, 7)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Cash Flow Component' }, { header: 'Amount', align: 'right' }],
          rows: [
            ['Cash Inflow (Collected)', formatMoney(finance.kpis.cashInflow)],
            ['Cash Outflow', formatMoney(finance.kpis.cashOutflow)],
            ['Accounts Receivable', formatMoney(finance.kpis.accountsReceivable)],
            ['Accounts Payable', formatMoney(finance.kpis.accountsPayable)],
          ],
          totals: [{ label: 'Net Cash Flow', value: formatMoney(finance.kpis.netCashFlow), bold: true }],
        }),
    },
    {
      title: 'Employee & Partner Commission Statement',
      desc: 'All referral, partner & sales commissions.',
      onPrint: () =>
        setPrintDoc({
          docTitle: 'COMMISSION STATEMENT',
          docNumber: `COM-STMT-${new Date().toISOString().slice(0, 7)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Code' }, { header: 'Recipient' }, { header: 'Invoice' }, { header: 'Status' }, { header: 'Commission', align: 'right' }],
          rows: commissions.map((c) => [
            c.commissionCode,
            c.referralPartner?.name || c.employee?.fullName || '-',
            c.invoice?.invoiceNumber,
            c.status,
            formatMoney(c.commissionAmount),
          ]),
          totals: [{ label: 'Total Commissions', value: formatMoney(commissions.reduce((a, c) => a + c.commissionAmount, 0)), bold: true }],
        }),
    },
    {
      title: 'Lead & Client Acquisition Report',
      desc: 'Complete client/lead directory with status & source.',
      onPrint: () =>
        setPrintDoc({
          docTitle: 'LEAD & CLIENT REPORT',
          docNumber: `LEAD-RPT-${new Date().toISOString().slice(0, 10)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'ID' }, { header: 'Company' }, { header: 'Category' }, { header: 'City' }, { header: 'Source' }, { header: 'Status' }],
          rows: clients.map((c) => [c.clientCode, c.companyName, c.businessCategory, c.city || '-', c.leadSource, c.status]),
        }),
    },
    {
      title: 'Monthly / Annual Business Report',
      desc: 'Executive summary of revenue, expenses, MRR, and receivables.',
      onPrint: () =>
        finance &&
        setPrintDoc({
          docTitle: 'EXECUTIVE BUSINESS REPORT',
          docNumber: `OL-EXEC-${new Date().toISOString().slice(0, 7)}`,
          docDate: new Date().toLocaleDateString('en-IN'),
          columns: [{ header: 'Metric' }, { header: 'Value', align: 'right' }],
          rows: [
            ['Total Clients & Leads', clients.length],
            ['Invoiced Revenue', formatMoney(finance.kpis.invoicedRevenue)],
            ['Cash Collected', formatMoney(finance.kpis.cashCollected)],
            ['Total Expenses', formatMoney(finance.kpis.totalExpenses)],
            ['Net Profit', formatMoney(finance.kpis.netProfit)],
            ['Monthly Recurring Revenue (MRR)', formatMoney(finance.kpis.mrr)],
            ['Annual Recurring Revenue (ARR)', formatMoney(finance.kpis.arr)],
            ['Net GST Payable', formatMoney(finance.gstSummary.netGstPayable)],
          ],
        }),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Document Print Center & Data Exports</h1>
        <p className="text-xs text-slate-500">
          Branded A4 print previews (with B&W printer mode & repeating table headers) plus CSV/Excel exports. Quotations, Tax/Proforma Invoices, Receipts, PO Acknowledgements, Salary Slips, Customer Ledgers & Project Reports are also printable directly inside their modules.
        </p>
      </div>

      {/* CSV Exports */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold">Bulk CSV / Excel Data Exports</h2>
        <div className="flex flex-wrap gap-2.5 text-xs">
          {[
            { label: 'Export Clients CSV', entity: 'clients' },
            { label: 'Export Leads CSV', entity: 'leads' },
            { label: 'Export Invoices CSV', entity: 'invoices' },
            { label: 'Export Expenses CSV', entity: 'expenses' },
          ].map((ex) => (
            <button
              key={ex.entity}
              onClick={() => downloadFile(`/system/export/${ex.entity}`, `omniverse-${ex.entity}.csv`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-navy-700 hover:bg-slate-50 dark:hover:bg-navy-800 font-semibold"
            >
              <Download className="w-3.5 h-3.5 text-brand-600" /> {ex.label}
            </button>
          ))}
        </div>
      </div>

      {/* Printable Financial & Business Reports */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reportActions.map((rep) => (
          <div key={rep.title} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="font-bold text-sm">{rep.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{rep.desc}</p>
            </div>
            <button
              onClick={rep.onPrint}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" /> Preview & Print A4
            </button>
          </div>
        ))}
      </div>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

