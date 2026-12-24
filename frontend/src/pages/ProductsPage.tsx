import React, { useEffect, useState } from 'react';
import { Plus, Layers, Laptop, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';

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
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);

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

  const openProductModal = (p?: any) => {
    if (p) {
      setEditingProductId(p.id);
      setProdForm({
        name: p.name,
        category: p.category,
        subCategory: p.subCategory,
        description: p.description || '',
        basePrice: p.basePrice,
        gstRate: p.gstRate,
        defaultVersion: p.defaultVersion || '1.0.0',
      });
    } else {
      setEditingProductId(null);
      setProdForm({ name: '', category: 'SOFTWARE', subCategory: 'JEWELLERY_ERP', description: '', basePrice: 25000, gstRate: 18, defaultVersion: '1.0.0' });
    }
    setProdModal(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(editingProductId ? `/products/${editingProductId}` : '/products', {
      method: editingProductId ? 'PUT' : 'POST',
      body: JSON.stringify({
        ...prodForm,
        basePrice: Number(prodForm.basePrice),
        gstRate: Number(prodForm.gstRate),
      }),
    });
    notify(editingProductId ? 'Product / Service updated' : 'Product / Service created');
    setProdModal(false);
    load();
  };

  const deleteProduct = async (p: any) => {
    if (!confirm(`Delete "${p.name}"? It will be removed from the catalog.`)) return;
    await apiRequest(`/products/${p.id}`, { method: 'DELETE' });
    notify('Product / Service deleted', 'info');
    load();
  };

  const openPlanModal = (productId: string, plan?: any) => {
    setPlanModal(productId);
    if (plan) {
      setEditingPlanId(plan.id);
      setPlanForm({
        name: plan.name,
        displayName: plan.displayName || '',
        featuresText: (plan.features || []).join(', '),
        sellingPrice: Number(plan.sellingPrice),
        gstRate: Number(plan.gstRate),
        durationDays: plan.durationDays,
        billingCycle: plan.billingCycle,
        renewalPrice: Number(plan.renewalPrice),
        supportPeriodDays: plan.supportPeriodDays,
      });
    } else {
      setEditingPlanId(null);
      setPlanForm({ name: 'STANDARD', displayName: '', featuresText: 'GST Billing, Cloud Backup, Support', sellingPrice: 25000, gstRate: 18, durationDays: 365, billingCycle: 'YEARLY', renewalPrice: 6000, supportPeriodDays: 365 });
    }
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planModal) return;
    await apiRequest(editingPlanId ? `/products/plans/${editingPlanId}` : `/products/${planModal}/plans`, {
      method: editingPlanId ? 'PUT' : 'POST',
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
    notify(editingPlanId ? 'Pricing plan updated' : 'Pricing plan added');
    setPlanModal(null);
    load();
  };

  const deletePlan = async (pl: any) => {
    if (!confirm(`Deactivate plan "${pl.displayName || pl.name}"?`)) return;
    await apiRequest(`/products/plans/${pl.id}`, { method: 'DELETE' });
    notify('Pricing plan deactivated', 'info');
    load();
  };

  const openAllocModal = (a?: any) => {
    if (a) {
      setEditingAllocId(a.id);
      setAllocForm({
        clientId: a.clientId,
        productId: a.productId,
        planGiven: a.planGiven,
        purchaseType: a.purchaseType,
        licenseType: a.licenseType,
        version: a.version || '1.0.0',
        deviceCount: a.deviceCount,
        userCount: a.userCount,
        installationStatus: a.installationStatus,
        maintenanceStatus: a.maintenanceStatus,
        assignedDeveloperId: a.assignedDeveloperId || '',
        sellingPrice: Number(a.sellingPrice),
        expiryDate: a.expiryDate ? new Date(a.expiryDate).toISOString().slice(0, 10) : '',
      });
    } else {
      setEditingAllocId(null);
      setAllocForm({
        clientId: '', productId: '', planGiven: 'STANDARD', purchaseType: 'PAID', licenseType: 'YEARLY',
        version: '1.0.0', deviceCount: 1, userCount: 1, installationStatus: 'INSTALLED',
        maintenanceStatus: 'ACTIVE', assignedDeveloperId: '', sellingPrice: 25000,
        expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      });
    }
    setAllocModal(true);
  };

  const saveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(editingAllocId ? `/products/allocations/${editingAllocId}` : '/products/allocations', {
      method: editingAllocId ? 'PUT' : 'POST',
      body: JSON.stringify({
        ...allocForm,
        deviceCount: Number(allocForm.deviceCount),
        userCount: Number(allocForm.userCount),
        sellingPrice: Number(allocForm.sellingPrice),
        assignedDeveloperId: allocForm.assignedDeveloperId || null,
        expiryDate: allocForm.licenseType === 'LIFETIME' ? null : allocForm.expiryDate || null,
      }),
    });
    notify(editingAllocId ? 'Allocation updated' : 'Software allocated to client');
    setAllocModal(false);
    load();
  };

  const deleteAllocation = async (a: any) => {
    if (!confirm(`Remove the ${a.product?.name} allocation for ${a.client?.companyName}?`)) return;
    await apiRequest(`/products/allocations/${a.id}`, { method: 'DELETE' });
    notify('Allocation removed', 'info');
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
            onClick={() => openAllocModal()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 text-xs font-semibold"
          >
            <Laptop className="w-4 h-4 text-brand-600" /> Allocate to Client
          </button>
          <button
            onClick={() => openProductModal()}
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
                <div className="text-right space-y-2">
                  <div>
                    <p className="font-bold text-sm">{formatMoney(p.basePrice)}</p>
                    <p className="text-[11px] text-slate-400">GST {p.gstRate}% • v{p.defaultVersion}</p>
                  </div>
                  <div className="flex justify-end gap-1">
                    <button onClick={() => openProductModal(p)} title="Edit product / service" className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteProduct(p)} title="Delete product / service" className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-navy-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-brand-600" /> Pricing Plans
                  </span>
                  <button onClick={() => openPlanModal(p.id)} className="text-xs text-brand-600 font-medium hover:underline">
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
                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <p className="font-bold">{formatMoney(pl.sellingPrice)}</p>
                          <p className="text-[10px] text-slate-400">Renewal: {formatMoney(pl.renewalPrice)}</p>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <button onClick={() => openPlanModal(p.id, pl)} title="Edit plan" className="p-1 rounded text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button onClick={() => deletePlan(pl)} title="Deactivate plan" className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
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
                <th className="px-4 py-3 text-right">Actions</th>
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
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => openAllocModal(a)} title="Edit allocation" className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => deleteAllocation(a)} title="Remove allocation" className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Product Modal */}
      <Modal open={prodModal} onClose={() => setProdModal(false)} title={editingProductId ? 'Edit Product / Service' : 'Create Product or Digital Service'}>
        <form onSubmit={saveProduct} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Product / Service Name *</label>
            <input required placeholder="Product / Service Name *" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value, subCategory: e.target.value === 'SOFTWARE' ? 'JEWELLERY_ERP' : 'WEBSITE_DEVELOPMENT' })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                <option value="SOFTWARE">Software</option>
                <option value="DIGITAL_SERVICE">Digital Service</option>
              </select>
            </div>
            <SearchableSelect
              label="Sub-Category"
              value={prodForm.subCategory}
              onChange={(val) => setProdForm({ ...prodForm, subCategory: val })}
              options={(prodForm.category === 'SOFTWARE' ? SOFTWARE_SUBS : SERVICE_SUBS).map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              placeholder="Search sub-category..."
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Base Price (₹)</label>
              <input type="number" value={prodForm.basePrice} onChange={(e) => setProdForm({ ...prodForm, basePrice: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">GST %</label>
              <input type="number" value={prodForm.gstRate} onChange={(e) => setProdForm({ ...prodForm, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Default Version</label>
              <input value={prodForm.defaultVersion} onChange={(e) => setProdForm({ ...prodForm, defaultVersion: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <textarea placeholder="Description" value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" rows={2} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProdModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingProductId ? 'Save Changes' : 'Create'}</button>
          </div>
        </form>
      </Modal>

      {/* Add Plan Modal */}
      <Modal open={!!planModal} onClose={() => setPlanModal(null)} title={editingPlanId ? 'Edit Pricing Plan' : 'Add Pricing Plan'}>
        <form onSubmit={savePlan} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Plan Tier</label>
              <select value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['BASIC', 'STANDARD', 'PRO', 'BUSINESS', 'ENTERPRISE', 'DEMO', 'CUSTOM'].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Display Name</label>
              <input placeholder="e.g. Pro Multi-Store" value={planForm.displayName} onChange={(e) => setPlanForm({ ...planForm, displayName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Selling Price (₹)</label>
              <input type="number" placeholder="Selling Price" value={planForm.sellingPrice} onChange={(e) => setPlanForm({ ...planForm, sellingPrice: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Renewal Price (₹)</label>
              <input type="number" placeholder="Renewal Price" value={planForm.renewalPrice} onChange={(e) => setPlanForm({ ...planForm, renewalPrice: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Included Features (comma-separated)</label>
            <input placeholder="Comma-separated features" value={planForm.featuresText} onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPlanModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingPlanId ? 'Save Changes' : 'Add Plan'}</button>
          </div>
        </form>
      </Modal>

      {/* Allocate Software Modal */}
      <Modal open={allocModal} onClose={() => setAllocModal(false)} title={editingAllocId ? 'Edit Software Allocation' : 'Allocate Software / Service to Client'}>
        <form onSubmit={saveAllocation} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelect
              label="Client"
              required
              value={allocForm.clientId}
              onChange={(val) => setAllocForm({ ...allocForm, clientId: val })}
              options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: c.clientCode }))}
              placeholder="Search client..."
            />
            <SearchableSelect
              label="Product / Software"
              required
              value={allocForm.productId}
              onChange={(val) => setAllocForm({ ...allocForm, productId: val })}
              options={products.map((p) => ({ value: p.id, label: p.name, subLabel: formatMoney(p.basePrice) }))}
              placeholder="Search product..."
            />
            <div>
              <label className="block font-medium mb-1">Plan Given</label>
              <select value={allocForm.planGiven} onChange={(e) => setAllocForm({ ...allocForm, planGiven: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['BASIC', 'STANDARD', 'PRO', 'BUSINESS', 'ENTERPRISE', 'DEMO', 'CUSTOM'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Purchase Type</label>
              <select value={allocForm.purchaseType} onChange={(e) => setAllocForm({ ...allocForm, purchaseType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['PAID', 'DEMO', 'TRIAL'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">License Type</label>
              <select value={allocForm.licenseType} onChange={(e) => setAllocForm({ ...allocForm, licenseType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['YEARLY', 'MONTHLY', 'LIFETIME'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Selling Price (₹)</label>
              <input type="number" placeholder="Price (₹)" value={allocForm.sellingPrice} onChange={(e) => setAllocForm({ ...allocForm, sellingPrice: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Expiry Date</label>
              <input type="date" value={allocForm.expiryDate} onChange={(e) => setAllocForm({ ...allocForm, expiryDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <SearchableSelect
              label="Assigned Developer"
              value={allocForm.assignedDeveloperId}
              onChange={(val) => setAllocForm({ ...allocForm, assignedDeveloperId: val })}
              options={employees.map((e) => ({ value: e.id, label: e.fullName, subLabel: e.roleTitle }))}
              emptyOptionLabel="Unassigned"
              placeholder="Search developer..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAllocModal(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingAllocId ? 'Save Changes' : 'Allocate'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

