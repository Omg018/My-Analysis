import React, { useEffect, useState } from 'react';
import { Plus, Compass } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

export function MarketingPage() {
  const { formatMoney, notify } = useApp();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [campModal, setCampModal] = useState(false);
  const [oppModal, setOppModal] = useState(false);

  const [cForm, setCForm] = useState({ name: '', leadSource: 'GOOGLE_MAPS', budget: 15000, actualSpend: 0, targetCity: '', targetCategory: '' });
  const [oForm, setOForm] = useState({ title: '', industry: '', city: '', state: '', estimatedDealValue: 100000, estimatedAcquisitionCost: 10000, outreachStatus: 'IDENTIFIED' });

  const load = () => {
    apiRequest<any[]>('/marketing/campaigns').then(setCampaigns);
    apiRequest<any[]>('/marketing/opportunities').then(setOpportunities);
  };

  useEffect(() => { load(); }, []);

  const createCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/marketing/campaigns', {
      method: 'POST',
      body: JSON.stringify({ ...cForm, budget: Number(cForm.budget), actualSpend: Number(cForm.actualSpend) }),
    });
    notify('Campaign created');
    setCampModal(false);
    load();
  };

  const createOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/marketing/opportunities', {
      method: 'POST',
      body: JSON.stringify({ ...oForm, estimatedDealValue: Number(oForm.estimatedDealValue), estimatedAcquisitionCost: Number(oForm.estimatedAcquisitionCost) }),
    });
    notify('Market opportunity added');
    setOppModal(false);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Marketing Campaigns, CAC & Expansion</h1>
          <p className="text-xs text-slate-500">Campaign profitability (CAC & ROMI) and Business Opportunity Tracker.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setOppModal(true)} className="px-3 py-2 rounded-lg border bg-white dark:bg-navy-900 text-xs font-semibold">
            + Market Opportunity
          </button>
          <button onClick={() => setCampModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> New Campaign
          </button>
        </div>
      </div>

      {/* Campaigns Table */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Campaign</th><th className="px-4 py-3">Channel / Target</th>
              <th className="px-4 py-3 text-right">Spend</th><th className="px-4 py-3 text-right">Leads / Conv</th>
              <th className="px-4 py-3 text-right">Revenue</th><th className="px-4 py-3 text-right">CAC</th><th className="px-4 py-3 text-right">ROMI %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
            {campaigns.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-semibold">{c.name} <span className="text-[10px] font-mono text-slate-400">({c.campaignCode})</span></td>
                <td className="px-4 py-3">{c.leadSource.replace(/_/g, ' ')} • {c.targetCity || 'All'}</td>
                <td className="px-4 py-3 text-right">{formatMoney(c.actualSpend)}</td>
                <td className="px-4 py-3 text-right">{c.leadsGenerated} / {c.customersConverted} ({c.conversionRate}%)</td>
                <td className="px-4 py-3 text-right font-bold text-emerald-600">{formatMoney(c.revenueGenerated)}</td>
                <td className="px-4 py-3 text-right">{formatMoney(c.cac)}</td>
                <td className={`px-4 py-3 text-right font-bold ${c.romi >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{c.romi}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Business Opportunity Tracker */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2"><Compass className="w-5 h-5 text-brand-600" /> Business Opportunity Tracker</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {opportunities.map((o) => (
            <div key={o.id} className="p-4 rounded-xl bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-navy-700 space-y-2">
              <div className="flex justify-between items-start">
                <p className="font-bold text-sm">{o.title}</p>
                <StatusBadge status={o.outreachStatus} />
              </div>
              <p className="text-slate-500">{o.industry} • {o.city}, {o.state || o.country}</p>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-navy-800">
                <span>Est. Value: <b className="text-emerald-600">{formatMoney(o.estimatedDealValue)}</b></span>
                <span>Est. CAC: <b>{formatMoney(o.estimatedAcquisitionCost)}</b></span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={campModal} onClose={() => setCampModal(false)} title="Create Marketing Campaign">
        <form onSubmit={createCampaign} className="space-y-3 text-xs">
          <input required placeholder="Campaign Name *" value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <select value={cForm.leadSource} onChange={(e) => setCForm({ ...cForm, leadSource: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['GOOGLE_MAPS', 'INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'ADVERTISEMENT', 'COLD_CALLING', 'WHATSAPP'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
            <input placeholder="Target City" value={cForm.targetCity} onChange={(e) => setCForm({ ...cForm, targetCity: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Budget (₹)" value={cForm.budget} onChange={(e) => setCForm({ ...cForm, budget: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Initial Spend (₹)" value={cForm.actualSpend} onChange={(e) => setCForm({ ...cForm, actualSpend: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCampModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Launch</button>
          </div>
        </form>
      </Modal>

      <Modal open={oppModal} onClose={() => setOppModal(false)} title="Add Business Expansion Opportunity">
        <form onSubmit={createOpportunity} className="space-y-3 text-xs">
          <input required placeholder="Opportunity Title *" value={oForm.title} onChange={(e) => setOForm({ ...oForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Target Industry *" value={oForm.industry} onChange={(e) => setOForm({ ...oForm, industry: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input required placeholder="City *" value={oForm.city} onChange={(e) => setOForm({ ...oForm, city: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Est. Deal Value (₹)" value={oForm.estimatedDealValue} onChange={(e) => setOForm({ ...oForm, estimatedDealValue: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Est. Acquisition Cost (₹)" value={oForm.estimatedAcquisitionCost} onChange={(e) => setOForm({ ...oForm, estimatedAcquisitionCost: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOppModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

