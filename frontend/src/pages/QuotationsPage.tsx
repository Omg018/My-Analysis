import React, { useEffect, useState } from 'react';
import { Plus, ArrowRightCircle, Printer, Trash2, Pencil } from 'lucide-react';
import { apiRequest } from '../api/client';
import { buildDateQueryParams, useApp } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function QuotationsPage() {
  const { formatMoney, notify, settings, dateFilter } = useApp();
  const [quotes, setQuotes] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const emptyForm = () => ({
    clientId: '',
    expiryDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    status: 'DRAFT',
    currency: 'INR',
    isInterState: false,
    discountReason: '',
    discountApprovedBy: '',
    notes: '',
    items: [
      { productId: '', itemName: '', planName: 'STANDARD', quantity: 1, unitPrice: 0, discountAmount: 0, gstRate: 18 },
    ],
  });

  const [form, setForm] = useState(emptyForm);

  const load = () => {
    const params = buildDateQueryParams(dateFilter);
    apiRequest<any[]>(`/quotations?${params.toString()}`).then(setQuotes);
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  useEffect(() => {
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/products').then(setProducts).catch(() => {});
  }, []);

  const addLine = () =>
    setForm((f) => ({
      ...f,
      items: [...f.items, { productId: '', itemName: '', planName: 'STANDARD', quantity: 1, unitPrice: 0, discountAmount: 0, gstRate: 18 }],
    }));

  const updateLine = (idx: number, patch: Record<string, unknown>) => {
    setForm((f) => {
      const next = [...f.items];
      next[idx] = { ...next[idx], ...patch };
      return { ...f, items: next };
    });
  };

  const openEdit = (q: any) => {
    setEditingQuoteId(q.id);
    setForm({
      clientId: q.clientId,
      expiryDate: new Date(q.expiryDate).toISOString().slice(0, 10),
      status: q.status,
      currency: q.currency || 'INR',
      isInterState: q.isInterState,
      discountReason: q.discountReason || '',
      discountApprovedBy: q.discountApprovedBy || '',
      notes: q.notes || '',
      items: (q.items || []).map((it: any) => ({
        productId: it.productId || '',
        itemName: it.itemName,
        planName: it.planName || 'STANDARD',
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountAmount: it.discountAmount || 0,
        gstRate: it.gstRate ?? 18,
      })),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        items: form.items.map((it) => ({
          ...it,
          productId: it.productId || null,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          discountAmount: Number(it.discountAmount),
          gstRate: Number(it.gstRate),
        })),
      };
      if (editingQuoteId) {
        await apiRequest(`/quotations/${editingQuoteId}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify('Quotation updated');
      } else {
        await apiRequest('/quotations', { method: 'POST', body: JSON.stringify(payload) });
        notify('Quotation generated');
      }
      setEditingQuoteId(null);
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error saving quotation', 'error');
    }
  };

  const convertToInvoice = async (id: string) => {
    try {
      const inv = await apiRequest<any>(`/quotations/${id}/convert-to-invoice`, {
        method: 'POST',
        body: JSON.stringify({ invoiceType: 'TAX_INVOICE' }),
      });
      notify(`Converted to Invoice ${inv.invoiceNumber}`);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed', 'error');
    }
  };

  const openPrint = (q: any) => {
    setPrintDoc({
      docTitle: 'QUOTATION',
      docNumber: q.quotationNumber,
      docDate: new Date(q.issueDate).toLocaleDateString('en-IN'),
      dueDate: new Date(q.expiryDate).toLocaleDateString('en-IN'),
      client: q.client,
      columns: [
        { header: 'Item & Plan' },
        { header: 'Qty', align: 'right' },
        { header: 'Unit Price', align: 'right' },
        { header: 'Discount', align: 'right' },
        { header: 'Taxable', align: 'right' },
        { header: 'GST', align: 'right' },
        { header: 'Total', align: 'right' },
      ],
      rows: q.items.map((it: any) => [
        `${it.itemName}${it.planName ? ` (${it.planName})` : ''}`,
        it.quantity,
        formatMoney(it.unitPrice, q.currency),
        formatMoney(it.discountAmount, q.currency),
        formatMoney(it.taxableAmount, q.currency),
        `${it.gstRate}%`,
        formatMoney(it.totalAmount, q.currency),
      ]),
      totals: [
        { label: 'Subtotal', value: formatMoney(q.subtotal, q.currency) },
        { label: 'Discount', value: `- ${formatMoney(q.discountTotal, q.currency)}` },
        ...(q.isInterState
          ? [{ label: 'IGST', value: formatMoney(q.igstTotal, q.currency) }]
          : [
              { label: 'CGST', value: formatMoney(q.cgstTotal, q.currency) },
              { label: 'SGST', value: formatMoney(q.sgstTotal, q.currency) },
            ]),
        { label: 'Grand Total', value: formatMoney(q.totalAmount, q.currency), bold: true },
      ],
      payableAmount: Number(q.totalAmount) || 0,
      notes: q.notes,
      terms: q.termsAndConditions || settings?.defaultTermsConditions,
      pdfDownloadUrl: `/system/pdf/quotation/${q.id}`,
    });
  };

  const columns: ColumnDef<any>[] = [
    { key: 'num', header: 'Quotation #', render: (r) => <span className="font-mono font-semibold text-brand-600">{r.quotationNumber}</span>, csvValue: (r) => r.quotationNumber },
    { key: 'client', header: 'Client', render: (r) => <span>{r.client?.companyName}</span>, csvValue: (r) => r.client?.companyName },
    { key: 'date', header: 'Date / Expiry', render: (r) => <span className="text-xs">{new Date(r.issueDate).toLocaleDateString('en-IN')} → {new Date(r.expiryDate).toLocaleDateString('en-IN')}</span> },
    { key: 'total', header: 'Total Amount', align: 'right', render: (r) => <span className="font-bold">{formatMoney(r.totalAmount, r.currency)}</span>, sortValue: (r) => r.totalAmount, csvValue: (r) => r.totalAmount },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} />, csvValue: (r) => r.status },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Quotations</h1>
          <p className="text-xs text-slate-500">Multi-product GST quotations with editing, 1-click Invoice conversion & A4 printing.</p>
        </div>
        <button
          onClick={() => {
            setEditingQuoteId(null);
            setForm(emptyForm());
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold"
        >
          <Plus className="w-4 h-4" /> Create Quotation
        </button>
      </div>

      <DataTable
        data={quotes}
        columns={columns}
        searchFilter={(r, q) =>
          r.quotationNumber.toLowerCase().includes(q) ||
          (r.client?.companyName || '').toLowerCase().includes(q)
        }
        exportFilename="omniverse-quotations"
        actions={(r) => (
          <div className="inline-flex items-center gap-1">
            {r.status !== 'CONVERTED' && (
              <button
                onClick={() => convertToInvoice(r.id)}
                title="Convert to Tax Invoice"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
              >
                <ArrowRightCircle className="w-3.5 h-3.5" /> Invoice
              </button>
            )}
            <button onClick={() => openEdit(r)} title="Edit Quotation" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-600">
              <Pencil className="w-4 h-4" />
            </button>
            <button onClick={() => openPrint(r)} title="Print / PDF / Share" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800">
              <Printer className="w-4 h-4 text-brand-600" />
            </button>
            <button
              onClick={async () => {
                if (!confirm(`Move quotation ${r.quotationNumber} to trash?`)) return;
                await apiRequest(`/quotations/${r.id}`, { method: 'DELETE' });
                notify('Quotation moved to trash', 'info');
                load();
              }}
              className="p-1.5 rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      <Modal open={modalOpen} onClose={() => { setModalOpen(false); setEditingQuoteId(null); }} title={editingQuoteId ? 'Edit Quotation' : 'Create New Quotation'} maxWidth="max-w-4xl">
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <SearchableSelect
                label="Client / Lead"
                required
                value={form.clientId}
                onChange={(cid) => {
                  const c = clients.find((cl) => cl.id === cid);
                  const inter = Boolean(c?.state && settings?.state && c.state.toLowerCase() !== settings.state.toLowerCase());
                  setForm({ ...form, clientId: cid, isInterState: inter });
                }}
                options={clients.map((c) => ({ value: c.id, label: `${c.companyName} (${c.clientCode})`, subLabel: c.city }))}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Valid Until *</label>
              <input type="date" required value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.isInterState} onChange={(e) => setForm({ ...form, isInterState: e.target.checked })} />
            <span>Inter-State Supply (Apply IGST instead of CGST + SGST)</span>
          </label>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-semibold">Line Items</span>
              <button type="button" onClick={addLine} className="text-brand-600 font-semibold">+ Add Product / Service</button>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-slate-50 dark:bg-navy-950/60 p-2.5 rounded-lg">
                <div className="col-span-3">
                  <SearchableSelect
                    label="Catalog Product"
                    value={it.productId}
                    emptyOptionLabel="Custom Item"
                    onChange={(pid) => {
                      const prod = products.find((p) => p.id === pid);
                      updateLine(idx, {
                        productId: pid,
                        itemName: prod?.name || it.itemName,
                        unitPrice: prod?.basePrice || it.unitPrice,
                        gstRate: prod?.gstRate ?? 18,
                      });
                    }}
                    options={products.map((p) => ({ value: p.id, label: p.name }))}
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Item Name *</label>
                  <input required value={it.itemName} onChange={(e) => updateLine(idx, { itemName: e.target.value })} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900" />
                </div>
                <div className="col-span-1">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Qty</label>
                  <input type="number" min="1" value={it.quantity} onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900" />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Unit Price</label>
                  <input type="number" min="0" value={it.unitPrice} onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900" />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Discount (₹)</label>
                  <input type="number" min="0" value={it.discountAmount} onChange={(e) => updateLine(idx, { discountAmount: Number(e.target.value) })} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900" />
                </div>
                <div className="col-span-1">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">GST%</label>
                  <input type="number" min="0" value={it.gstRate} onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) })} className="w-full px-2 py-2 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900" />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Discount Reason</label>
              <input value={form.discountReason} onChange={(e) => setForm({ ...form, discountReason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Discount Approved By</label>
              <input value={form.discountApprovedBy} onChange={(e) => setForm({ ...form, discountApprovedBy: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingQuoteId ? 'Save Changes' : 'Generate Quotation'}</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
