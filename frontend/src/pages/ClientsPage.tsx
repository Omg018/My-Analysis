import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Eye, CheckCircle2, Trash2, Pencil, MessageCircle, CalendarCheck, Phone } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp, buildDateQueryParams } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { WhatsAppFollowUpModal, QuickFollowUpTrackerModal, FollowUpClientTarget } from '../components/crm/WhatsAppFollowUpModal';
import { resolveMapInput, parseCoordsPair, haversineKm } from '../utils/mapCoords';
import { reverseGeocode } from '../utils/geocode';

export interface ClientRow {
  id: string;
  clientCode: string;
  companyName: string;
  ownerName?: string;
  primaryMobile: string;
  whatsappNumber?: string | null;
  email?: string;
  city?: string;
  state?: string;
  country: string;
  googleMapsUrl?: string | null;
  distanceKm?: number | null;
  travelTimeMinutes?: number | null;
  locationType?: string;
  businessCategory: string;
  customCategory?: string;
  clientSize: string;
  isLead: boolean;
  status: string;
  leadSource: string;
  notes?: string | null;
  creditLimit: number;
  totalBilled: number;
  outstandingBalance: number;
  lastFollowedAt?: string | null;
  interactionCount?: number;
  interactions?: {
    id: string;
    type: string;
    subject: string;
    outcome?: string | null;
    interactionDate: string;
  }[];
  followUps?: {
    id: string;
    title: string;
    dueDate: string;
    priority: string;
  }[];
  assignedSalesperson?: { id: string; fullName: string } | null;
}

const CATEGORIES = [
  'RETAIL_SHOP', 'MEDICAL_STORE', 'JEWELLERY_SHOP', 'HOTEL_RESTAURANT',
  'CONSTRUCTION_COMPANY', 'ELECTRICAL_SHOP', 'FOOTWEAR_SHOP', 'GRAPHICS_PRINTING_SHOP',
  'SUPERMARKET_GROCERY', 'MANUFACTURING', 'WHOLESALER_DISTRIBUTOR',
  'EDUCATIONAL_INSTITUTION', 'INDIVIDUAL_CUSTOMER', 'OTHER',
];

const LEAD_SOURCES = [
  'GOOGLE_MAPS', 'DIRECT_VISIT', 'WEBSITE', 'REFERRAL', 'WHATSAPP',
  'INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'COLD_CALLING', 'EXISTING_CUSTOMER',
  'ADVERTISEMENT', 'OTHER',
];

const STATUSES = [
  'NEW_LEAD', 'CONTACTED', 'INTERESTED', 'MEETING_SCHEDULED', 'DEMO_GIVEN',
  'QUOTATION_SENT', 'NEGOTIATION', 'CONVERTED_CUSTOMER', 'NOT_INTERESTED',
  'LOST', 'FOLLOW_UP_REQUIRED',
];

