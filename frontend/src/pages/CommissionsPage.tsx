import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { buildDateQueryParams, useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StatusBadge } from '../components/ui/StatusBadge';

export function CommissionsPage() {
  const { formatMoney, notify, dateFilter } = useApp();
  const [partners, setPartners] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [selectedPartnerClientId, setSelectedPartnerClientId] = useState('');
  const [partnerModal, setPartnerModal] = useState(false);
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [commModal, setCommModal] = useState(false);
  const [editingCommId, setEditingCommId] = useState<string | null>(null);

  const [pForm, setPForm] = useState({
    name: '',
    shopName: '',
    phone: '',
    email: '',
    partnerType: 'SHOP_OWNER',
    defaultCommissionType: 'PERCENTAGE',
    defaultCommissionRate: 10,
  });
  const [cForm, setCForm] = useState({
    recipientType: 'REFERRAL_PARTNER',
    referralPartnerId: '',
    employeeId: '',
    invoiceId: '',
    eligibleAmount: 0,
    commissionType: 'PERCENTAGE',
    rate: 10,
    status: 'ELIGIBLE',
    notes: '',
  });

  const load = () => {
    const params = buildDateQueryParams(dateFilter);
    apiRequest<any[]>('/commissions/partners').then(setPartners);
    apiRequest<any[]>(`/commissions?${params.toString()}`).then(setCommissions);
  };

  useEffect(() => {
    load();
  }, [dateFilter]);

  useEffect(() => {
    apiRequest<any[]>('/invoices').then(setInvoices).catch(() => {});
    apiRequest<any[]>('/employees').then(setEmployees).catch(() => {});
    apiRequest<{ items: any[] }>('/clients?limit=200').then((r) => setClients(r.items)).catch(() => {});
  }, []);

  const savePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...pForm, defaultCommissionRate: Number(pForm.defaultCommissionRate) };
    if (editingPartnerId) {
      await apiRequest(`/commissions/partners/${editingPartnerId}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify('Referral partner updated');
    } else {
      await apiRequest('/commissions/partners', { method: 'POST', body: JSON.stringify(payload) });
      notify('Referral partner added');
    }
    setEditingPartnerId(null);
    setPartnerModal(false);
    load();
  };

  const saveCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCommId) {
        await apiRequest(`/commissions/${editingCommId}`, {
          method: 'PUT',
          body: JSON.stringify({
            eligibleAmount: Number(cForm.eligibleAmount),
            commissionType: cForm.commissionType,
            rate: Number(cForm.rate),
            status: cForm.status,
            notes: cForm.notes,
          }),
        });
        notify('Commission & invoice price updated');
      } else {
        await apiRequest('/commissions', {
          method: 'POST',
          body: JSON.stringify({
            recipientType: cForm.recipientType,
            invoiceId: cForm.invoiceId,
            commissionType: cForm.commissionType,
            rate: Number(cForm.rate),
            eligibleAmount: Number(cForm.eligibleAmount) > 0 ? Number(cForm.eligibleAmount) : undefined,
            notes: cForm.notes || undefined,
            referralPartnerId: cForm.recipientType === 'EMPLOYEE' ? null : cForm.referralPartnerId || null,
            employeeId: cForm.recipientType === 'EMPLOYEE' ? cForm.employeeId || null : null,
          }),
        });
        notify('Commission calculated and recorded');
      }
      setEditingCommId(null);
      setCommModal(false);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Commission error', 'error');
    }
  };

  const payCommission = async (id: string) => {
    try {
      await apiRequest(`/commissions/${id}/pay`, { method: 'POST', body: JSON.stringify({ paymentMode: 'UPI' }) });
      notify('Commission paid & expense logged');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to pay commission', 'error');
    }
  };

  const openNewCommission = () => {
    setEditingCommId(null);
    setCForm({
      recipientType: 'REFERRAL_PARTNER',
      referralPartnerId: '',
      employeeId: '',
      invoiceId: '',
      eligibleAmount: 0,
      commissionType: 'PERCENTAGE',
      rate: 10,
      status: 'ELIGIBLE',
      notes: '',
    });
    setCommModal(true);
  };

  const openEditCommission = (c: any) => {
    setEditingCommId(c.id);
    setCForm({
      recipientType: c.recipientType,
      referralPartnerId: c.referralPartnerId || '',
      employeeId: c.employeeId || '',
      invoiceId: c.invoiceId,
      eligibleAmount: c.eligibleAmount,
      commissionType: c.commissionType,
      rate: c.rate,
      status: c.status,
      notes: c.notes || '',
    });
    setCommModal(true);
  };

  const previewPayout =
    cForm.commissionType === 'FIXED'
      ? Number(cForm.rate || 0)
      : (Number(cForm.eligibleAmount || 0) * Number(cForm.rate || 0)) / 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Referral Partners & Commissions</h1>
          <p className="text-xs text-slate-500">Shop-owner, partner & employee commissions with editable invoice price basis & duplicate-payout protection.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setEditingPartnerId(null);
              setSelectedPartnerClientId('');
              setPForm({ name: '', shopName: '', phone: '', email: '', partnerType: 'SHOP_OWNER', defaultCommissionType: 'PERCENTAGE', defaultCommissionRate: 10 });
              setPartnerModal(true);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 text-xs font-semibold"
          >
            + Add Partner
          </button>
          <button onClick={openNewCommission} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Calculate Commission
          </button>
        </div>
      </div>

      {/* Partners Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {partners.map((p) => (
          <div key={p.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-4 text-xs space-y-2">
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-slate-400">{p.shopName || p.partnerType.replace(/_/g, ' ')} • {p.phone}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold">
                  {p.defaultCommissionRate}{p.defaultCommissionType === 'PERCENTAGE' ? '%' : '₹'}
                </span>
                <button
                  onClick={() => {
                    setEditingPartnerId(p.id);
                    setSelectedPartnerClientId('');
                    setPForm({
                      name: p.name,
                      shopName: p.shopName || '',
                      phone: p.phone,
                      email: p.email || '',
                      partnerType: p.partnerType,
                      defaultCommissionType: p.defaultCommissionType,
                      defaultCommissionRate: p.defaultCommissionRate,
                    });
                    setPartnerModal(true);
                  }}
                  title="Edit Partner"
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-500"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-navy-800">
              <span>Earned: <b>{formatMoney(p.totalEarned)}</b></span>
              <span className="text-amber-600">Payable: <b>{formatMoney(p.pendingPayable)}</b></span>
            </div>
          </div>
        ))}
      </div>

      {/* Commissions Table */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Client / Invoice</th>
              <th className="px-4 py-3 text-right">Invoice / Eligible Price</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
            {commissions.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-mono font-semibold text-brand-600">{c.commissionCode}</td>
                <td className="px-4 py-3 font-medium">{c.referralPartner?.name || c.employee?.fullName} ({c.recipientType.replace(/_/g, ' ')})</td>
                <td className="px-4 py-3">{c.client?.companyName} • {c.invoice?.invoiceNumber}</td>
                <td className="px-4 py-3 text-right">{formatMoney(c.eligibleAmount)} ({c.rate}{c.commissionType === 'PERCENTAGE' ? '%' : '₹'})</td>
                <td className="px-4 py-3 text-right font-bold">{formatMoney(c.commissionAmount)}</td>
                <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                <td className="px-4 py-3 text-right space-x-1">
                  {c.status !== 'PAID' && c.status !== 'CANCELLED' && (
                    <button onClick={() => payCommission(c.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pay
                    </button>
                  )}
                  <button onClick={() => openEditCommission(c)} title="Edit Commission & Invoice Price" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-600">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm(`Cancel commission ${c.commissionCode}?`)) return;
                      await apiRequest(`/commissions/${c.id}`, { method: 'DELETE' });
                      notify('Commission cancelled', 'info');
                      load();
                    }}
                    title="Cancel Commission"
                    className="p-1.5 rounded text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Partner Modal */}
      <Modal open={partnerModal} onClose={() => { setPartnerModal(false); setEditingPartnerId(null); }} title={editingPartnerId ? 'Edit Referral Partner' : 'Add Referral Partner / Shop Owner'}>
        <form onSubmit={savePartner} className="space-y-3 text-xs">
          {!editingPartnerId && (
            <SearchableSelect
              label="Pick from Existing Clients (Optional)"
              value={selectedPartnerClientId}
              onChange={(clientId) => {
                setSelectedPartnerClientId(clientId);
                const c = clients.find((cl) => cl.id === clientId);
                if (c) {
                  setPForm((prev) => ({
                    ...prev,
                    name: c.ownerName || c.contactPerson || c.companyName || '',
                    shopName: c.companyName || '',
                    phone: c.primaryMobile || '',
                    email: c.email || '',
                    partnerType: 'CLIENT',
                  }));
                }
              }}
              options={clients.map((c) => ({
                value: c.id,
                label: c.companyName,
                subLabel: `${c.ownerName ? `${c.ownerName} • ` : ''}${c.primaryMobile}${c.city ? ` • ${c.city}` : ''}`,
              }))}
              emptyOptionLabel="-- Or Add New / External Partner Below --"
              placeholder="Search existing client by shop, owner, mobile..."
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Partner Full Name *</label>
              <input required placeholder="Enter partner name" value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Shop / Business Name</label>
              <input placeholder="Optional shop/business name" value={pForm.shopName} onChange={(e) => setPForm({ ...pForm, shopName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Phone Number *</label>
              <input required placeholder="Mobile number" value={pForm.phone} onChange={(e) => setPForm({ ...pForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Email Address (Optional)</label>
              <input type="email" placeholder="partner@email.com" value={pForm.email} onChange={(e) => setPForm({ ...pForm, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Partner Type</label>
              <select value={pForm.partnerType} onChange={(e) => setPForm({ ...pForm, partnerType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                <option value="SHOP_OWNER">Shop Owner</option>
                <option value="CLIENT">Existing Client</option>
                <option value="MARKETING_PARTNER">Marketing Partner</option>
                <option value="CONSULTANT">Consultant / Broker</option>
                <option value="OTHER">Other External Person</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Default Commission Type</label>
              <select value={pForm.defaultCommissionType} onChange={(e) => setPForm({ ...pForm, defaultCommissionType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (₹)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Default Commission Rate</label>
              <input type="number" step="0.1" value={pForm.defaultCommissionRate} onChange={(e) => setPForm({ ...pForm, defaultCommissionRate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPartnerModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingPartnerId ? 'Update Partner' : 'Save Partner'}</button>
          </div>
        </form>
      </Modal>

      {/* Commission Create / Edit Modal */}
      <Modal open={commModal} onClose={() => { setCommModal(false); setEditingCommId(null); }} title={editingCommId ? 'Edit Commission & Invoice Price' : 'Generate Commission from Invoice'}>
        <form onSubmit={saveCommission} className="space-y-3 text-xs">
          {!editingCommId && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Recipient Type</label>
                <select value={cForm.recipientType} onChange={(e) => setCForm({ ...cForm, recipientType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                  <option value="REFERRAL_PARTNER">Referral Partner / Shop Owner</option>
                  <option value="EMPLOYEE">Employee Commission</option>
                  <option value="MARKETING_PARTNER">Marketing Partner</option>
                </select>
              </div>
              {cForm.recipientType === 'EMPLOYEE' ? (
                <SearchableSelect
                  label="Employee"
                  required
                  value={cForm.employeeId}
                  onChange={(v) => setCForm({ ...cForm, employeeId: v })}
                  options={employees.map((e) => ({ value: e.id, label: e.fullName, subLabel: e.roleTitle }))}
                />
              ) : (
                <SearchableSelect
                  label="Referral Partner"
                  required
                  value={cForm.referralPartnerId}
                  onChange={(v) => {
                    const p = partners.find((pt) => pt.id === v);
                    setCForm({
                      ...cForm,
                      referralPartnerId: v,
                      commissionType: p?.defaultCommissionType || cForm.commissionType,
                      rate: p?.defaultCommissionRate ?? cForm.rate,
                    });
                  }}
                  options={partners.map((p) => ({ value: p.id, label: `${p.name} (${p.shopName || 'Partner'})`, subLabel: p.phone }))}
                />
              )}
              <SearchableSelect
                label="Eligible Invoice"
                required
                value={cForm.invoiceId}
                onChange={(v) => {
                  const inv = invoices.find((i) => i.id === v);
                  setCForm({ ...cForm, invoiceId: v, eligibleAmount: inv?.taxableAmount ?? inv?.totalAmount ?? 0 });
                }}
                options={invoices
                  .filter((i) => i.status !== 'CANCELLED' && i.invoiceType !== 'PROFORMA')
                  .map((i) => ({
                    value: i.id,
                    label: `${i.invoiceNumber} — ${i.client?.companyName}`,
                    subLabel: `Taxable: ${formatMoney(i.taxableAmount)} | Total: ${formatMoney(i.totalAmount)}`,
                  }))}
              />
            </>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Invoice / Eligible Price Basis (₹) — Editable
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={cForm.eligibleAmount}
              onChange={(e) => setCForm({ ...cForm, eligibleAmount: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Commission Type</label>
              <select value={cForm.commissionType} onChange={(e) => setCForm({ ...cForm, commissionType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (₹)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {cForm.commissionType === 'PERCENTAGE' ? 'Commission Rate (%)' : 'Fixed Amount (₹)'}
              </label>
              <input type="number" step="0.1" value={cForm.rate} onChange={(e) => setCForm({ ...cForm, rate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>

          {editingCommId && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Commission Status</label>
              <select value={cForm.status} onChange={(e) => setCForm({ ...cForm, status: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['PENDING', 'ELIGIBLE', 'APPROVED', 'PAID', 'CANCELLED'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Notes</label>
            <input value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>

          <div className="p-2.5 rounded-lg bg-brand-50 dark:bg-navy-950 text-brand-700 dark:text-brand-100 font-semibold flex justify-between">
            <span>Calculated Commission Payout:</span>
            <span>{formatMoney(previewPayout)}</span>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCommModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingCommId ? 'Update Commission' : 'Generate'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
