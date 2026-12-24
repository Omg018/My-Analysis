import React, { useEffect, useState } from 'react';
import { Plus, Printer, Trash2, Pencil } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { apiRequest } from '../api/client';
import { buildDateQueryParams, useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

const EXPENSE_CATS = [
  'EMPLOYEE_SALARIES', 'DEVELOPER_PAYMENTS', 'MARKETING', 'ADVERTISING', 'HOSTING',
  'DOMAIN', 'SOFTWARE_SUBSCRIPTIONS', 'TRAVEL', 'TRANSPORTATION', 'INTERNET',
  'OFFICE_EXPENSES', 'HARDWARE', 'COMMISSIONS', 'FREELANCER_PAYMENTS', 'MISCELLANEOUS',
];

export function FinancePage() {
  const { dateFilter, formatMoney, notify } = useApp();
  const [summary, setSummary] = useState<any | null>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const [form, setForm] = useState({
    category: 'OFFICE_EXPENSES',
    title: '',
    amount: 0,
    gstAmount: 0,
    paymentMode: 'BANK_TRANSFER',
    vendorName: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });

  const load = () => {
    const params = buildDateQueryParams(dateFilter);
    apiRequest(`/finance/summary?${params.toString()}`).then(setSummary);
    apiRequest<{ items: any[] }>(`/finance/expenses?${params.toString()}`).then((r) => setExpenses(r.items));
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      amount: Number(form.amount),
      gstAmount: Number(form.gstAmount),
    };
    if (editingExpenseId) {
      await apiRequest(`/finance/expenses/${editingExpenseId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      notify('Expense updated');
    } else {
      await apiRequest('/finance/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      notify('Expense recorded');
    }
    setEditingExpenseId(null);
    setModalOpen(false);
    load();
  };

  if (!summary) return <div className="py-12 text-center text-sm text-slate-400">Loading Financial Engine...</div>;

  const { kpis, gstSummary, revenueByCategory, expenseByCategory, monthlySeries, receivables } = summary;

  const printPnL = () => {
    setPrintDoc({
      docTitle: 'PROFIT & LOSS STATEMENT',
      docNumber: `PNL-${new Date().toISOString().slice(0, 7)}`,
      docDate: new Date().toLocaleDateString('en-IN'),
      columns: [{ header: 'Line Item' }, { header: 'Amount', align: 'right' }],
      rows: [
        ...Object.entries(revenueByCategory).map(([k, v]) => [`Revenue: ${k.replace(/_/g, ' ')}`, formatMoney(v as number)]),
        ['Total Invoiced Revenue (Accrual)', formatMoney(kpis.invoicedRevenue)],
        ['Actual Cash Collected (Cash Basis)', formatMoney(kpis.cashCollected)],
        ...Object.entries(expenseByCategory).map(([k, v]) => [`Expense: ${k.replace(/_/g, ' ')}`, formatMoney(v as number)]),
        ['Total Operating Expenses', formatMoney(kpis.totalExpenses)],
      ],
      totals: [
        { label: 'Gross Profit', value: formatMoney(kpis.grossProfit) },
        { label: 'Net Profit (Accrual)', value: formatMoney(kpis.netProfit), bold: true },
        { label: 'Profit Margin', value: `${kpis.profitMargin}%` },
      ],
    });
  };

  const printCashFlow = () => {
    setPrintDoc({
      docTitle: 'CASH FLOW STATEMENT',
      docNumber: `CF-${new Date().toISOString().slice(0, 7)}`,
      docDate: new Date().toLocaleDateString('en-IN'),
      columns: [{ header: 'Cash Flow Component' }, { header: 'Amount', align: 'right' }],
      rows: [
        ['Cash Inflow (Collected Payments Only — Unpaid Credit Excluded)', formatMoney(kpis.cashInflow)],
        ['Cash Outflow (Expenses + Refunds)', formatMoney(kpis.cashOutflow)],
        ['Accounts Receivable (Pending Customer Invoices)', formatMoney(kpis.accountsReceivable)],
        ['Accounts Payable (Unpaid Commissions & Payroll)', formatMoney(kpis.accountsPayable)],
      ],
      totals: [{ label: 'Net Cash Flow', value: formatMoney(kpis.netCashFlow), bold: true }],
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Financial Management, P&L & Cash Flow</h1>
          <p className="text-xs text-slate-500">Strict separation of Invoiced Revenue (Accrual) vs Actual Cash Collected (Cash Basis).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={printPnL} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold bg-white dark:bg-navy-900">
            <Printer className="w-3.5 h-3.5" /> P&L Statement
          </button>
          <button onClick={printCashFlow} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold bg-white dark:bg-navy-900">
            <Printer className="w-3.5 h-3.5" /> Cash Flow
          </button>
          <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Log Expense
          </button>
        </div>
      </div>

      {/* Financial KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
        {[
          { label: 'Invoiced Revenue (Accrual)', value: formatMoney(kpis.invoicedRevenue) },
          { label: 'Actual Cash Collected', value: formatMoney(kpis.cashCollected) },
          { label: 'Total Expenses', value: formatMoney(kpis.totalExpenses) },
          { label: 'Remaining Cash (Cash − Exp)', value: formatMoney(kpis.remainingCash ?? (kpis.cashCollected - kpis.totalExpenses)) },
          { label: 'Net Profit (Margin ' + kpis.profitMargin + '%)', value: formatMoney(kpis.netProfit) },
          { label: 'Accounts Receivable', value: formatMoney(kpis.accountsReceivable) },
          { label: 'Accounts Payable', value: formatMoney(kpis.accountsPayable) },
          { label: 'MRR / ARR', value: `${formatMoney(kpis.mrr)} / ${formatMoney(kpis.arr)}` },
          { label: 'Net GST Payable', value: formatMoney(gstSummary.netGstPayable) },
        ].map((item) => (
          <div key={item.label} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-4">
            <p className="text-slate-400">{item.label}</p>
            <p className="text-lg font-bold mt-1">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Monthly Accrual vs Cash vs Expense Chart */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
        <h3 className="text-sm font-semibold mb-4">Monthly Invoiced Revenue vs Cash Collected vs Expenses</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={monthlySeries}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="invoicedRevenue" name="Invoiced Revenue" fill="#2563EB" />
            <Bar dataKey="cashCollected" name="Cash Collected" fill="#10B981" />
            <Bar dataKey="expenses" name="Expenses" fill="#F43F5E" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* GST Summary & Receivables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-2">
          <h3 className="text-sm font-semibold mb-2">GST Summary</h3>
          <div className="flex justify-between py-1 border-b border-slate-100 dark:border-navy-800"><span>Output CGST</span><span className="font-semibold">{formatMoney(gstSummary.outputCgst)}</span></div>
          <div className="flex justify-between py-1 border-b border-slate-100 dark:border-navy-800"><span>Output SGST</span><span className="font-semibold">{formatMoney(gstSummary.outputSgst)}</span></div>
          <div className="flex justify-between py-1 border-b border-slate-100 dark:border-navy-800"><span>Output IGST</span><span className="font-semibold">{formatMoney(gstSummary.outputIgst)}</span></div>
          <div className="flex justify-between py-1 border-b border-slate-100 dark:border-navy-800"><span>Input GST Credit (Expenses)</span><span className="font-semibold text-emerald-600">- {formatMoney(gstSummary.inputGstCredit)}</span></div>
          <div className="flex justify-between pt-2 font-bold text-sm"><span>Net GST Payable</span><span>{formatMoney(gstSummary.netGstPayable)}</span></div>
        </div>

        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-2">
          <h3 className="text-sm font-semibold mb-2">Outstanding Receivables ({receivables.length})</h3>
          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {receivables.map((r: any) => (
              <div key={r.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-navy-800">
                <span>{r.companyName} ({r.invoiceNumber})</span>
                <span className={`font-bold ${r.isOverdue ? 'text-red-600' : 'text-amber-600'}`}>{formatMoney(r.balanceAmount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Expense Ledger */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
        <div className="p-4 border-b border-slate-200 dark:border-navy-700 flex justify-between items-center">
          <h3 className="text-sm font-semibold">Expense Transactions</h3>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-navy-950/60 text-slate-500 uppercase border-b border-slate-200 dark:border-navy-700">
            <tr>
              <th className="px-4 py-3">Code</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Title & Vendor</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
            {expenses.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3 font-mono font-semibold text-brand-600">{e.expenseCode}</td>
                <td className="px-4 py-3">{new Date(e.expenseDate).toLocaleDateString('en-IN')}</td>
                <td className="px-4 py-3">{e.category.replace(/_/g, ' ')}</td>
                <td className="px-4 py-3 font-medium">{e.title} {e.vendorName ? `(${e.vendorName})` : ''}</td>
                <td className="px-4 py-3 text-right font-bold text-rose-600">{formatMoney(e.totalAmount)}</td>
                <td className="px-4 py-3 text-right space-x-1">
                  <button
                    onClick={() => {
                      setEditingExpenseId(e.id);
                      setForm({
                        category: e.category,
                        title: e.title,
                        amount: e.amount,
                        gstAmount: e.gstAmount,
                        paymentMode: e.paymentMode,
                        vendorName: e.vendorName || '',
                        expenseDate: new Date(e.expenseDate).toISOString().slice(0, 10),
                      });
                      setModalOpen(true);
                    }}
                    className="p-1 text-slate-600 hover:text-brand-600"
                    title="Edit Expense"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={async () => { await apiRequest(`/finance/expenses/${e.id}`, { method: 'DELETE' }); notify('Expense moved to trash', 'info'); load(); }} className="p-1 text-red-500" title="Delete Expense">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} onClose={() => { setModalOpen(false); setEditingExpenseId(null); }} title={editingExpenseId ? 'Edit Business Expense' : 'Record Business Expense'}>
        <form onSubmit={handleCreateExpense} className="space-y-3 text-xs">
          <SearchableSelect
            label="Expense Category"
            required
            value={form.category}
            onChange={(v) => setForm({ ...form, category: v })}
            options={EXPENSE_CATS.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
          />
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Expense Title *</label>
            <input required placeholder="e.g. AWS Cloud Server" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Base Amount (₹) *</label>
              <input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">GST Amount (₹)</label>
              <input type="number" step="0.01" value={form.gstAmount} onChange={(e) => setForm({ ...form, gstAmount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Expense Date</label>
              <input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Vendor / Payee Name</label>
              <input placeholder="Vendor Name" value={form.vendorName} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Payment Mode</label>
              <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['BANK_TRANSFER', 'UPI', 'CASH', 'NEFT', 'IMPS', 'CHEQUE'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setModalOpen(false); setEditingExpenseId(null); }} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingExpenseId ? 'Update Expense' : 'Save Expense'}</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