export function ClientsPage({
  leadsOnly = false,
  refreshKey = 0,
  onFollowUpLogged,
}: {
  leadsOnly?: boolean;
  refreshKey?: number;
  onFollowUpLogged?: () => void;
}) {
  const { dateFilter, formatMoney, notify, settings } = useApp();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [employees, setEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [partners, setPartners] = useState<{ id: string; name: string; shopName?: string }[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [waTarget, setWaTarget] = useState<FollowUpClientTarget | null>(null);
  const [trackTarget, setTrackTarget] = useState<FollowUpClientTarget | null>(null);

  const makeBlankForm = () => ({
    companyName: '',
    ownerName: '',
    contactPerson: '',
    primaryMobile: '',
    alternateMobile: '',
    whatsappNumber: '',
    email: '',
    website: '',
    gstin: '',
    pan: '',
    businessType: '',
    industry: '',
    businessDescription: '',
    fullAddress: '',
    area: '',
    city: '',
    district: '',
    state: 'Karnataka',
    country: 'India',
    pinCode: '',
    googleMapsUrl: '',
    latitude: '',
    longitude: '',
    distanceKm: 0,
    travelTimeMinutes: 0,
    locationType: 'SAME_CITY',
    marketScope: 'LOCAL',
    clientSize: 'SMALL',
    businessCategory: 'RETAIL_SHOP',
    customCategory: '',
    isLead: leadsOnly,
    status: leadsOnly ? 'NEW_LEAD' : 'CONVERTED_CUSTOMER',
    leadSource: 'DIRECT_VISIT',
    creditLimit: 0,
    creditPeriodDays: 30,
    assignedSalespersonId: '',
    assignedDeveloperId: '',
    referralPartnerId: '',
    campaignId: '',
    notes: '',
  });
  const [form, setForm] = useState(makeBlankForm);

  const loadData = async () => {
    const params = buildDateQueryParams(dateFilter);
    if (leadsOnly) params.set('isLead', 'true');
    if (statusFilter) params.set('status', statusFilter);
    if (catFilter) params.set('category', catFilter);
    const res = await apiRequest<{ items: ClientRow[] }>(`/clients?${params.toString()}`);
    setClients(res.items);
  };

  useEffect(() => {
    loadData();
  }, [leadsOnly, statusFilter, catFilter, dateFilter, refreshKey]);

  useEffect(() => {
    apiRequest<{ id: string; fullName: string }[]>('/employees').then(setEmployees).catch(() => {});
    apiRequest<{ id: string; name: string; shopName?: string }[]>('/commissions/partners').then(setPartners).catch(() => {});
    apiRequest<{ id: string; name: string }[]>('/marketing/campaigns').then(setCampaigns).catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(makeBlankForm());
    setModalOpen(true);
  };

  const openEdit = (r: ClientRow) => {
    const row = r as any;
    setEditingId(r.id);
    setForm((prev: any) => ({
      ...prev,
      ...row,
      email: row.email || '',
      googleMapsUrl: row.googleMapsUrl || '',
      latitude: row.latitude ?? '',
      longitude: row.longitude ?? '',
      distanceKm: row.distanceKm || 0,
      travelTimeMinutes: row.travelTimeMinutes || 0,
      locationType: row.locationType || 'SAME_CITY',
      assignedSalespersonId: r.assignedSalesperson?.id || row.assignedSalespersonId || '',
      assignedDeveloperId: row.assignedDeveloper?.id || row.assignedDeveloperId || '',
      referralPartnerId: row.referralPartnerId || '',
      campaignId: row.campaignId || '',
    }));
    setModalOpen(true);
  };

  const syncAddressFromMap = async (rawInput?: string) => {
    const rawUrl = (rawInput ?? form.googleMapsUrl ?? '').trim();
    let coords =
      rawUrl
        ? (await resolveMapInput(rawUrl)).coords
        : form.latitude !== '' && form.longitude !== ''
        ? { lat: Number(form.latitude), lng: Number(form.longitude) }
        : null;
    if (!coords) {
      notify('Enter a Google Maps link or Latitude/Longitude first', 'info');
      return;
    }
    const addr = await reverseGeocode(coords.lat, coords.lng);
    const officeCoords =
      settings?.latitude != null && settings?.longitude != null
        ? { lat: Number(settings.latitude), lng: Number(settings.longitude) }
        : parseCoordsPair(settings?.googleMapsUrl || '');
    const dist = officeCoords ? Number(haversineKm(officeCoords, coords).toFixed(1)) : form.distanceKm;

    setForm((prev: any) => ({
      ...prev,
      latitude: String(coords!.lat),
      longitude: String(coords!.lng),
      distanceKm: dist,
      ...(addr?.fullAddress ? { fullAddress: addr.fullAddress } : {}),
      ...(addr?.area ? { area: addr.area } : {}),
      ...(addr?.city ? { city: addr.city } : {}),
      ...(addr?.district ? { district: addr.district } : {}),
      ...(addr?.state ? { state: addr.state } : {}),
      ...(addr?.country ? { country: addr.country } : {}),
      ...(addr?.pinCode ? { pinCode: addr.pinCode } : {}),
    }));
    notify(addr?.city ? `Location updated from map (${addr.city}, ${addr.state})` : 'Coordinates updated from map');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let finalMapUrl = (form.googleMapsUrl || '').trim();
    let latNum = form.latitude === '' || form.latitude === null ? null : Number(form.latitude);
    let lngNum = form.longitude === '' || form.longitude === null ? null : Number(form.longitude);
    let distKm = Number(form.distanceKm) || 0;

    if (finalMapUrl) {
      const resolved = await resolveMapInput(finalMapUrl);
      finalMapUrl = resolved.resolvedUrl;
      if (resolved.coords) {
        latNum = resolved.coords.lat;
        lngNum = resolved.coords.lng;
        const officeCoords =
          settings?.latitude != null && settings?.longitude != null
            ? { lat: Number(settings.latitude), lng: Number(settings.longitude) }
            : parseCoordsPair(settings?.googleMapsUrl || '');
        if (officeCoords && distKm === 0) {
          distKm = Number(haversineKm(officeCoords, resolved.coords).toFixed(1));
        }
        const addr = await reverseGeocode(resolved.coords.lat, resolved.coords.lng);
        if (addr) {
          if (!form.city && addr.city) form.city = addr.city;
          if (!form.fullAddress && addr.fullAddress) form.fullAddress = addr.fullAddress;
          if (!form.area && addr.area) form.area = addr.area;
          if (!form.district && addr.district) form.district = addr.district;
          if ((!form.state || form.state === 'Karnataka') && addr.state) form.state = addr.state;
          if (!form.pinCode && addr.pinCode) form.pinCode = addr.pinCode;
          if (addr.country) form.country = addr.country;
        }
      }
    }

    const payload = {
      ...form,
      googleMapsUrl: finalMapUrl || null,
      latitude: latNum,
      longitude: lngNum,
      distanceKm: distKm,
      travelTimeMinutes: Number(form.travelTimeMinutes) || 0,
      creditLimit: Number(form.creditLimit) || 0,
      creditPeriodDays: Number(form.creditPeriodDays) || 30,
      assignedSalespersonId: form.assignedSalespersonId || null,
      assignedDeveloperId: form.assignedDeveloperId || null,
      referralPartnerId: form.referralPartnerId || null,
      campaignId: form.campaignId || null,
    };
    try {
      if (editingId) {
        await apiRequest(`/clients/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify('Client updated successfully');
      } else {
        await apiRequest('/clients', { method: 'POST', body: JSON.stringify(payload) });
        notify(leadsOnly ? 'Lead registered successfully' : 'Client registered successfully');
      }
      setModalOpen(false);
      setEditingId(null);
      setForm(makeBlankForm());
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : `Failed to ${editingId ? 'update' : 'create'} client`, 'error');
    }
  };

  const handleConvert = async (id: string) => {
    try {
      await apiRequest(`/clients/${id}/convert`, { method: 'POST', body: JSON.stringify({}) });
      notify('Lead converted to active customer');
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to convert lead', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Move this record to trash?')) return;
    await apiRequest(`/clients/${id}`, { method: 'DELETE' });
    notify('Moved to trash', 'info');
    loadData();
  };

  const columns: ColumnDef<ClientRow>[] = [
    {
      key: 'clientCode',
      header: 'ID',
      render: (r) => <span className="font-mono text-xs font-semibold text-brand-600">{r.clientCode}</span>,
      sortValue: (r) => r.clientCode,
      csvValue: (r) => r.clientCode,
    },
    {
      key: 'companyName',
      header: 'Company / Shop',
      render: (r) => (
        <div>
          <Link to={`/clients/${r.id}`} className="font-semibold hover:text-brand-600">
            {r.companyName}
          </Link>
          <p className="text-xs text-slate-400">{r.ownerName || r.primaryMobile}</p>
        </div>
      ),
      sortValue: (r) => r.companyName,
      csvValue: (r) => r.companyName,
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => (
        <span className="text-xs">{(r.customCategory || r.businessCategory).replace(/_/g, ' ')}</span>
      ),
      csvValue: (r) => r.customCategory || r.businessCategory,
    },
    {
      key: 'location',
      header: 'Location',
      render: (r) => <span className="text-xs">{[r.city, r.state].filter(Boolean).join(', ') || r.country}</span>,
      csvValue: (r) => [r.city, r.state, r.country].filter(Boolean).join(', '),
    },
    {
      key: 'distance',
      header: 'Distance',
      render: (r) => (
        <span className="text-xs">
          {r.distanceKm ? `${r.distanceKm} KM` : '-'}
          {r.travelTimeMinutes ? <span className="text-slate-400"> · {r.travelTimeMinutes} min</span> : null}
        </span>
      ),
      sortValue: (r) => r.distanceKm || 0,
      csvValue: (r) => r.distanceKm || 0,
    },
    {
      key: 'leadSource',
      header: 'Source',
      render: (r) => <span className="text-xs">{r.leadSource.replace(/_/g, ' ')}</span>,
      csvValue: (r) => r.leadSource,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
      csvValue: (r) => r.status,
    },
    {
      key: 'followUpTracking',
      header: 'Followed / Next Due',
      render: (r) => {
        const lastDate = r.lastFollowedAt ? new Date(r.lastFollowedAt) : null;
        const nextDue = r.followUps?.[0]?.dueDate ? new Date(r.followUps[0].dueDate) : null;
        const isOverdue = nextDue ? nextDue < new Date(new Date().setHours(0, 0, 0, 0)) : false;
        return (
          <div className="text-[11px] space-y-0.5">
            {lastDate ? (
              <p className="font-medium text-emerald-700 dark:text-emerald-400">
                Followed: {lastDate.toLocaleDateString('en-IN')}
                {r.interactionCount ? ` (${r.interactionCount}x)` : ''}
              </p>
            ) : (
              <p className="text-slate-400">Not followed yet</p>
            )}
            {nextDue && (
              <p className={isOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                {isOverdue ? 'Overdue: ' : 'Next: '}
                {nextDue.toLocaleDateString('en-IN')}
              </p>
            )}
          </div>
        );
      },
      sortValue: (r) => r.lastFollowedAt || '',
      csvValue: (r) => (r.lastFollowedAt ? new Date(r.lastFollowedAt).toLocaleDateString('en-IN') : ''),
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (r) => (
        <span className={`font-semibold ${r.outstandingBalance > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
          {formatMoney(r.outstandingBalance)}
        </span>
      ),
      sortValue: (r) => r.outstandingBalance,
      csvValue: (r) => r.outstandingBalance,
    },
  ];

  const allCategories = [...CATEGORIES, ...(settings?.customClientCategories || [])];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{leadsOnly ? 'Leads Pipeline' : 'CRM & Clients'}</h1>
          <p className="text-xs text-slate-500">
            {leadsOnly
              ? 'Manage prospective leads, track statuses, and confirm conversions.'
              : 'Complete customer directory with location intelligence, credit limits & 360° profiles.'}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-44 text-xs">
            <SearchableSelect
              label="Filter Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              emptyOptionLabel="All Statuses"
              placeholder="Status..."
            />
          </div>
          <div className="w-48 text-xs">
            <SearchableSelect
              label="Filter Category"
              value={catFilter}
              onChange={setCatFilter}
              options={allCategories.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
              emptyOptionLabel="All Categories"
              placeholder="Category..."
            />
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" /> {leadsOnly ? 'Add Lead' : 'Add Client / Lead'}
          </button>
        </div>
      </div>

      <DataTable
        data={clients}
        columns={columns}
        searchPlaceholder="Search by ID, company, mobile, city, GSTIN..."
        searchFilter={(r, q) =>
          [r.clientCode, r.companyName, r.ownerName, r.primaryMobile, r.city, r.businessCategory]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        }
        exportFilename={leadsOnly ? 'omniverse-leads' : 'omniverse-clients'}
        actions={(r) => (
          <div className="inline-flex items-center gap-1">
            <button
              onClick={() => setWaTarget(r)}
              title="Send WhatsApp Follow-up (Are you interested? / Templates)"
              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
            >
              <MessageCircle className="w-4 h-4" />
            </button>
            <button
              onClick={() => setTrackTarget(r)}
              title="Track Follow-up Date & History"
              className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/30"
            >
              <CalendarCheck className="w-4 h-4" />
            </button>
            {r.primaryMobile && (
              <a
                href={`tel:${r.primaryMobile}`}
                title={`Call ${r.primaryMobile}`}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:hover:bg-navy-800"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
            {r.isLead && (
              <button
                onClick={() => handleConvert(r.id)}
                title="Confirm Lead Conversion"
                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
              >
                <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
            <Link
              to={`/clients/${r.id}`}
              title="View 360° Profile"
              className="p-1.5 rounded-lg text-brand-600 hover:bg-brand-50 dark:hover:bg-navy-800"
            >
              <Eye className="w-4 h-4" />
            </Link>
            <button
              onClick={() => openEdit(r)}
              title="Edit Client"
              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleDelete(r.id)}
              title="Move to Trash"
              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Client / Lead' : leadsOnly ? 'Register New Lead' : 'Register Client / Prospective Lead'}
        subtitle={editingId ? 'Update any detail – including the Google Maps link and distance.' : 'Unique Client ID is generated automatically. Leads remain leads until confirmed.'}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Input label="Company / Shop / Customer Name *" required value={form.companyName} onChange={(v) => setForm({ ...form, companyName: v })} />
            <Input label="Owner Name" value={form.ownerName} onChange={(v) => setForm({ ...form, ownerName: v })} />
            <Input label="Contact Person" value={form.contactPerson} onChange={(v) => setForm({ ...form, contactPerson: v })} />
            <Input label="Primary Mobile *" required value={form.primaryMobile} onChange={(v) => setForm({ ...form, primaryMobile: v })} />
            <Input label="WhatsApp Number" value={form.whatsappNumber} onChange={(v) => setForm({ ...form, whatsappNumber: v })} />
            <Input label="Email Address" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} />
            <Input label="GSTIN" value={form.gstin} onChange={(v) => setForm({ ...form, gstin: v })} />
            <Input label="PAN (Optional)" value={form.pan} onChange={(v) => setForm({ ...form, pan: v })} />
            <Input label="Website" value={form.website} onChange={(v) => setForm({ ...form, website: v })} />
          </div>

          <div className="border-t border-slate-200 dark:border-navy-700 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="font-semibold text-sm">Location & Distance</p>
              <button
                type="button"
                onClick={() => syncAddressFromMap()}
                className="px-2.5 py-1 rounded-lg border border-brand-500/40 bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold hover:bg-brand-100"
              >
                Update Address from Map Pin
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <Input label="Full Address" value={form.fullAddress} onChange={(v) => setForm({ ...form, fullAddress: v })} />
              </div>
              <Input label="Area / Locality" value={form.area} onChange={(v) => setForm({ ...form, area: v })} />
              <Input label="PIN Code" value={form.pinCode} onChange={(v) => setForm({ ...form, pinCode: v })} />
              <Input label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
              <Input label="District" value={form.district} onChange={(v) => setForm({ ...form, district: v })} />
              <Input label="State" value={form.state} onChange={(v) => setForm({ ...form, state: v })} />
              <Input label="Country" value={form.country} onChange={(v) => setForm({ ...form, country: v })} />
              <Input label="Google Maps URL / Coords" value={form.googleMapsUrl} onChange={(v) => setForm({ ...form, googleMapsUrl: v })} />
              <Input label="Latitude (for map pin)" type="number" value={String(form.latitude ?? '')} onChange={(v) => setForm({ ...form, latitude: v })} />
              <Input label="Longitude (for map pin)" type="number" value={String(form.longitude ?? '')} onChange={(v) => setForm({ ...form, longitude: v })} />
              <Input label="Distance from HQ (KM)" type="number" value={String(form.distanceKm)} onChange={(v) => setForm({ ...form, distanceKm: Number(v) })} />
              <Input label="Travel Time (min)" type="number" value={String(form.travelTimeMinutes)} onChange={(v) => setForm({ ...form, travelTimeMinutes: Number(v) })} />
              <Select label="Location Type" value={form.locationType} onChange={(v) => setForm({ ...form, locationType: v })} options={['SAME_CITY', 'NEARBY_CITY', 'OUT_OF_CITY', 'OUT_OF_STATE', 'OUT_OF_COUNTRY']} />
              <Select label="Market Scope" value={form.marketScope} onChange={(v) => setForm({ ...form, marketScope: v })} options={['LOCAL', 'DOMESTIC', 'INTERNATIONAL']} />
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-navy-700 pt-4">
            <p className="font-semibold text-sm mb-3">Classification, CRM & Credit</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <SearchableSelect
                label="Business Category"
                value={form.businessCategory}
                onChange={(v) => setForm({ ...form, businessCategory: v })}
                options={allCategories.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
                placeholder="Search category..."
              />
              <Input label="Custom Category (if Other)" value={form.customCategory} onChange={(v) => setForm({ ...form, customCategory: v })} />
              <Select label="Client Size" value={form.clientSize} onChange={(v) => setForm({ ...form, clientSize: v })} options={['SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE']} />
              <SearchableSelect
                label="Lead Source"
                value={form.leadSource}
                onChange={(v) => setForm({ ...form, leadSource: v })}
                options={LEAD_SOURCES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
                placeholder="Search source..."
              />
              <Select label="CRM Status" value={form.status} onChange={(v) => setForm({ ...form, status: v, isLead: v !== 'CONVERTED_CUSTOMER' })} options={STATUSES} />
              <Input label="Credit Limit (₹)" type="number" value={String(form.creditLimit)} onChange={(v) => setForm({ ...form, creditLimit: Number(v) })} />
              <Input label="Credit Period (Days)" type="number" value={String(form.creditPeriodDays)} onChange={(v) => setForm({ ...form, creditPeriodDays: Number(v) })} />
              <SearchableSelect
                label="Assigned Salesperson"
                value={form.assignedSalespersonId}
                onChange={(v) => setForm({ ...form, assignedSalespersonId: v })}
                options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
                emptyOptionLabel="Unassigned"
                placeholder="Search employee..."
              />
              <SearchableSelect
                label="Assigned Developer"
                value={form.assignedDeveloperId}
                onChange={(v) => setForm({ ...form, assignedDeveloperId: v })}
                options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
                emptyOptionLabel="Unassigned"
                placeholder="Search developer..."
              />
              <SearchableSelect
                label="Referral Partner"
                value={form.referralPartnerId}
                onChange={(v) => setForm({ ...form, referralPartnerId: v })}
                options={partners.map((p) => ({ value: p.id, label: p.name, subLabel: p.shopName || 'Partner' }))}
                emptyOptionLabel="None"
                placeholder="Search partner..."
              />
              <SearchableSelect
                label="Marketing Campaign"
                value={form.campaignId}
                onChange={(v) => setForm({ ...form, campaignId: v })}
                options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
                emptyOptionLabel="None"
                placeholder="Search campaign..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-navy-700">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-navy-700">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold">
              Save Record
            </button>
          </div>
        </form>
      </Modal>

      <WhatsAppFollowUpModal
        target={waTarget}
        onClose={() => setWaTarget(null)}
        onLogged={() => {
          loadData();
          onFollowUpLogged?.();
        }}
      />

      <QuickFollowUpTrackerModal
        target={trackTarget}
        onClose={() => setTrackTarget(null)}
        onLogged={() => {
          loadData();
          onFollowUpLogged?.();
        }}
      />
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block font-medium mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly string[];
}) {
  return (
    <div>
      <label className="block font-medium mb-1">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
      >
        {options.map((o) => (
          <option key={o} value={o}>{o.replace(/_/g, ' ')}</option>
        ))}
      </select>
    </div>
  );
}

