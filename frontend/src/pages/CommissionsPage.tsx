import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function CommissionsPage() {
  const { formatMoney, notify } = useApp();
  const [partners, setPartners] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [partnerModal, setPartnerModal] = useState(false);
  const [commModal, setCommModal] = useState(false);

  const [pForm, setPForm] = useState({ name: '', shopName: '', phone: '', email: '', partnerType: 'SHOP_OWNER', defaultCommissionType: 'PERCENTAGE', defaultCommissionRate: 10 });
  const [cForm, setCForm] = useState({ recipientType: 'REFERRAL_PARTNER', referralPartnerId: '', employeeId: '', invoiceId: '', commissionType: 'PERCENTAGE', rate: 10 });

  const load = () => {
    apiRequest<any[]>('/commissions/partners').then(setPartners);
    apiRequest<any[]>('/commissions').then(setCommissions);
  };

  useEffect(() => {
    load();
    apiRequest<any[]>('/invoices').then(setInvoices).catch(() => {});
    apiRequest<any[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const createPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/commissions/partners', {
      method: 'POST',
      body: JSON.stringify({ ...pForm, defaultCommissionRate: Number(pForm.defaultCommissionRate) }),
    });
    notify('Referral partner added');
    setPartnerModal(false);
    load();
  };

  const createCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/commissions', {
        method: 'POST',
        body: JSON.stringify({
          ...cForm,
          rate: Number(cForm.rate),
          referralPartnerId: cForm.recipientType === 'EMPLOYEE' ? null : cForm.referralPartnerId || null,
          employeeId: cForm.recipientType === 'EMPLOYEE' ? cForm.employeeId || null : null,
        }),
      });
      notify('Commission calculated and recorded');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Referral Partners & Commissions</h1>
          <p className="text-xs text-slate-500">Shop-owner, partner & employee commissions with automatic calculation and duplicate-payout protection.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setPartnerModal(true)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 text-xs font-semibold">
            + Add Partner
          </button>
          <button onClick={() => setCommModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> Calculate Commission
          </button>
        </div>
      </div>

      {/* Partners Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {partners.map((p) => (
          <div key={p.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-4 text-xs space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-slate-400">{p.shopName || p.partnerType.replace(/_/g, ' ')} • {p.phone}</p>
              </div>
              <span className="px-2 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold">
                {p.defaultCommissionRate}{p.defaultCommissionType === 'PERCENTAGE' ? '%' : '₹'}
              </span>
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
              <th className="px-4 py-3 text-right">Eligible Amt</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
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
                <td className="px-4 py-3 text-right">
                  {c.status !== 'PAID' && c.status !== 'CANCELLED' && (
                    <button onClick={() => payCommission(c.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pay
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={partnerModal} onClose={() => setPartnerModal(false)} title="Add Referral Partner / Shop Owner">
        <form onSubmit={createPartner} className="space-y-3 text-xs">
          <input required placeholder="Partner Name *" value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <input placeholder="Shop / Business Name" value={pForm.shopName} onChange={(e) => setPForm({ ...pForm, shopName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Phone *" value={pForm.phone} onChange={(e) => setPForm({ ...pForm, phone: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Default Rate" value={pForm.defaultCommissionRate} onChange={(e) => setPForm({ ...pForm, defaultCommissionRate: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPartnerModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Save Partner</button>
          </div>
        </form>
      </Modal>

      <Modal open={commModal} onClose={() => setCommModal(false)} title="Generate Commission from Invoice">
        <form onSubmit={createCommission} className="space-y-3 text-xs">
          <select value={cForm.recipientType} onChange={(e) => setCForm({ ...cForm, recipientType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
            <option value="REFERRAL_PARTNER">Referral Partner / Shop Owner</option>
            <option value="EMPLOYEE">Employee Commission</option>
            <option value="MARKETING_PARTNER">Marketing Partner</option>
          </select>
          {cForm.recipientType === 'EMPLOYEE' ? (
            <select required value={cForm.employeeId} onChange={(e) => setCForm({ ...cForm, employeeId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Employee *</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          ) : (
            <select required value={cForm.referralPartnerId} onChange={(e) => setCForm({ ...cForm, referralPartnerId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Partner *</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.shopName || 'Partner'})</option>)}
            </select>
          )}
          <select required value={cForm.invoiceId} onChange={(e) => setCForm({ ...cForm, invoiceId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
            <option value="">Select Eligible Invoice *</option>
            {invoices.filter((i) => i.status !== 'CANCELLED' && i.invoiceType !== 'PROFORMA').map((i) => (
              <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.client?.companyName} ({formatMoney(i.totalAmount)})</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <select value={cForm.commissionType} onChange={(e) => setCForm({ ...cForm, commissionType: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="PERCENTAGE">Percentage (%)</option>
              <option value="FIXED">Fixed Amount (₹)</option>
            </select>
            <input type="number" step="0.1" value={cForm.rate} onChange={(e) => setCForm({ ...cForm, rate: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCommModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Generate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

