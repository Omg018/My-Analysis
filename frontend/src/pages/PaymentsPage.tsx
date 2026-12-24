import React, { useEffect, useState } from 'react';
import { Plus, Printer, BookOpen, Trash2, Pencil } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp, buildDateQueryParams } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function PaymentsPage() {
  const { dateFilter, formatMoney, notify } = useApp();
  const [payments, setPayments] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [ledger, setLedger] = useState<any | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editModal, setEditModal] = useState<any | null>(null);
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

  const [editForm, setEditForm] = useState({
    amount: 0,
    paymentMode: 'UPI',
    referenceNumber: '',
    paymentDate: '',
    notes: '',
    isRefund: false,
  });

  const load = () => {
    const qs = buildDateQueryParams(dateFilter).toString();
    apiRequest<any[]>(`/payments${qs ? `?${qs}` : ''}`).then(setPayments);
    apiRequest<any[]>('/invoices').then(setInvoices).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  useEffect(() => {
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

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      await apiRequest(`/payments/${editModal.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editForm,
          amount: Number(editForm.amount),
        }),
      });
      notify('Payment updated & invoice balance recalculated');
      setEditModal(null);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update payment', 'error');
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
              onClick={() => {
                setEditForm({
                  amount: r.amount,
                  paymentMode: r.paymentMode,
                  referenceNumber: r.referenceNumber || '',
                  paymentDate: r.paymentDate ? new Date(r.paymentDate).toISOString().slice(0, 10) : '',
                  notes: r.notes || '',
                  isRefund: Boolean(r.isRefund),
                });
                setEditModal(r);
              }}
              title="Edit Payment"
              className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <Pencil className="w-4 h-4" />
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
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-64">
              <SearchableSelect
                label="Select Client Ledger"
                value={selectedClientId}
                onChange={setSelectedClientId}
                options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: c.clientCode }))}
                placeholder="Search client..."
              />
            </div>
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
          <SearchableSelect
            label="Client"
            required
            value={form.clientId}
            onChange={(val) => setForm({ ...form, clientId: val, invoiceId: '' })}
            options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: c.clientCode }))}
            placeholder="Search client..."
          />
          <SearchableSelect
            label="Linked Invoice"
            value={form.invoiceId}
            onChange={(val) => {
              const inv = clientInvoices.find((i) => i.id === val);
              setForm({ ...form, invoiceId: val, amount: inv?.balanceAmount || form.amount });
            }}
            options={clientInvoices.map((i) => ({ value: i.id, label: i.invoiceNumber, subLabel: `Bal: ${formatMoney(i.balanceAmount)}` }))}
            emptyOptionLabel="On Account / Advance (No Invoice)"
            placeholder="Search invoice..."
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Amount *</label>
              <input type="number" step="0.01" required placeholder="0.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Mode</label>
              <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['UPI', 'CASH', 'BANK_TRANSFER', 'NEFT', 'IMPS', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">UTR / Reference Number</label>
            <input placeholder="UTR / Reference Number" value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <input placeholder="Optional notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.isRefund} onChange={(e) => setForm({ ...form, isRefund: e.target.checked })} /> This is a refund</label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Save Payment</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editModal} onClose={() => setEditModal(null)} title={`Edit Payment ${editModal?.receiptNumber || ''}`}>
        <form onSubmit={handleEdit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Amount *</label>
              <input type="number" step="0.01" required value={editForm.amount} onChange={(e) => setEditForm({ ...editForm, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Mode</label>
              <select value={editForm.paymentMode} onChange={(e) => setEditForm({ ...editForm, paymentMode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['UPI', 'CASH', 'BANK_TRANSFER', 'NEFT', 'IMPS', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Payment Date</label>
              <input type="date" value={editForm.paymentDate} onChange={(e) => setEditForm({ ...editForm, paymentDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">UTR / Reference Number</label>
              <input value={editForm.referenceNumber} onChange={(e) => setEditForm({ ...editForm, referenceNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={editForm.isRefund} onChange={(e) => setEditForm({ ...editForm, isRefund: e.target.checked })} /> This is a refund</label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Update Payment</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

