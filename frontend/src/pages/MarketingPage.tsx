import React, { useEffect, useState } from 'react';
import { Plus, Compass, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';

export function MarketingPage() {
  const { formatMoney, notify } = useApp();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [campModal, setCampModal] = useState(false);
  const [editCampId, setEditCampId] = useState<string | null>(null);
  const [oppModal, setOppModal] = useState(false);
  const [editOppId, setEditOppId] = useState<string | null>(null);

  const blankCamp = () => ({ name: '', leadSource: 'GOOGLE_MAPS', budget: 15000, actualSpend: 0, status: 'ACTIVE', targetCity: '', targetCategory: '' });
  const blankOpp = () => ({ title: '', industry: '', city: '', state: '', estimatedDealValue: 100000, estimatedAcquisitionCost: 10000, outreachStatus: 'IDENTIFIED' });
  const [cForm, setCForm] = useState(blankCamp);
  const [oForm, setOForm] = useState(blankOpp);

  const load = () => {
    apiRequest<any[]>('/marketing/campaigns').then(setCampaigns);
    apiRequest<any[]>('/marketing/opportunities').then(setOpportunities);
  };

  useEffect(() => { load(); }, []);

  const openCampModal = (c?: any) => {
    if (c) {
      setEditCampId(c.id);
      setCForm({
        name: c.name,
        leadSource: c.leadSource,
        budget: Number(c.budget) || 0,
        actualSpend: Number(c.actualSpend) || 0,
        status: c.status || 'ACTIVE',
        targetCity: c.targetCity || '',
        targetCategory: c.targetCategory || '',
      });
    } else {
      setEditCampId(null);
      setCForm(blankCamp());
    }
    setCampModal(true);
  };

  const openOppModal = (o?: any) => {
    if (o) {
      setEditOppId(o.id);
      setOForm({
        title: o.title,
        industry: o.industry,
        city: o.city,
        state: o.state || '',
        estimatedDealValue: Number(o.estimatedDealValue) || 0,
        estimatedAcquisitionCost: Number(o.estimatedAcquisitionCost) || 0,
        outreachStatus: o.outreachStatus || 'IDENTIFIED',
      });
    } else {
      setEditOppId(null);
      setOForm(blankOpp());
    }
    setOppModal(true);
  };

  const saveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(editCampId ? `/marketing/campaigns/${editCampId}` : '/marketing/campaigns', {
      method: editCampId ? 'PATCH' : 'POST',
      body: JSON.stringify({ ...cForm, budget: Number(cForm.budget), actualSpend: Number(cForm.actualSpend) }),
    });
    notify(editCampId ? 'Campaign updated' : 'Campaign created');
    setCampModal(false);
    load();
  };

  const deleteCampaign = async (c: any) => {
    if (!confirm(`Delete campaign "${c.name}"?`)) return;
    await apiRequest(`/marketing/campaigns/${c.id}`, { method: 'DELETE' });
    notify('Campaign deleted', 'info');
    load();
  };

  const saveOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(editOppId ? `/marketing/opportunities/${editOppId}` : '/marketing/opportunities', {
      method: editOppId ? 'PATCH' : 'POST',
      body: JSON.stringify({ ...oForm, estimatedDealValue: Number(oForm.estimatedDealValue), estimatedAcquisitionCost: Number(oForm.estimatedAcquisitionCost) }),
    });
    notify(editOppId ? 'Market opportunity updated' : 'Market opportunity added');
    setOppModal(false);
    load();
  };

  const deleteOpportunity = async (o: any) => {
    if (!confirm(`Delete opportunity "${o.title}"?`)) return;
    await apiRequest(`/marketing/opportunities/${o.id}`, { method: 'DELETE' });
    notify('Market opportunity deleted', 'info');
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
          <button onClick={() => openOppModal()} className="px-3 py-2 rounded-lg border bg-white dark:bg-navy-900 text-xs font-semibold">
            + Market Opportunity
          </button>
          <button onClick={() => openCampModal()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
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
              <th className="px-4 py-3 text-right">Revenue</th><th className="px-4 py-3 text-right">CAC</th><th className="px-4 py-3 text-right">ROMI %</th><th className="px-4 py-3 text-right">Actions</th>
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
                <td className="px-4 py-3 text-right space-x-1">
                  <button onClick={() => openCampModal(c)} title="Edit Campaign" className="p-1 rounded text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => deleteCampaign(c)} title="Delete Campaign" className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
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
              <div className="flex justify-between items-start gap-2">
                <p className="font-bold text-sm">{o.title}</p>
                <div className="flex items-center gap-1">
                  <StatusBadge status={o.outreachStatus} />
                  <button onClick={() => openOppModal(o)} title="Edit Opportunity" className="p-1 rounded text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => deleteOpportunity(o)} title="Delete Opportunity" className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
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

      <Modal open={campModal} onClose={() => setCampModal(false)} title={editCampId ? 'Edit Marketing Campaign' : 'Create Marketing Campaign'}>
        <form onSubmit={saveCampaign} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Campaign Name *</label>
            <input required placeholder="Campaign Name *" value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelect
              label="Lead Source Channel"
              value={cForm.leadSource}
              onChange={(val) => setCForm({ ...cForm, leadSource: val })}
              options={['GOOGLE_MAPS', 'INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'ADVERTISEMENT', 'COLD_CALLING', 'WHATSAPP'].map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              placeholder="Search channel..."
            />
            <div>
              <label className="block font-medium mb-1">Target City</label>
              <input placeholder="Target City" value={cForm.targetCity} onChange={(e) => setCForm({ ...cForm, targetCity: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Budget (₹)</label>
              <input type="number" placeholder="Budget (₹)" value={cForm.budget} onChange={(e) => setCForm({ ...cForm, budget: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Actual Spend (₹)</label>
              <input type="number" placeholder="Spend (₹)" value={cForm.actualSpend} onChange={(e) => setCForm({ ...cForm, actualSpend: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCampModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editCampId ? 'Save Changes' : 'Launch'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={oppModal} onClose={() => setOppModal(false)} title={editOppId ? 'Edit Market Opportunity' : 'Add Business Expansion Opportunity'}>
        <form onSubmit={saveOpportunity} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Opportunity Title *</label>
            <input required placeholder="Opportunity Title *" value={oForm.title} onChange={(e) => setOForm({ ...oForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Target Industry *</label>
              <input required placeholder="Target Industry *" value={oForm.industry} onChange={(e) => setOForm({ ...oForm, industry: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">City *</label>
              <input required placeholder="City *" value={oForm.city} onChange={(e) => setOForm({ ...oForm, city: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Est. Deal Value (₹)</label>
              <input type="number" placeholder="Est. Deal Value (₹)" value={oForm.estimatedDealValue} onChange={(e) => setOForm({ ...oForm, estimatedDealValue: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Est. Acquisition Cost (₹)</label>
              <input type="number" placeholder="Est. Acquisition Cost (₹)" value={oForm.estimatedAcquisitionCost} onChange={(e) => setOForm({ ...oForm, estimatedAcquisitionCost: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Outreach Status</label>
              <select value={oForm.outreachStatus} onChange={(e) => setOForm({ ...oForm, outreachStatus: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['IDENTIFIED', 'RESEARCHING', 'CONTACTED', 'PITCHED', 'WON', 'DROPPED'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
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

