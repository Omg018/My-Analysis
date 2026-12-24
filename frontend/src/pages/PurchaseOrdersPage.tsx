import React, { useEffect, useState } from 'react';
import { Plus, Printer, Upload, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { buildDateQueryParams, useApp } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function PurchaseOrdersPage() {
  const { formatMoney, notify, dateFilter } = useApp();
  const [pos, setPos] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const emptyPo = () => ({
    customerPoNumber: '',
    clientId: '',
    quotationId: '',
    poDate: new Date().toISOString().slice(0, 10),
    poValidityDate: '',
    poReference: '',
    notes: '',
    items: [{ itemName: 'Software / Development Scope', quantity: 1, unitPrice: 25000, gstRate: 18 }],
  });

  const [form, setForm] = useState(emptyPo);

  const load = () => {
    const params = buildDateQueryParams(dateFilter);
    apiRequest<any[]>(`/purchase-orders?${params.toString()}`).then(setPos);
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  useEffect(() => {
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/quotations').then(setQuotations).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      quotationId: form.quotationId || null,
      poValidityDate: form.poValidityDate || null,
    };
    if (editingPoId) {
      await apiRequest(`/purchase-orders/${editingPoId}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify('Purchase Order updated');
    } else {
      await apiRequest('/purchase-orders', { method: 'POST', body: JSON.stringify(payload) });
      notify('Purchase Order recorded');
    }
    setEditingPoId(null);
    setModalOpen(false);
    load();
  };

  const uploadDoc = async (poId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    await apiRequest(`/purchase-orders/${poId}/document`, { method: 'POST', body: fd });
    notify('PO document uploaded');
    load();
  };

  const columns: ColumnDef<any>[] = [
    { key: 'id', header: 'Internal PO ID', render: (r) => <span className="font-mono text-xs font-semibold text-brand-600">{r.poRecordId}</span>, csvValue: (r) => r.poRecordId },
    { key: 'custPo', header: 'Customer PO #', render: (r) => <span className="font-semibold">{r.customerPoNumber}</span>, csvValue: (r) => r.customerPoNumber },
    { key: 'client', header: 'Customer', render: (r) => <span>{r.client?.companyName}</span>, csvValue: (r) => r.client?.companyName },
    { key: 'amount', header: 'Total Amount', align: 'right', render: (r) => <span className="font-bold">{formatMoney(r.totalAmount)}</span>, csvValue: (r) => r.totalAmount },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <select
          value={r.status}
          onChange={async (e) => {
            await apiRequest(`/purchase-orders/${r.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status: e.target.value }),
            });
            load();
          }}
          className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-navy-700 bg-transparent"
        >
          {['RECEIVED', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'CANCELLED'].map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </select>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Purchase Orders (Customer POs)</h1>
          <p className="text-xs text-slate-500">Customer PO numbers stored separately from internal Omniverse Logix IDs.</p>
        </div>
        <button
          onClick={() => {
            setEditingPoId(null);
            setForm(emptyPo());
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold"
        >
          <Plus className="w-4 h-4" /> Record Customer PO
        </button>
      </div>

      <DataTable
        data={pos}
        columns={columns}
        searchFilter={(r, q) =>
          r.poRecordId.toLowerCase().includes(q) ||
          r.customerPoNumber.toLowerCase().includes(q) ||
          (r.client?.companyName || '').toLowerCase().includes(q)
        }
        exportFilename="omniverse-purchase-orders"
        actions={(r) => (
          <div className="inline-flex items-center gap-1">
            <label title="Upload PO Document" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800 cursor-pointer">
              <Upload className="w-4 h-4 text-slate-500" />
              <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && uploadDoc(r.id, e.target.files[0])} />
            </label>
            <button
              onClick={() => {
                setEditingPoId(r.id);
                setForm({
                  customerPoNumber: r.customerPoNumber,
                  clientId: r.clientId,
                  quotationId: r.quotationId || '',
                  poDate: new Date(r.poDate).toISOString().slice(0, 10),
                  poValidityDate: r.poValidityDate ? new Date(r.poValidityDate).toISOString().slice(0, 10) : '',
                  poReference: r.poReference || '',
                  notes: r.notes || '',
                  items: r.items?.length ? r.items : [{ itemName: 'Scope', quantity: 1, unitPrice: r.poAmount, gstRate: 18 }],
                });
                setModalOpen(true);
              }}
              title="Edit PO"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-600"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={() =>
                setPrintDoc({
                  docTitle: 'PURCHASE ORDER ACKNOWLEDGEMENT',
                  docNumber: `${r.poRecordId} (Cust PO: ${r.customerPoNumber})`,
                  docDate: new Date(r.poDate).toLocaleDateString('en-IN'),
                  client: r.client,
                  columns: [{ header: 'Item' }, { header: 'Qty', align: 'right' }, { header: 'Rate', align: 'right' }, { header: 'GST%', align: 'right' }, { header: 'Total', align: 'right' }],
                  rows: r.items.map((it: any) => [it.itemName, it.quantity, formatMoney(it.unitPrice), `${it.gstRate}%`, formatMoney(it.totalAmount)]),
                  totals: [
                    { label: 'PO Amount', value: formatMoney(r.poAmount) },
                    { label: 'GST', value: formatMoney(r.gstAmount) },
                    { label: 'Total PO Value', value: formatMoney(r.totalAmount), bold: true },
                  ],
                  payableAmount: Number(r.totalAmount) || 0,
                  notes: r.notes,
                })
              }
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <Printer className="w-4 h-4 text-brand-600" />
            </button>
            <button
              onClick={async () => {
                if (!confirm(`Delete PO ${r.poRecordId}?`)) return;
                await apiRequest(`/purchase-orders/${r.id}`, { method: 'DELETE' });
                notify('Purchase Order moved to trash', 'info');
                load();
              }}
              title="Delete PO"
              className="p-1.5 rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      <Modal open={modalOpen} onClose={() => { setModalOpen(false); setEditingPoId(null); }} title={editingPoId ? 'Edit Customer Purchase Order' : 'Record Customer Purchase Order'}>
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Customer PO Number *</label>
            <input required placeholder="e.g. CUST/2026/PO-101" value={form.customerPoNumber} onChange={(e) => setForm({ ...form, customerPoNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelect
              label="Client"
              required
              value={form.clientId}
              onChange={(v) => setForm({ ...form, clientId: v })}
              options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: c.clientCode }))}
            />
            <SearchableSelect
              label="Related Quotation"
              value={form.quotationId}
              emptyOptionLabel="None"
              onChange={(v) => setForm({ ...form, quotationId: v })}
              options={quotations.map((q) => ({ value: q.id, label: q.quotationNumber, subLabel: q.client?.companyName }))}
            />
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">PO Date</label>
              <input type="date" value={form.poDate} onChange={(e) => setForm({ ...form, poDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Amount (Before GST, ₹)</label>
              <input type="number" value={form.items[0].unitPrice} onChange={(e) => setForm({ ...form, items: [{ ...form.items[0], unitPrice: Number(e.target.value) }] })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Item / Scope Description *</label>
            <input required value={form.items[0].itemName} onChange={(e) => setForm({ ...form, items: [{ ...form.items[0], itemName: e.target.value }] })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingPoId ? 'Update PO' : 'Save PO'}</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
