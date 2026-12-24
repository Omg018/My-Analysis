import React, { useEffect, useState } from 'react';
import { Plus, Printer, Ban, CreditCard, AlertTriangle, Pencil, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { useApp, buildDateQueryParams } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function InvoicesPage() {
  const { dateFilter, formatMoney, notify, settings } = useApp();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [creditOverview, setCreditOverview] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [payModal, setPayModal] = useState<any | null>(null);
  const [editModal, setEditModal] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({ dueDate: '', notes: '', invoiceType: 'TAX_INVOICE' });
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);
  const [creditWarning, setCreditWarning] = useState<string | null>(null);

  const [form, setForm] = useState({
    invoiceType: 'TAX_INVOICE',
    revenueCategory: 'SOFTWARE_SALES',
    clientId: '',
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    currency: 'INR',
    isInterState: false,
    allowCreditLimitOverride: false,
    items: [{ productId: '', itemName: '', quantity: 1, unitPrice: 0, discountAmount: 0, gstRate: 18 }],
  });

  const [payForm, setPayForm] = useState({ amount: 0, paymentMode: 'UPI', referenceNumber: '' });

  const load = () => {
    const qs = buildDateQueryParams(dateFilter).toString();
    apiRequest<any[]>(`/invoices${qs ? `?${qs}` : ''}`).then(setInvoices);
    apiRequest<any[]>('/invoices/credit/overview').then(setCreditOverview).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  useEffect(() => {
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/products').then(setProducts).catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent, override = false) => {
    e.preventDefault();
    setCreditWarning(null);
    try {
      await apiRequest('/invoices', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          allowCreditLimitOverride: override || form.allowCreditLimitOverride,
          items: form.items.map((it) => ({
            ...it,
            productId: it.productId || null,
            quantity: Number(it.quantity),
            unitPrice: Number(it.unitPrice),
            discountAmount: Number(it.discountAmount),
            gstRate: Number(it.gstRate),
          })),
        }),
      });
      notify('Invoice created');
      setModalOpen(false);
      load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setCreditWarning(err.message);
      } else {
        notify(err instanceof Error ? err.message : 'Failed to create invoice', 'error');
      }
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      await apiRequest('/payments', {
        method: 'POST',
        body: JSON.stringify({
          clientId: payModal.clientId,
          invoiceId: payModal.id,
          amount: Number(payForm.amount),
          paymentMode: payForm.paymentMode,
          referenceNumber: payForm.referenceNumber,
        }),
      });
      notify('Payment recorded and balance updated');
      setPayModal(null);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment error', 'error');
    }
  };

  const handleCancel = async (inv: any) => {
    const reason = prompt(`Cancel Invoice ${inv.invoiceNumber}? Enter audit reason:`);
    if (!reason) return;
    await apiRequest(`/invoices/${inv.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    notify('Invoice cancelled (retained in audit history)', 'info');
    load();
  };

  const openPrint = (inv: any) => {
    setPrintDoc({
      docTitle: inv.invoiceType.replace(/_/g, ' '),
      docNumber: inv.invoiceNumber,
      docDate: new Date(inv.issueDate).toLocaleDateString('en-IN'),
      dueDate: new Date(inv.dueDate).toLocaleDateString('en-IN'),
      client: inv.client,
      columns: [
        { header: 'Item' },
        { header: 'Qty', align: 'right' },
        { header: 'Rate', align: 'right' },
        { header: 'Taxable', align: 'right' },
        { header: 'GST', align: 'right' },
        { header: 'Total', align: 'right' },
      ],
      rows: inv.items.map((it: any) => [
        it.itemName,
        it.quantity,
        formatMoney(it.unitPrice, inv.currency),
        formatMoney(it.taxableAmount, inv.currency),
        `${it.gstRate}%`,
        formatMoney(it.totalAmount, inv.currency),
      ]),
      totals: [
        { label: 'Taxable Value', value: formatMoney(inv.taxableAmount, inv.currency) },
        ...(inv.isInterState
          ? [{ label: 'IGST', value: formatMoney(inv.igstTotal, inv.currency) }]
          : [
              { label: 'CGST', value: formatMoney(inv.cgstTotal, inv.currency) },
              { label: 'SGST', value: formatMoney(inv.sgstTotal, inv.currency) },
            ]),
        { label: 'Total Amount', value: formatMoney(inv.totalAmount, inv.currency), bold: true },
        { label: 'Paid', value: formatMoney(inv.paidAmount, inv.currency) },
        { label: 'Balance Due', value: formatMoney(inv.balanceAmount, inv.currency), bold: true },
      ],
      payableAmount:
        Number(inv.balanceAmount) > 0
          ? Number(inv.balanceAmount)
          : Number(inv.totalAmount) || 0,
      notes: inv.notes,
      terms: settings?.defaultTermsConditions,
      pdfDownloadUrl: `/system/pdf/invoice/${inv.id}`,
    });
  };

  const columns: ColumnDef<any>[] = [
    { key: 'num', header: 'Invoice #', render: (r) => <span className="font-mono font-semibold text-brand-600">{r.invoiceNumber}</span>, csvValue: (r) => r.invoiceNumber },
    { key: 'type', header: 'Type', render: (r) => <span className="text-xs">{r.invoiceType.replace(/_/g, ' ')}</span>, csvValue: (r) => r.invoiceType },
    { key: 'client', header: 'Client', render: (r) => <span>{r.client?.companyName}</span>, csvValue: (r) => r.client?.companyName },
    { key: 'total', header: 'Total', align: 'right', render: (r) => <span className="font-semibold">{formatMoney(r.totalAmount, r.currency)}</span>, csvValue: (r) => r.totalAmount },
    { key: 'balance', header: 'Balance', align: 'right', render: (r) => <span className={`font-bold ${r.balanceAmount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{formatMoney(r.balanceAmount, r.currency)}</span>, csvValue: (r) => r.balanceAmount },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.isOverdue ? 'OVERDUE' : r.status} />, csvValue: (r) => r.status },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Billing, Invoices & Credit Control</h1>
          <p className="text-xs text-slate-500">Tax/Proforma/Advance/Credit Note invoicing with GST split & credit limit warnings.</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
          <Plus className="w-4 h-4" /> Create Invoice
        </button>
      </div>

      {/* Credit Limit Warnings Banner */}
      {creditOverview.some((c) => c.overLimit) && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 flex items-center gap-3 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <div>
            <span className="font-bold">Credit Limit Alert: </span>
            {creditOverview.filter((c) => c.overLimit).map((c) => `${c.companyName} (Used: ${formatMoney(c.outstandingAmount)} / Limit: ${formatMoney(c.creditLimit)})`).join(', ')}
          </div>
        </div>
      )}

      <DataTable
        data={invoices}
        columns={columns}
        searchFilter={(r, q) =>
          r.invoiceNumber.toLowerCase().includes(q) ||
          (r.client?.companyName || '').toLowerCase().includes(q)
        }
        exportFilename="omniverse-invoices"
        actions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            {r.balanceAmount > 0 && r.status !== 'CANCELLED' && (
              <button
                onClick={() => {
                  setPayModal(r);
                  setPayForm({ amount: r.balanceAmount, paymentMode: 'UPI', referenceNumber: '' });
                }}
                title="Record Payment"
                className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
              >
                <CreditCard className="w-4 h-4" />
              </button>
            )}
            <button onClick={() => openPrint(r)} title="Print / PDF" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800">
              <Printer className="w-4 h-4 text-brand-600" />
            </button>
            {r.status !== 'CANCELLED' && (
              <button
                onClick={() => {
                  setEditModal(r);
                  setEditForm({
                    dueDate: new Date(r.dueDate).toISOString().slice(0, 10),
                    notes: r.notes || '',
                    invoiceType: r.invoiceType,
                  });
                }}
                title="Edit Invoice"
                className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-navy-800"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {r.status !== 'CANCELLED' && (
              <button onClick={() => handleCancel(r)} title="Cancel Invoice" className="p-1.5 rounded text-amber-600 hover:bg-amber-50">
                <Ban className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={async () => {
                if (!confirm(`Move invoice ${r.invoiceNumber} to trash?`)) return;
                await apiRequest(`/invoices/${r.id}`, { method: 'DELETE' });
                notify('Invoice moved to trash', 'info');
                load();
              }}
              title="Delete Invoice"
              className="p-1.5 rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      {/* Create Invoice Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Invoice" maxWidth="max-w-3xl">
        <form onSubmit={(e) => handleCreate(e, false)} className="space-y-4 text-xs">
          {creditWarning && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>{creditWarning}</span>
              <button type="button" onClick={(e) => handleCreate(e, true)} className="px-3 py-1 rounded bg-amber-600 text-white font-semibold shrink-0">
                Override & Issue
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Invoice Type</label>
              <select value={form.invoiceType} onChange={(e) => setForm({ ...form, invoiceType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['TAX_INVOICE', 'PROFORMA', 'ADVANCE', 'FINAL', 'CREDIT_NOTE', 'DEBIT_NOTE', 'RECURRING'].map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Revenue Category</label>
              <select value={form.revenueCategory} onChange={(e) => setForm({ ...form, revenueCategory: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['SOFTWARE_SALES', 'WEBSITE_DEVELOPMENT', 'APPLICATION_DEVELOPMENT', 'CUSTOM_DEVELOPMENT', 'HOSTING_REVENUE', 'MAINTENANCE_REVENUE', 'RENEWAL_REVENUE', 'OTHER_REVENUE'].map((c) => (
                  <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <SearchableSelect
              label="Client"
              required
              value={form.clientId}
              onChange={(val) => setForm({ ...form, clientId: val })}
              options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: `${c.clientCode} • ${c.city || ''}` }))}
              placeholder="Search & select client..."
            />
            <div>
              <label className="block font-medium mb-1">Due Date *</label>
              <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>

          <div className="space-y-2">
            {form.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-3">
                  <SearchableSelect
                    label="Catalog Product"
                    value={it.productId}
                    onChange={(val) => {
                      const p = products.find((pr) => pr.id === val);
                      const next = [...form.items];
                      next[idx] = { ...next[idx], productId: val, itemName: p?.name || '', unitPrice: p?.basePrice || 0, gstRate: p?.gstRate ?? 18 };
                      setForm({ ...form, items: next });
                    }}
                    options={products.map((p) => ({ value: p.id, label: p.name, subLabel: formatMoney(p.basePrice) }))}
                    emptyOptionLabel="Custom Item"
                    placeholder="Pick item..."
                  />
                </div>
                <div className="col-span-4">
                  <label className="block font-medium mb-1">Item Name *</label>
                  <input required placeholder="Item Name" value={it.itemName} onChange={(e) => {
                    const next = [...form.items]; next[idx].itemName = e.target.value; setForm({ ...form, items: next });
                  }} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <div className="col-span-1">
                  <label className="block font-medium mb-1">Qty</label>
                  <input type="number" min="1" value={it.quantity} onChange={(e) => {
                    const next = [...form.items]; next[idx].quantity = Number(e.target.value); setForm({ ...form, items: next });
                  }} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium mb-1">Unit Price</label>
                  <input type="number" min="0" value={it.unitPrice} onChange={(e) => {
                    const next = [...form.items]; next[idx].unitPrice = Number(e.target.value); setForm({ ...form, items: next });
                  }} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium mb-1">GST %</label>
                  <input type="number" min="0" value={it.gstRate} onChange={(e) => {
                    const next = [...form.items]; next[idx].gstRate = Number(e.target.value); setForm({ ...form, items: next });
                  }} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold">Issue Invoice</button>
          </div>
        </form>
      </Modal>

      {/* Quick Payment Modal */}
      <Modal open={!!payModal} onClose={() => setPayModal(null)} title={`Record Payment for ${payModal?.invoiceNumber || ''}`}>
        <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
          <p className="text-slate-500">Outstanding Balance: <span className="font-bold text-slate-900 dark:text-white">{formatMoney(payModal?.balanceAmount)}</span></p>
          <div>
            <label className="block font-medium mb-1">Amount *</label>
            <input type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Payment Mode</label>
            <select value={payForm.paymentMode} onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['UPI', 'CASH', 'BANK_TRANSFER', 'NEFT', 'IMPS', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Transaction / UTR / Cheque Ref</label>
            <input placeholder="Transaction / UTR / Cheque Ref" value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Save Receipt</button>
          </div>
        </form>
      </Modal>

      {/* Edit Invoice Modal */}
      <Modal open={!!editModal} onClose={() => setEditModal(null)} title={`Edit Invoice ${editModal?.invoiceNumber || ''}`}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest(`/invoices/${editModal.id}`, {
              method: 'PUT',
              body: JSON.stringify(editForm),
            });
            notify('Invoice updated');
            setEditModal(null);
            load();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Invoice Type</label>
            <select value={editForm.invoiceType} onChange={(e) => setEditForm({ ...editForm, invoiceType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['TAX_INVOICE', 'PROFORMA', 'ADVANCE', 'FINAL', 'CREDIT_NOTE', 'DEBIT_NOTE', 'RECURRING'].map((t) => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Due Date</label>
            <input type="date" required value={editForm.dueDate} onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <textarea rows={3} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Save Changes</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

