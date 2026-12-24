import React, { useEffect, useState } from 'react';
import { Save, Database, RotateCcw, Shield, Upload, MapPin, Download, AlertTriangle, Sparkles, Eye, EyeOff } from 'lucide-react';
import { apiRequest, downloadFile } from '../api/client';
import { useApp } from '../context/AppContext';
import { parseMapCoords, parseCoordsPair, resolveMapInput } from '../utils/mapCoords';
import { reverseGeocode } from '../utils/geocode';
import { StatusBadge } from '../components/ui/StatusBadge';

export function SettingsPage() {
  const { settings, refreshSettings, notify } = useApp();
  const [tab, setTab] = useState<'company' | 'users' | 'backup' | 'audit'>('company');
  const [form, setForm] = useState<any>({});
  const [users, setUsers] = useState<any[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [trash, setTrash] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [newUser, setNewUser] = useState({ fullName: '', email: '', password: '', role: 'SALES_EXECUTIVE' });
  const [newCategory, setNewCategory] = useState('');
  const [resetText, setResetText] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);

  useEffect(() => {
    const onMsg = async (ev: MessageEvent) => {
      if (ev.data?.type === 'OL_COMPANY_PIN') {
        const lat = Number(ev.data.lat);
        const lng = Number(ev.data.lng);
        const addr = await reverseGeocode(lat, lng);
        setForm((prev: any) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          googleMapsUrl: `https://maps.google.com/?q=${lat},${lng}`,
          ...(addr?.fullAddress ? { address: addr.fullAddress } : {}),
          ...(addr?.city ? { city: addr.city } : {}),
          ...(addr?.state ? { state: addr.state } : {}),
          ...(addr?.country ? { country: addr.country } : {}),
        }));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const loadSystemData = () => {
    apiRequest<any[]>('/auth/users').then(setUsers).catch(() => {});
    apiRequest<any[]>('/system/backups').then(setBackups).catch(() => {});
    apiRequest('/system/trash').then(setTrash).catch(() => {});
    apiRequest<any[]>('/system/audit-logs').then(setAuditLogs).catch(() => {});
  };

  useEffect(() => {
    loadSystemData();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    let finalMapsUrl = (form.googleMapsUrl || '').trim();
    let latVal = form.latitude !== undefined && form.latitude !== null ? Number(form.latitude) : null;
    let lngVal = form.longitude !== undefined && form.longitude !== null ? Number(form.longitude) : null;
    let updatedAddressFields: Record<string, string> = {};

    if (finalMapsUrl) {
      const resolved = await resolveMapInput(finalMapsUrl);
      finalMapsUrl = resolved.resolvedUrl;
      if (resolved.coords) {
        latVal = resolved.coords.lat;
        lngVal = resolved.coords.lng;
        const addr = await reverseGeocode(latVal, lngVal);
        if (addr) {
          if (addr.fullAddress) updatedAddressFields.address = addr.fullAddress;
          if (addr.city) updatedAddressFields.city = addr.city;
          if (addr.state) updatedAddressFields.state = addr.state;
          if (addr.country) updatedAddressFields.country = addr.country;
        }
      }
    }

    await apiRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        ...form,
        ...updatedAddressFields,
        googleMapsUrl: finalMapsUrl || null,
        defaultGstRate: Number(form.defaultGstRate),
        financialYearStartMonth: Number(form.financialYearStartMonth),
        latitude: latVal,
        longitude: lngVal,
      }),
    });
    await refreshSettings();
    notify('Business settings saved');
  };

  const uploadBranding = async (type: 'logo' | 'signature', file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    await apiRequest(`/settings/upload/${type}`, { method: 'POST', body: fd });
    await refreshSettings();
    notify(`${type === 'logo' ? 'Company logo' : 'Authorized signature'} uploaded`);
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/users', { method: 'POST', body: JSON.stringify(newUser) });
      notify('User account created');
      setNewUser({ fullName: '', email: '', password: '', role: 'SALES_EXECUTIVE' });
      loadSystemData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create user', 'error');
    }
  };

  const createBackup = async () => {
    await apiRequest('/system/backups', { method: 'POST' });
    notify('Database backup created');
    loadSystemData();
  };

  const companyMapQuery = (() => {
    const stored = (form.googleMapsUrl || '').trim();
    const coords = parseMapCoords(stored);
    if (coords) return coords;
    if (stored && !/^https?:\/\//i.test(stored)) return stored;
    return [form.address, form.city, form.state, form.country].filter(Boolean).join(', ');
  })();

  const restoreRecord = async (entityType: string, id: string) => {
    await apiRequest('/system/trash/restore', {
      method: 'POST',
      body: JSON.stringify({ entityType, id }),
    });
    notify(`${entityType} restored`);
    loadSystemData();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Business Settings, Security & Backup</h1>
        <p className="text-xs text-slate-500">Company identity, GST & numbering prefixes, RBAC user accounts, audit logs & database recovery.</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-navy-700 text-xs font-semibold">
        {[
          { id: 'company', label: 'Company & Tax Config' },
          { id: 'users', label: 'Users & Role Access' },
          { id: 'backup', label: 'Backups & Trash Recovery' },
          { id: 'audit', label: 'Audit Trail' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2.5 border-b-2 ${tab === t.id ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <form onSubmit={saveSettings} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-6 space-y-5 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Company Name" value={form.companyName || ''} onChange={(v) => setForm({ ...form, companyName: v })} />
            <Field label="Phone" value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} />
            <Field label="Email" value={form.email || ''} onChange={(v) => setForm({ ...form, email: v })} />
            <Field label="GSTIN" value={form.gstin || ''} onChange={(v) => setForm({ ...form, gstin: v })} />
            <Field label="PAN" value={form.pan || ''} onChange={(v) => setForm({ ...form, pan: v })} />
            <Field label="Website" value={form.website || ''} onChange={(v) => setForm({ ...form, website: v })} />
            <div className="md:col-span-2"><Field label="Registered Address" value={form.address || ''} onChange={(v) => setForm({ ...form, address: v })} /></div>
            <Field label="Home State (for CGST/SGST vs IGST)" value={form.state || ''} onChange={(v) => setForm({ ...form, state: v })} />
            <div className="md:col-span-3">
              <Field label="Company Google Maps URL" value={form.googleMapsUrl || ''} onChange={(v) => setForm({ ...form, googleMapsUrl: v })} />
              {form.googleMapsUrl && (
                <a href={form.googleMapsUrl} target="_blank" rel="noreferrer" className="inline-block mt-1 text-brand-600 font-semibold hover:underline">
                  Open company location in Google Maps
                </a>
              )}
              {companyMapQuery && (
                <iframe
                  title="Company location map"
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(companyMapQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`}
                  className="w-full h-56 mt-2 rounded-lg border border-slate-200 dark:border-navy-700"
                  loading="lazy"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-navy-700">
            <Field label="Bank Name" value={form.bankName || ''} onChange={(v) => setForm({ ...form, bankName: v })} />
            <Field label="Account Number" value={form.bankAccountNumber || ''} onChange={(v) => setForm({ ...form, bankAccountNumber: v })} />
            <Field label="IFSC Code" value={form.bankIfsc || ''} onChange={(v) => setForm({ ...form, bankIfsc: v })} />
            <Field label="UPI ID" value={form.upiId || ''} onChange={(v) => setForm({ ...form, upiId: v })} />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-4 border-t border-slate-200 dark:border-navy-700">
            <Field label="Default GST %" type="number" value={String(form.defaultGstRate ?? 18)} onChange={(v) => setForm({ ...form, defaultGstRate: Number(v) })} />
            <Field label="Default Currency" value={form.defaultCurrency || 'INR'} onChange={(v) => setForm({ ...form, defaultCurrency: v })} />
            <Field label="Invoice Prefix" value={form.invoicePrefix || 'OL-INV'} onChange={(v) => setForm({ ...form, invoicePrefix: v })} />
            <Field label="Quotation Prefix" value={form.quotationPrefix || 'OL-Q'} onChange={(v) => setForm({ ...form, quotationPrefix: v })} />
            <Field label="PO Prefix" value={form.poPrefix || 'OL-PO'} onChange={(v) => setForm({ ...form, poPrefix: v })} />
          </div>

          {/* Logo & Signature Uploads with Live Previews (Stored persistently in DB) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-navy-700">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-navy-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {form.logoUrl ? (
                  <img src={form.logoUrl} alt="Company Logo" className="w-12 h-12 object-contain rounded border bg-white p-1" />
                ) : (
                  <div className="w-12 h-12 rounded border border-dashed flex items-center justify-center text-[10px] text-slate-400">No Logo</div>
                )}
                <div>
                  <p className="font-semibold">Company Logo</p>
                  <p className="text-[10px] text-slate-400">Saved in database (max 2MB)</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-800">
                  <Upload className="w-3.5 h-3.5 text-brand-600" /> Upload
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadBranding('logo', e.target.files[0])} />
                </label>
                {form.logoUrl && (
                  <button type="button" onClick={async () => { await apiRequest('/settings/upload/logo', { method: 'DELETE' }); await refreshSettings(); notify('Logo removed', 'info'); }} className="px-2 py-1.5 rounded-lg border text-red-500">
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-navy-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {form.signatureUrl ? (
                  <img src={form.signatureUrl} alt="Authorized Signature" className="w-20 h-12 object-contain rounded border bg-white p-1" />
                ) : (
                  <div className="w-20 h-12 rounded border border-dashed flex items-center justify-center text-[10px] text-slate-400">No Sign</div>
                )}
                <div>
                  <p className="font-semibold">Authorized Signature</p>
                  <p className="text-[10px] text-slate-400">Saved in database (max 2MB)</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-800">
                  <Upload className="w-3.5 h-3.5 text-brand-600" /> Upload
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadBranding('signature', e.target.files[0])} />
                </label>
                {form.signatureUrl && (
                  <button type="button" onClick={async () => { await apiRequest('/settings/upload/signature', { method: 'DELETE' }); await refreshSettings(); notify('Signature removed', 'info'); }} className="px-2 py-1.5 rounded-lg border text-red-500">
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Custom Client Categories */}
          <div className="pt-4 border-t border-slate-200 dark:border-navy-700 space-y-2">
            <p className="font-semibold">Custom Client Categories</p>
            <div className="flex gap-2">
              <input placeholder="e.g. Automobile Showroom" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
              <button
                type="button"
                onClick={() => {
                  if (!newCategory.trim()) return;
                  setForm({ ...form, customClientCategories: [...(form.customClientCategories || []), newCategory.trim()] });
                  setNewCategory('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-white font-semibold"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(form.customClientCategories || []).map((c: string) => (
                <span key={c} className="px-2 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-600">{c}</span>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-navy-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-brand-600" /> Company Google Map Pin-Point Location
              </p>
              <button
                type="button"
                onClick={() => {
                  navigator.geolocation?.getCurrentPosition(
                    async (pos) => {
                      const lat = pos.coords.latitude;
                      const lng = pos.coords.longitude;
                      const addr = await reverseGeocode(lat, lng);
                      setForm((prev: any) => ({
                        ...prev,
                        latitude: lat,
                        longitude: lng,
                        googleMapsUrl: `https://maps.google.com/?q=${lat},${lng}`,
                        ...(addr?.fullAddress ? { address: addr.fullAddress } : {}),
                        ...(addr?.city ? { city: addr.city } : {}),
                        ...(addr?.state ? { state: addr.state } : {}),
                        ...(addr?.country ? { country: addr.country } : {}),
                      }));
                      notify('Pinned current GPS location & synced address');
                    },
                    () => notify('Unable to read GPS location in browser', 'error')
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 font-semibold hover:bg-slate-50 dark:hover:bg-navy-800"
              >
                Use Current GPS
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Field label="Latitude" type="number" value={String(form.latitude ?? 12.9716)} onChange={(v) => setForm({ ...form, latitude: Number(v) })} />
              <Field label="Longitude" type="number" value={String(form.longitude ?? 77.5946)} onChange={(v) => setForm({ ...form, longitude: Number(v) })} />
              <Field
                label="Google Maps URL"
                value={form.googleMapsUrl || ''}
                onChange={(v) => {
                  const parsed = parseCoordsPair(v);
                  setForm({
                    ...form,
                    googleMapsUrl: v,
                    ...(parsed ? { latitude: parsed.lat, longitude: parsed.lng } : {}),
                  });
                }}
              />
            </div>
            <div className="h-56 w-full rounded-xl overflow-hidden border border-slate-200 dark:border-navy-700">
              <iframe
                title="Company Map Pin Picker"
                className="w-full h-full border-0"
                srcDoc={`<!DOCTYPE html><html><head><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"/><script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script><style>html,body,#map{height:100%;margin:0;}</style></head><body><div id="map"></div><script>var lat=${Number(form.latitude ?? 12.9716)};var lng=${Number(form.longitude ?? 77.5946)};var map=L.map('map').setView([lat,lng],14);L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',{maxZoom:20}).addTo(map);var m=L.marker([lat,lng]).addTo(map);map.on('click',function(e){m.setLatLng(e.latlng);window.parent.postMessage({type:'OL_COMPANY_PIN',lat:e.latlng.lat,lng:e.latlng.lng},'*');});</script></body></html>`}
              />
            </div>
          </div>

          {/* Gemini AI Copilot & Permissions */}
          <div className="pt-4 border-t border-slate-200 dark:border-navy-700 space-y-3">
            <p className="font-semibold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-brand-600" /> Gemini AI Copilot & Control Permissions
            </p>
            <p className="text-[11px] text-slate-500">
              Configure the Google Gemini API key (Gemini 4 Hydrogen) and choose which actions the Web AI Copilot is allowed to perform across your software.
            </p>
            <div>
              <label className="block font-medium mb-1">Gemini API Key</label>
              <div className="flex gap-2">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  placeholder="AIza..."
                  value={form.geminiApiKey || ''}
                  onChange={(e) => setForm({ ...form, geminiApiKey: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 hover:bg-slate-50 dark:hover:bg-navy-800"
                  title={showGeminiKey ? 'Hide key' : 'Show key'}
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {[
                { key: 'read', label: 'Read Analytics & Search Records' },
                { key: 'create', label: 'Create Clients, Quotes, Tasks, Products' },
                { key: 'edit', label: 'Edit / Update Records, Statuses & Settings' },
                { key: 'finance', label: 'Financial & Billing Edits (Invoices, Payments, Expenses)' },
                { key: 'delete', label: 'Delete / Move Records to Trash' },
              ].map((perm) => {
                const perms = form.aiPermissions || { read: true, create: true, edit: true, delete: false, finance: true };
                return (
                  <label key={perm.key} className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-navy-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-950/60">
                    <input
                      type="checkbox"
                      checked={Boolean(perms[perm.key])}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          aiPermissions: { ...perms, [perm.key]: e.target.checked },
                        })
                      }
                      className="mt-0.5"
                    />
                    <span>{perm.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-brand-600 text-white font-semibold">
              <Save className="w-4 h-4" /> Save Configuration
            </button>
          </div>
        </form>
      )}

      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <form onSubmit={createUser} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold flex items-center gap-2"><Shield className="w-4 h-4 text-brand-600" /> Create User Account</h3>
            <input required placeholder="Full Name *" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input required type="email" placeholder="Email *" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input required type="password" placeholder="Password *" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'DEVELOPER', 'MARKETER', 'HR_MANAGER'].map((r) => (
                <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <button type="submit" className="w-full py-2 rounded-lg bg-brand-600 text-white font-semibold">Create User</button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
            <h3 className="text-sm font-bold mb-3">Authorized Team Accounts</h3>
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 dark:border-navy-700 text-slate-500">
                <tr><th className="py-2">Name</th><th className="py-2">Email</th><th className="py-2">Role</th><th className="py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 font-semibold">{u.fullName}</td>
                    <td className="py-2">{u.email}</td>
                    <td className="py-2">{u.role.replace(/_/g, ' ')}</td>
                    <td className="py-2"><StatusBadge status={u.isActive ? 'ACTIVE' : 'LOST'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-5 text-xs">
          {/* Import / Export All Data */}
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold">Import & Export Web App Data</h3>
            <p className="text-slate-500">Export your entire database as a portable JSON file or CSV sheets, or import a previously exported JSON file.</p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => downloadFile('/system/export-all', `omniverse-full-export-${new Date().toISOString().slice(0, 10)}.json`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold"
              >
                <Download className="w-4 h-4" /> Export Full Data (JSON)
              </button>
              <button
                type="button"
                onClick={() => downloadFile('/system/export/clients', 'omniverse-clients.csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-semibold"
              >
                Export Clients CSV
              </button>
              <button
                type="button"
                onClick={() => downloadFile('/system/export/invoices', 'omniverse-invoices.csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-semibold"
              >
                Export Invoices CSV
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold cursor-pointer">
                <Upload className="w-4 h-4" /> Import JSON Data
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const json = JSON.parse(text);
                      const res = await apiRequest<{ message: string; imported: Record<string, number> }>('/system/import-all', {
                        method: 'POST',
                        body: JSON.stringify(json),
                      });
                      notify(`Imported: ${JSON.stringify(res.imported)}`);
                      loadSystemData();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Import failed', 'error');
                    }
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold flex items-center gap-2"><Database className="w-4 h-4 text-brand-600" /> Database Backups</h3>
                <button onClick={createBackup} className="px-3 py-1.5 rounded-lg bg-brand-600 text-white font-semibold">Create Backup Now</button>
              </div>
              {backups.map((b) => (
                <div key={b.id} className="flex justify-between items-center py-2 border-b border-slate-100 dark:border-navy-800">
                  <div>
                    <p className="font-mono font-semibold">{b.fileName}</p>
                    <p className="text-slate-400">{(b.sizeBytes / 1024).toFixed(1)} KB • {new Date(b.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                  <button
                    onClick={async () => {
                      if (!confirm('Restore database from this backup?')) return;
                      await apiRequest(`/system/backups/${b.id}/restore`, { method: 'POST' });
                      notify('Database restored');
                    }}
                    className="px-2.5 py-1 rounded border text-amber-600 font-semibold"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2"><RotateCcw className="w-4 h-4 text-emerald-600" /> Deleted Record Recovery</h3>
              {trash && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {trash.clients?.map((c: any) => (
                    <div key={c.id} className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-navy-800">
                      <span>Client: {c.companyName} ({c.clientCode})</span>
                      <button onClick={() => restoreRecord('Client', c.id)} className="text-brand-600 font-semibold">Restore</button>
                    </div>
                  ))}
                  {trash.quotations?.map((q: any) => (
                    <div key={q.id} className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-navy-800">
                      <span>Quotation: {q.quotationNumber}</span>
                      <button onClick={() => restoreRecord('Quotation', q.id)} className="text-brand-600 font-semibold">Restore</button>
                    </div>
                  ))}
                  {trash.invoices?.map((inv: any) => (
                    <div key={inv.id} className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-navy-800">
                      <span>Invoice: {inv.invoiceNumber}</span>
                      <button onClick={() => restoreRecord('Invoice', inv.id)} className="text-brand-600 font-semibold">Restore</button>
                    </div>
                  ))}
                  {trash.expenses?.map((e: any) => (
                    <div key={e.id} className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-navy-800">
                      <span>Expense: {e.title}</span>
                      <button onClick={() => restoreRecord('Expense', e.id)} className="text-brand-600 font-semibold">Restore</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Danger Zone: Wipe Everything */}
          <div className="bg-red-50/70 dark:bg-red-950/20 border border-red-300 dark:border-red-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Danger Zone: Wipe All Website Data
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              This permanently erases all clients, leads, quotations, purchase orders, invoices, payments, expenses, employees, payroll, projects, and analytics while preserving your Owner account and company settings. Type <b>RESET</b> below to proceed.
            </p>
            <div className="flex flex-wrap gap-2 items-center">
              <input
                placeholder="Type RESET to confirm"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                className="px-3 py-2 rounded-lg border border-red-300 dark:border-red-700 bg-white dark:bg-navy-950 font-mono"
              />
              <button
                type="button"
                disabled={resetText.trim() !== 'RESET'}
                onClick={async () => {
                  try {
                    const res = await apiRequest<{ message: string }>('/system/reset', {
                      method: 'POST',
                      body: JSON.stringify({ confirmation: resetText.trim() }),
                    });
                    notify(res.message);
                    setResetText('');
                    loadSystemData();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Reset failed', 'error');
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-40"
              >
                Wipe Everything Now
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500 uppercase">
              <tr><th className="px-4 py-3">Timestamp</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Summary</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 text-slate-400">{new Date(l.createdAt).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-2.5 font-medium">{l.user?.fullName || 'System'}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={l.action} /></td>
                  <td className="px-4 py-2.5">{l.entityType}</td>
                  <td className="px-4 py-2.5">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <div>
      <label className="block font-medium mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
      />
    </div>
  );
}

