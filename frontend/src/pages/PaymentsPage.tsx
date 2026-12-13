import React, { useEffect, useState } from 'react';
import { Plus, Printer, BookOpen, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function PaymentsPage() {
  const { formatMoney, notify } = useApp();
  const [payments, setPayments] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [ledger, setLedger] = useState<any | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const [form, setForm] = useState({
    clientId: '',
    invoiceId: '',
    amount: 0,
    paymentMode: 'UPI',
    referenceNumber: '',
    notes: '',
    isRefund: false,
  });

  const load = () => {
    apiRequest<any[]>('/payments').then(setPayments);
    apiRequest<any[]>('/invoices').then(setInvoices).catch(() => {});
  };

  useEffect(() => {
    load();
    apiRequest<{ items: any[] }>('/clients').then((r) => {
      setClients(r.items);
      if (r.items.length > 0) setSelectedClientId(r.items[0].id);
    });
  }, []);

  useEffect(() => {
    if (selectedClientId) {
      apiRequest(`/payments/ledger/${selectedClientId}`).then(setLedger).catch(() => {});
    }
  }, [selectedClientId, payments.length]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/payments', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount),
          invoiceId: form.invoiceId || null,
        }),
      });
      notify('Payment recorded');
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record payment', 'error');
    }
  };

  const clientInvoices = invoices.filter(
    (inv) => inv.clientId === form.clientId && inv.balanceAmount > 0 && inv.status !== 'CANCELLED'
  );

  const columns: ColumnDef<any>[] = [
    { key: 'rec', header: 'Receipt #', render: (r) => <span className="font-mono text-xs font-semibold text-brand-600">{r.receiptNumber}</span>, csvValue: (r) => r.receiptNumber },
    { key: 'date', header: 'Date', render: (r) => <span className="text-xs">{new Date(r.paymentDate).toLocaleDateString('en-IN')}</span> },
    { key: 'client', header: 'Client', render: (r) => <span>{r.client?.companyName}</span>, csvValue: (r) => r.client?.companyName },
    { key: 'inv', header: 'Invoice', render: (r) => <span className="text-xs font-mono">{r.invoice?.invoiceNumber || 'On Account'}</span> },
    { key: 'mode', header: 'Mode', render: (r) => <span className="text-xs font-medium">{r.paymentMode.replace(/_/g, ' ')}</span> },
    { key: 'amt', header: 'Amount', align: 'right', render: (r) => <span className={`font-bold ${r.isRefund ? 'text-red-600' : 'text-emerald-600'}`}>{r.isRefund ? '- ' : ''}{formatMoney(r.amount)}</span>, csvValue: (r) => r.amount },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Payments & Customer Ledger</h1>
          <p className="text-xs text-slate-500">Cash, UPI, NEFT/IMPS, Cheque & partial receipts with live Debit/Credit/Balance ledger.</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
          <Plus className="w-4 h-4" /> Record Payment
        </button>
      </div>

      <DataTable
        data={payments}
        columns={columns}
        searchFilter={(r, q) =>
          r.receiptNumber.toLowerCase().includes(q) ||
          (r.client?.companyName || '').toLowerCase().includes(q)
        }
        exportFilename="omniverse-payments"
        actions={(r) => (
          <div className="inline-flex items-center gap-1">
            <button
              onClick={() =>
                setPrintDoc({
                  docTitle: r.isRefund ? 'REFUND VOUCHER' : 'PAYMENT RECEIPT',
                  docNumber: r.receiptNumber,
                  docDate: new Date(r.paymentDate).toLocaleDateString('en-IN'),
                  client: r.client,
                  columns: [{ header: 'Description' }, { header: 'Mode' }, { header: 'Reference' }, { header: 'Amount', align: 'right' }],
                  rows: [[
                    r.invoice ? `Payment towards Invoice ${r.invoice.invoiceNumber}` : 'On-Account Payment',
                    r.paymentMode,
                    r.referenceNumber || '-',
                    formatMoney(r.amount),
                  ]],
                  totals: [{ label: 'Total Received', value: formatMoney(r.amount), bold: true }],
                  notes: r.notes,
                })
              }
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <Printer className="w-4 h-4 text-brand-600" />
            </button>
            <button
              onClick={async () => {
                if (!confirm(`Delete payment ${r.receiptNumber}? Invoice balance will recalculate automatically.`)) return;
                await apiRequest(`/payments/${r.id}`, { method: 'DELETE' });
                notify('Payment deleted & invoice balance updated', 'info');
                load();
              }}
              title="Delete Payment"
              className="p-1.5 rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      {/* Customer Ledger */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-brand-600" />
            <h2 className="text-base font-bold">Customer Account Ledger</h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            >
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} ({c.clientCode})</option>)}
            </select>
            {ledger && (
              <button
                onClick={() =>
                  setPrintDoc({
                    docTitle: 'CUSTOMER LEDGER STATEMENT',
                    docNumber: ledger.client.clientCode,
                    docDate: new Date().toLocaleDateString('en-IN'),
                    client: ledger.client,
                    columns: [{ header: 'Date' }, { header: 'Description' }, { header: 'Debit', align: 'right' }, { header: 'Credit', align: 'right' }, { header: 'Balance', align: 'right' }],
                    rows: ledger.entries.map((e: any) => [
                      new Date(e.date).toLocaleDateString('en-IN'),
                      e.description,
                      e.debit > 0 ? formatMoney(e.debit) : '-',
                      e.credit > 0 ? formatMoney(e.credit) : '-',
                      formatMoney(e.balance),
                    ]),
                    totals: [
                      { label: 'Total Invoiced (Debit)', value: formatMoney(ledger.summary.totalDebit) },
                      { label: 'Total Paid (Credit)', value: formatMoney(ledger.summary.totalCredit) },
                      { label: 'Closing Receivable Balance', value: formatMoney(ledger.summary.closingBalance), bold: true },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" /> Print Ledger
              </button>
            )}
          </div>
        </div>

        {ledger && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Debit</th>
                  <th className="px-4 py-2.5 text-right">Credit</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {ledger.entries.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-400">No ledger entries for this customer.</td></tr>
                ) : (
                  ledger.entries.map((e: any) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5">{new Date(e.date).toLocaleDateString('en-IN')}</td>
                      <td className="px-4 py-2.5 font-medium">{e.description}</td>
                      <td className="px-4 py-2.5 text-right">{e.debit > 0 ? formatMoney(e.debit) : '-'}</td>
                      <td className="px-4 py-2.5 text-right text-emerald-600">{e.credit > 0 ? formatMoney(e.credit) : '-'}</td>
                      <td className="px-4 py-2.5 text-right font-bold">{formatMoney(e.balance)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Customer Payment">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value, invoiceId: '' })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
            <option value="">Select Client *</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
          <select value={form.invoiceId} onChange={(e) => {
            const inv = clientInvoices.find((i) => i.id === e.target.value);
            setForm({ ...form, invoiceId: e.target.value, amount: inv?.balanceAmount || form.amount });
          }} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
            <option value="">On Account / Advance (No Invoice)</option>
            {clientInvoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} — Bal: {formatMoney(i.balanceAmount)}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" step="0.01" required placeholder="Amount *" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['UPI', 'CASH', 'BANK_TRANSFER', 'NEFT', 'IMPS', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <input placeholder="UTR / Reference Number" value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.isRefund} onChange={(e) => setForm({ ...form, isRefund: e.target.checked })} /> This is a refund</label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Save Payment</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

