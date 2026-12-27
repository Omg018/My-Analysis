import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Phone, Mail, MapPin, CheckCircle2, Printer, Upload, MessageCircle, CalendarCheck } from 'lucide-react';
import { apiRequest, fileUrl } from '../api/client';
import { useApp } from '../context/AppContext';
import { parseMapCoords, parseCoordsPair, haversineKm, resolveMapInput, LatLng } from '../utils/mapCoords';
import { geocodeAddress, reverseGeocode } from '../utils/geocode';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';
import { WhatsAppFollowUpModal, QuickFollowUpTrackerModal } from '../components/crm/WhatsAppFollowUpModal';

export function ClientDetailPage() {
  const { id } = useParams();
  const { formatMoney, notify, settings } = useApp();
  const [client, setClient] = useState<any>(null);
  const [tab, setTab] = useState<'overview' | 'interactions' | 'software' | 'financials' | 'docs'>('overview');
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);
  const [mapLink, setMapLink] = useState('');
  const [showPinPicker, setShowPinPicker] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [geocodedClient, setGeocodedClient] = useState<LatLng | null>(null);
  const [geocodedOffice, setGeocodedOffice] = useState<LatLng | null>(null);

  const [interactionForm, setInteractionForm] = useState({
    type: 'CALL',
    subject: '',
    summary: '',
    nextFollowUpDate: '',
  });

  const load = () => {
    if (id)
      apiRequest<any>(`/clients/${id}`).then((c) => {
        setClient(c);
        setMapLink(c.googleMapsUrl || '');
      });
  };

  useEffect(() => {
    load();
  }, [id]);

  // Fallback: geocode addresses when a record has no coordinates, so the
  // office → client distance can still be computed.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;

    const clientQuery = [client.fullAddress, client.area, client.city, client.state, client.country]
      .filter(Boolean)
      .join(', ');
    const hasClientCoords =
      Boolean(parseCoordsPair(client.googleMapsUrl || '')) ||
      (client.latitude != null && client.longitude != null);
    if (!hasClientCoords && clientQuery) {
      geocodeAddress(clientQuery).then((c) => !cancelled && setGeocodedClient(c));
    } else {
      setGeocodedClient(null);
    }

    const officeStored = (settings?.googleMapsUrl || '').trim();
    const officeAddressOnly = [settings?.address, settings?.city, settings?.state, settings?.country].filter(Boolean).join(', ');
    const officeQuery =
      (officeStored && !/^https?:\/\//i.test(officeStored) ? officeStored : '') || officeAddressOnly;
    const hasOfficeCoords =
      (settings?.latitude != null && settings?.longitude != null) ||
      Boolean(parseCoordsPair(officeStored));
    if (!hasOfficeCoords && officeQuery) {
      geocodeAddress(officeQuery).then((c) => !cancelled && setGeocodedOffice(c));
    } else {
      setGeocodedOffice(null);
    }

    return () => {
      cancelled = true;
    };
  }, [client?.id, client?.googleMapsUrl, client?.latitude, client?.longitude, settings?.googleMapsUrl, settings?.latitude, settings?.longitude, settings?.address]);

  const officeStored = (settings?.googleMapsUrl || '').trim();
  const officeAddressOnly = [settings?.address, settings?.city, settings?.state, settings?.country].filter(Boolean).join(', ');
  const officeExactCoords =
    parseCoordsPair(officeStored) ||
    (settings?.latitude != null && settings?.longitude != null
      ? { lat: Number(settings.latitude), lng: Number(settings.longitude) }
      : null);
  const officeCoords = officeExactCoords || geocodedOffice;

  useEffect(() => {
    const onMsg = async (ev: MessageEvent) => {
      if (ev.data?.type === 'OL_CLIENT_PIN' && id) {
        const lat = Number(ev.data.lat);
        const lng = Number(ev.data.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const url = `https://maps.google.com/?q=${lat},${lng}`;
        const nextDist = officeCoords ? Number(haversineKm(officeCoords, { lat, lng }).toFixed(1)) : undefined;
        const addr = await reverseGeocode(lat, lng);
        await apiRequest(`/clients/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            googleMapsUrl: url,
            latitude: lat,
            longitude: lng,
            ...(nextDist !== undefined ? { distanceKm: nextDist } : {}),
            ...(addr
              ? {
                  ...(addr.fullAddress ? { fullAddress: addr.fullAddress } : {}),
                  ...(addr.area ? { area: addr.area } : {}),
                  ...(addr.city ? { city: addr.city } : {}),
                  ...(addr.district ? { district: addr.district } : {}),
                  ...(addr.state ? { state: addr.state } : {}),
                  ...(addr.country ? { country: addr.country } : {}),
                  ...(addr.pinCode ? { pinCode: addr.pinCode } : {}),
                }
              : {}),
          }),
        });
        setMapLink(url);
        notify(
          addr?.city
            ? `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)}) & updated location to ${addr.city}`
            : `Saved exact map pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        );
        load();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [id, officeCoords?.lat, officeCoords?.lng]);

  if (!client) return <div className="py-12 text-center text-sm text-slate-400">Loading client profile...</div>;

  const addressQuery = [client.fullAddress, client.area, client.city, client.state, client.country].filter(Boolean).join(', ');
  const storedLocation = (client.googleMapsUrl || '').trim();
  const urlParsedCoords = parseMapCoords(storedLocation);
  const savedCoords =
    urlParsedCoords ||
    (client.latitude != null && client.longitude != null
      ? `${client.latitude},${client.longitude}`
      : null);
  const placeQuery = storedLocation && !/^https?:\/\//i.test(storedLocation) ? storedLocation : addressQuery;
  const mapQuery = savedCoords || placeQuery;
  const mapsUrl = /^https?:\/\//i.test(storedLocation)
    ? storedLocation
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`;

  const clientExactCoords = parseCoordsPair(savedCoords || storedLocation);
  const clientCoords = clientExactCoords || geocodedClient;
  const officeQuery =
    (officeExactCoords ? `${officeExactCoords.lat},${officeExactCoords.lng}` : '') ||
    (officeStored && !/^https?:\/\//i.test(officeStored) ? officeStored : '') ||
    officeAddressOnly;
  const distanceIsApprox = Boolean((!officeExactCoords && geocodedOffice) || (!clientExactCoords && geocodedClient));
  const straightLineKm = officeCoords && clientCoords ? haversineKm(officeCoords, clientCoords) : null;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(officeQuery)}&destination=${encodeURIComponent(mapQuery)}`;
  const directionsEmbedUrl = `https://maps.google.com/maps?saddr=${encodeURIComponent(officeQuery)}&daddr=${encodeURIComponent(mapQuery)}&output=embed`;

  const handleStatusChange = async (status: string) => {
    await apiRequest(`/clients/${client.id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    notify(`Status updated to ${status.replace(/_/g, ' ')}`);
    load();
  };

  const handleConvert = async () => {
    await apiRequest(`/clients/${client.id}/convert`, { method: 'POST', body: JSON.stringify({}) });
    notify('Lead converted to customer!');
    load();
  };

  const saveMapLink = async () => {
    const raw = mapLink.trim();
    if (!raw) {
      await apiRequest(`/clients/${client.id}`, {
        method: 'PUT',
        body: JSON.stringify({ googleMapsUrl: null, latitude: null, longitude: null }),
      });
      notify('Google Maps link cleared');
      load();
      return;
    }
    const { resolvedUrl, coords } = await resolveMapInput(raw);
    const nextDistance =
      coords && officeCoords ? Number(haversineKm(officeCoords, coords).toFixed(1)) : undefined;
    const addr = coords ? await reverseGeocode(coords.lat, coords.lng) : null;
    await apiRequest(`/clients/${client.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        googleMapsUrl: resolvedUrl,
        ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
        ...(nextDistance !== undefined ? { distanceKm: nextDistance } : {}),
        ...(addr
          ? {
              ...(addr.fullAddress ? { fullAddress: addr.fullAddress } : {}),
              ...(addr.area ? { area: addr.area } : {}),
              ...(addr.city ? { city: addr.city } : {}),
              ...(addr.district ? { district: addr.district } : {}),
              ...(addr.state ? { state: addr.state } : {}),
              ...(addr.country ? { country: addr.country } : {}),
              ...(addr.pinCode ? { pinCode: addr.pinCode } : {}),
            }
          : {}),
      }),
    });
    setMapLink(resolvedUrl);
    notify(
      coords
        ? `Pinned (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})${addr?.city ? ` • ${addr.city}` : ''}`
        : 'Google Maps link updated'
    );
    load();
  };

  const handleAddInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(`/clients/${client.id}/interactions`, {
      method: 'POST',
      body: JSON.stringify(interactionForm),
    });
    notify('Interaction logged');
    setInteractionForm({ type: 'CALL', subject: '', summary: '', nextFollowUpDate: '' });
    load();
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', file.name);
    await apiRequest(`/clients/${client.id}/documents`, { method: 'POST', body: fd });
    notify('Document attached');
    load();
  };

  const printInfoSheet = () => {
    setPrintDoc({
      docTitle: 'CLIENT INFORMATION SHEET',
      docNumber: client.clientCode,
      docDate: new Date().toISOString().slice(0, 10),
      client,
      columns: [{ header: 'Field' }, { header: 'Details' }],
      rows: [
        ['Company / Shop Name', client.companyName],
        ['Owner / Contact', client.ownerName || client.contactPerson || '-'],
        ['Mobile / WhatsApp', `${client.primaryMobile} / ${client.whatsappNumber || '-'}`],
        ['Category & Size', `${client.customCategory || client.businessCategory} (${client.clientSize})`],
        ['Address', `${client.fullAddress || ''} ${client.city || ''}, ${client.state || ''}, ${client.country}`],
        ['Distance from HQ', `${client.distanceKm || 0} KM (${client.locationType})`],
        ['Lead Source & Status', `${client.leadSource} — ${client.status}`],
        ['Credit Limit', formatMoney(client.creditLimit)],
      ],
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/clients" className="p-2 rounded-lg border border-slate-200 dark:border-navy-700 hover:bg-slate-100 dark:hover:bg-navy-800">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{client.companyName}</h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-600">{client.clientCode}</span>
              <StatusBadge status={client.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {client.primaryMobile}</span>
              {client.email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3" /> {client.email}</span>}
              <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {[client.city, client.state, client.country].filter(Boolean).join(', ')}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setWaOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            <MessageCircle className="w-4 h-4" /> WhatsApp
          </button>
          <button
            onClick={() => setTrackOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
          >
            <CalendarCheck className="w-4 h-4" /> Track Follow-up
          </button>
          {client.isLead && (
            <button onClick={handleConvert} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" /> Confirm Conversion
            </button>
          )}
          <div className="flex flex-col">
            <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-0.5">CRM Status</label>
            <select
              value={client.status}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900"
            >
              {['NEW_LEAD', 'CONTACTED', 'INTERESTED', 'MEETING_SCHEDULED', 'DEMO_GIVEN', 'QUOTATION_SENT', 'NEGOTIATION', 'CONVERTED_CUSTOMER', 'NOT_INTERESTED', 'LOST', 'FOLLOW_UP_REQUIRED'].map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <button onClick={printInfoSheet} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 text-xs font-medium">
            <Printer className="w-3.5 h-3.5" /> Info Sheet
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-navy-700 text-xs font-medium">
        {(['overview', 'interactions', 'software', 'financials', 'docs'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 border-b-2 capitalize ${
              tab === t ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'
            }`}
          >
            {t === 'docs' ? 'Documents' : t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <div className="lg:col-span-2 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Business & Location Profile</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-slate-400">Owner:</span> <span className="font-medium">{client.ownerName || '-'}</span></div>
              <div><span className="text-slate-400">GSTIN:</span> <span className="font-medium">{client.gstin || '-'}</span></div>
              <div><span className="text-slate-400">Category:</span> <span className="font-medium">{client.customCategory || client.businessCategory}</span></div>
              <div><span className="text-slate-400">Lead Source:</span> <span className="font-medium">{client.leadSource}</span></div>
              <div><span className="text-slate-400">Distance:</span> <span className="font-medium">{client.distanceKm || 0} KM ({client.locationType}){client.travelTimeMinutes ? ` · ~${client.travelTimeMinutes} min` : ''}</span></div>
              <div><span className="text-slate-400">Credit Limit:</span> <span className="font-medium">{formatMoney(client.creditLimit)} ({client.creditPeriodDays} days)</span></div>
              <div><span className="text-slate-400">Salesperson:</span> <span className="font-medium">{client.assignedSalesperson?.fullName || 'Unassigned'}</span></div>
              <div><span className="text-slate-400">Developer:</span> <span className="font-medium">{client.assignedDeveloper?.fullName || 'Unassigned'}</span></div>
            </div>
          </div>

          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
            <h3 className="text-sm font-semibold mb-3">Status Change History</h3>
            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {client.statusHistory?.map((h: any) => (
                <div key={h.id} className="border-l-2 border-brand-500 pl-3 py-0.5">
                  <p className="font-semibold">{h.toStatus.replace(/_/g, ' ')}</p>
                  <p className="text-slate-400">{h.note || 'Updated'} • {new Date(h.createdAt).toLocaleDateString('en-IN')}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2"><MapPin className="w-4 h-4 text-brand-600" /> Location Map</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPinPicker((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-navy-800"
                >
                  {showPinPicker ? 'Close Pin Picker' : 'Pin Exact Spot on Map'}
                </button>
                <a href={mapsUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold">
                  Open in Google Maps
                </a>
              </div>
            </div>
            {showPinPicker ? (
              <div className="space-y-1.5">
                <p className="text-[11px] text-amber-600 font-medium">Click anywhere on the map below to drop & auto-save the exact shop pin:</p>
                <iframe
                  title={`Pin picker for ${client.companyName}`}
                  className="w-full h-72 rounded-lg border border-brand-500"
                  srcDoc={`<!DOCTYPE html><html><head><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"/><script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script><style>html,body,#map{height:100%;margin:0;cursor:crosshair;}</style></head><body><div id="map"></div><script>var lat=${clientCoords?.lat ?? officeCoords?.lat ?? 19.14};var lng=${clientCoords?.lng ?? officeCoords?.lng ?? 74.73};var map=L.map('map').setView([lat,lng],17);L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',{maxZoom:21}).addTo(map);var m=L.marker([lat,lng]).addTo(map);map.on('click',function(e){m.setLatLng(e.latlng);window.parent.postMessage({type:'OL_CLIENT_PIN',lat:e.latlng.lat,lng:e.latlng.lng},'*');});</script></body></html>`}
                />
              </div>
            ) : (
              <iframe
                title={`Map of ${client.companyName}`}
                src={mapEmbedUrl}
                className="w-full h-64 rounded-lg border border-slate-200 dark:border-navy-700"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            )}
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-64">
                <label className="block font-medium mb-1">Google Maps Link or Coordinates</label>
                <input
                  value={mapLink}
                  onChange={(e) => setMapLink(e.target.value)}
                  placeholder="Paste Google Maps link (even maps.app.goo.gl) or coordinates (e.g. 19.1394, 74.7201)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
                />
              </div>
              <button onClick={saveMapLink} className="px-3 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
                Save Map Link
              </button>
            </div>
            <p className="text-slate-400">{addressQuery || 'No address on record'}</p>
            <p className="text-slate-400">
              Tip: for an exact pin, paste coordinates (e.g. 18.5204, 73.8567) above or set Latitude/Longitude in Edit Client.
              A city-level address alone only centres the map on the city.
            </p>
          </div>

          <div className="lg:col-span-3 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-600" /> Distance from Office
              </h3>
              <a href={directionsUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold">
                Open Directions
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold">
                Straight-line: {straightLineKm != null ? `${straightLineKm.toFixed(1)} KM${distanceIsApprox ? ' (approx.)' : ''}` : 'calculating…'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 font-semibold">
                Recorded: {client.distanceKm ? `${client.distanceKm} KM` : 'not set'}
              </span>
              {client.travelTimeMinutes ? (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-navy-800 font-semibold">
                  Travel time: ~{client.travelTimeMinutes} min
                </span>
              ) : null}
            </div>
            <iframe
              title={`Route from office to ${client.companyName}`}
              src={directionsEmbedUrl}
              className="w-full h-64 rounded-lg border border-slate-200 dark:border-navy-700"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
            <p className="text-slate-400">Office: {officeQuery || 'Not configured in Settings'}</p>
            {straightLineKm == null && (
              <p className="text-slate-400">
                {!officeCoords && !clientCoords
                  ? 'Could not locate either end. Add coordinates in Settings and Edit Client.'
                  : !officeCoords
                    ? 'Office location could not be found. Add your office coordinates in Settings → Company Google Maps URL.'
                    : 'Client location could not be found. Add coordinates or a map link in Edit Client.'}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'interactions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <form onSubmit={handleAddInteraction} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-semibold">Log Call / Meeting / Note</h3>
            <div>
              <label className="block font-medium mb-1">Interaction Type</label>
              <select value={interactionForm.type} onChange={(e) => setInteractionForm({ ...interactionForm, type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['CALL', 'MEETING', 'WHATSAPP', 'EMAIL', 'NOTE', 'SUPPORT'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Subject *</label>
              <input required placeholder="Subject *" value={interactionForm.subject} onChange={(e) => setInteractionForm({ ...interactionForm, subject: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Discussion Summary</label>
              <textarea placeholder="Discussion summary..." value={interactionForm.summary} onChange={(e) => setInteractionForm({ ...interactionForm, summary: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" rows={3} />
            </div>
            <div>
              <label className="block font-medium mb-1">Next Follow-up Date (Optional)</label>
              <input type="date" value={interactionForm.nextFollowUpDate} onChange={(e) => setInteractionForm({ ...interactionForm, nextFollowUpDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <button type="submit" className="w-full py-2 rounded-lg bg-brand-600 text-white font-semibold">Save Interaction</button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Communication & Support Timeline</h3>
            {client.interactions?.length === 0 ? (
              <p className="text-slate-400">No interactions recorded yet.</p>
            ) : (
              client.interactions.map((i: any) => (
                <div key={i.id} className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950/60 border border-slate-100 dark:border-navy-800">
                  <div className="flex justify-between font-semibold">
                    <span>[{i.type}] {i.subject}</span>
                    <span className="text-slate-400">{new Date(i.interactionDate).toLocaleDateString('en-IN')}</span>
                  </div>
                  {i.summary && <p className="text-slate-500 mt-1">{i.summary}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'software' && (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 text-xs space-y-3">
          <h3 className="text-sm font-semibold">Software & Service Installations</h3>
          {client.softwareAllocations?.length === 0 ? (
            <p className="text-slate-400">No software allocated yet. Assign from Products & Services.</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-navy-700 text-slate-500">
                  <th className="py-2">Product</th><th className="py-2">Plan</th><th className="py-2">License</th>
                  <th className="py-2">Devices/Users</th><th className="py-2">Expiry</th><th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {client.softwareAllocations.map((s: any) => (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-navy-800">
                    <td className="py-2 font-semibold">{s.product?.name} (v{s.version || '1.0'})</td>
                    <td className="py-2">{s.planGiven} ({s.purchaseType})</td>
                    <td className="py-2">{s.licenseType}</td>
                    <td className="py-2">{s.deviceCount} / {s.userCount}</td>
                    <td className="py-2">{s.expiryDate ? new Date(s.expiryDate).toLocaleDateString('en-IN') : 'Lifetime'}</td>
                    <td className="py-2"><StatusBadge status={s.installationStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'financials' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold">Invoices ({client.invoices?.length || 0})</h3>
            {client.invoices?.map((inv: any) => (
              <div key={inv.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-navy-800">
                <span>{inv.invoiceNumber} ({inv.invoiceType})</span>
                <span className="font-semibold">{formatMoney(inv.totalAmount)} (Bal: {formatMoney(inv.balanceAmount)})</span>
              </div>
            ))}
          </div>
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold">Payments ({client.payments?.length || 0})</h3>
            {client.payments?.map((p: any) => (
              <div key={p.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-navy-800">
                <span>{p.receiptNumber} ({p.paymentMode})</span>
                <span className="font-semibold text-emerald-600">{formatMoney(p.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'docs' && (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 text-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Client Documents & Attachments</h3>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 text-white cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Upload File
              <input type="file" className="hidden" onChange={handleDocUpload} />
            </label>
          </div>
          {client.documents?.length === 0 ? (
            <p className="text-slate-400">No documents attached yet.</p>
          ) : (
            client.documents.map((d: any) => (
              <div key={d.id} className="flex justify-between items-center py-2 border-b border-slate-100 dark:border-navy-800">
                <span>{d.title}</span>
                <a href={fileUrl(d.filePath)} target="_blank" rel="noreferrer" className="text-brand-600 font-semibold hover:underline">
                  Download
                </a>
              </div>
            ))
          )}
        </div>
      )}

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />

      <WhatsAppFollowUpModal
        target={waOpen ? client : null}
        onClose={() => setWaOpen(false)}
        onLogged={load}
      />

      <QuickFollowUpTrackerModal
        target={trackOpen ? client : null}
        onClose={() => setTrackOpen(false)}
        onLogged={load}
      />
    </div>
  );
}

