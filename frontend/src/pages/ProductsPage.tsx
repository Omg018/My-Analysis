import React, { useEffect, useState } from 'react';
import { Plus, Layers, Laptop } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';

const SOFTWARE_SUBS = [
  'JEWELLERY_ERP', 'HOTEL_POS', 'MEDICAL_BILLING', 'GENERAL_SHOP_BILLING',
  'CONSTRUCTION_BILLING', 'CUSTOM_ERP', 'OTHER_SOFTWARE',
];
const SERVICE_SUBS = [
  'WEBSITE_DEVELOPMENT', 'ECOMMERCE_WEBSITE', 'ANDROID_APP', 'IOS_APP',
  'WEB_APP', 'DESKTOP_APP', 'CUSTOM_SOFTWARE_DEV', 'API_INTEGRATION',
  'DIGITAL_MARKETING', 'SEO', 'MAINTENANCE_SUPPORT', 'HOSTING_DOMAIN',
];

export function ProductsPage() {
  const { formatMoney, notify } = useApp();
  const [products, setProducts] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [tab, setTab] = useState<'catalog' | 'allocations'>('catalog');

  const [prodModal, setProdModal] = useState(false);
  const [planModal, setPlanModal] = useState<string | null>(null);
  const [allocModal, setAllocModal] = useState(false);

  const [prodForm, setProdForm] = useState({
    name: '',
    category: 'SOFTWARE',
    subCategory: 'JEWELLERY_ERP',
    description: '',
    basePrice: 25000,
    gstRate: 18,
    defaultVersion: '1.0.0',
  });

  const [planForm, setPlanForm] = useState({
    name: 'STANDARD',
    displayName: '',
    featuresText: 'GST Billing, Cloud Backup, Support',
    sellingPrice: 25000,
    gstRate: 18,
    durationDays: 365,
    billingCycle: 'YEARLY',
    renewalPrice: 6000,
    supportPeriodDays: 365,
  });

  const [allocForm, setAllocForm] = useState({
    clientId: '',
    productId: '',
    planGiven: 'STANDARD',
    purchaseType: 'PAID',
    licenseType: 'YEARLY',
    version: '1.0.0',
    deviceCount: 1,
    userCount: 1,
    installationStatus: 'INSTALLED',
    maintenanceStatus: 'ACTIVE',
    assignedDeveloperId: '',
    sellingPrice: 25000,
    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  });

  const load = () => {
    apiRequest<any[]>('/products').then(setProducts);
    apiRequest<any[]>('/products/allocations/list').then(setAllocations);
  };

  useEffect(() => {
    load();
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const createProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/products', {
      method: 'POST',
      body: JSON.stringify({
        ...prodForm,
        basePrice: Number(prodForm.basePrice),
        gstRate: Number(prodForm.gstRate),
      }),
    });
    notify('Product / Service created');
    setProdModal(false);
    load();
  };

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planModal) return;
    await apiRequest(`/products/${planModal}/plans`, {
      method: 'POST',
      body: JSON.stringify({
        ...planForm,
        features: planForm.featuresText.split(',').map((s) => s.trim()).filter(Boolean),
        sellingPrice: Number(planForm.sellingPrice),
        gstRate: Number(planForm.gstRate),
        durationDays: Number(planForm.durationDays),
        renewalPrice: Number(planForm.renewalPrice),
        supportPeriodDays: Number(planForm.supportPeriodDays),
      }),
    });
    notify('Pricing plan added');
    setPlanModal(null);
    load();
  };

  const createAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/products/allocations', {
      method: 'POST',
      body: JSON.stringify({
        ...allocForm,
        deviceCount: Number(allocForm.deviceCount),
        userCount: Number(allocForm.userCount),
        sellingPrice: Number(allocForm.sellingPrice),
        assignedDeveloperId: allocForm.assignedDeveloperId || null,
        expiryDate: allocForm.licenseType === 'LIFETIME' ? null : allocForm.expiryDate,
      }),
    });
    notify('Software allocated to client');
    setAllocModal(false);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Products, Services & Licensing</h1>
          <p className="text-xs text-slate-500">
            Manage ERP software, digital services, tiered pricing plans, and client installations.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setAllocModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 text-xs font-semibold"
          >
            <Laptop className="w-4 h-4 text-brand-600" /> Allocate to Client
          </button>
          <button
            onClick={() => setProdModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> New Product / Service
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-navy-700 text-xs font-semibold">
        <button onClick={() => setTab('catalog')} className={`px-4 py-2.5 border-b-2 ${tab === 'catalog' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
          Catalog & Pricing Plans ({products.length})
        </button>
        <button onClick={() => setTab('allocations')} className={`px-4 py-2.5 border-b-2 ${tab === 'allocations' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>
          Client Software Allocations ({allocations.length})
        </button>
      </div>

      {tab === 'catalog' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {products.map((p) => (
            <div key={p.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold">
                    {p.code} • {p.category.replace(/_/g, ' ')}
                  </span>
                  <h3 className="text-base font-bold mt-1">{p.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{p.description || p.subCategory.replace(/_/g, ' ')}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-sm">{formatMoney(p.basePrice)}</p>
                  <p className="text-[11px] text-slate-400">GST {p.gstRate}% • v{p.defaultVersion}</p>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-navy-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-brand-600" /> Pricing Plans
                  </span>
                  <button onClick={() => setPlanModal(p.id)} className="text-xs text-brand-600 font-medium hover:underline">
                    + Add Plan
                  </button>
                </div>
                <div className="space-y-2">
                  {p.plans?.map((pl: any) => (
                    <div key={pl.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-navy-950/60 text-xs">
                      <div>
                        <p className="font-semibold">{pl.displayName || pl.name} ({pl.billingCycle})</p>
                        <p className="text-[11px] text-slate-400">{(pl.features || []).join(' • ')}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold">{formatMoney(pl.sellingPrice)}</p>
                        <p className="text-[10px] text-slate-400">Renewal: {formatMoney(pl.renewalPrice)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-navy-950/60 text-slate-500 uppercase border-b border-slate-200 dark:border-navy-700">
              <tr>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Product & Version</th>
                <th className="px-4 py-3">Plan / Type</th>
                <th className="px-4 py-3">License / Devices</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {allocations.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-semibold">{a.client?.companyName}</td>
                  <td className="px-4 py-3">{a.product?.name} (v{a.version || '1.0'})</td>
                  <td className="px-4 py-3">{a.planGiven} • {a.purchaseType}</td>
                  <td className="px-4 py-3">{a.licenseType} ({a.deviceCount} dev / {a.userCount} usr)</td>
                  <td className="px-4 py-3">{a.expiryDate ? new Date(a.expiryDate).toLocaleDateString('en-IN') : 'Lifetime'}</td>
                  <td className="px-4 py-3 font-semibold">{formatMoney(a.sellingPrice)}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.installationStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Product Modal */}
      <Modal open={prodModal} onClose={() => setProdModal(false)} title="Create Product or Digital Service">
        <form onSubmit={createProduct} className="space-y-3 text-xs">
          <input required placeholder="Product / Service Name *" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value, subCategory: e.target.value === 'SOFTWARE' ? 'JEWELLERY_ERP' : 'WEBSITE_DEVELOPMENT' })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="SOFTWARE">Software</option>
              <option value="DIGITAL_SERVICE">Digital Service</option>
            </select>
            <select value={prodForm.subCategory} onChange={(e) => setProdForm({ ...prodForm, subCategory: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {(prodForm.category === 'SOFTWARE' ? SOFTWARE_SUBS : SERVICE_SUBS).map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block mb-1">Base Price (₹)</label>
              <input type="number" value={prodForm.basePrice} onChange={(e) => setProdForm({ ...prodForm, basePrice: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block mb-1">GST %</label>
              <input type="number" value={prodForm.gstRate} onChange={(e) => setProdForm({ ...prodForm, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block mb-1">Version</label>
              <input value={prodForm.defaultVersion} onChange={(e) => setProdForm({ ...prodForm, defaultVersion: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <textarea placeholder="Description" value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" rows={2} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProdModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Create</button>
          </div>
        </form>
      </Modal>

      {/* Add Plan Modal */}
      <Modal open={!!planModal} onClose={() => setPlanModal(null)} title="Add Pricing Plan">
        <form onSubmit={createPlan} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <select value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['BASIC', 'STANDARD', 'PRO', 'BUSINESS', 'ENTERPRISE', 'DEMO', 'CUSTOM'].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <input placeholder="Display Name (e.g. Pro Multi-Store)" value={planForm.displayName} onChange={(e) => setPlanForm({ ...planForm, displayName: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Selling Price" value={planForm.sellingPrice} onChange={(e) => setPlanForm({ ...planForm, sellingPrice: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="number" placeholder="Renewal Price" value={planForm.renewalPrice} onChange={(e) => setPlanForm({ ...planForm, renewalPrice: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <input placeholder="Comma-separated features" value={planForm.featuresText} onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPlanModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Add Plan</button>
          </div>
        </form>
      </Modal>

      {/* Allocate Software Modal */}
      <Modal open={allocModal} onClose={() => setAllocModal(false)} title="Allocate Software / Service to Client">
        <form onSubmit={createAllocation} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <select required value={allocForm.clientId} onChange={(e) => setAllocForm({ ...allocForm, clientId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Client *</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} ({c.clientCode})</option>)}
            </select>
            <select required value={allocForm.productId} onChange={(e) => setAllocForm({ ...allocForm, productId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Product *</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={allocForm.planGiven} onChange={(e) => setAllocForm({ ...allocForm, planGiven: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['BASIC', 'STANDARD', 'PRO', 'BUSINESS', 'ENTERPRISE', 'DEMO', 'CUSTOM'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={allocForm.purchaseType} onChange={(e) => setAllocForm({ ...allocForm, purchaseType: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['PAID', 'DEMO', 'TRIAL'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={allocForm.licenseType} onChange={(e) => setAllocForm({ ...allocForm, licenseType: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['YEARLY', 'MONTHLY', 'LIFETIME'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="number" placeholder="Price (₹)" value={allocForm.sellingPrice} onChange={(e) => setAllocForm({ ...allocForm, sellingPrice: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="date" value={allocForm.expiryDate} onChange={(e) => setAllocForm({ ...allocForm, expiryDate: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <select value={allocForm.assignedDeveloperId} onChange={(e) => setAllocForm({ ...allocForm, assignedDeveloperId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Assigned Developer</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAllocModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Allocate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

