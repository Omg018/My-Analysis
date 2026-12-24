import type { LatLng } from './mapCoords';

const cache = new Map<string, LatLng | null>();
const reverseCache = new Map<string, ReverseAddress | null>();

export interface ReverseAddress {
  fullAddress: string;
  area: string;
  city: string;
  district: string;
  state: string;
  country: string;
  pinCode: string;
}

/**
 * Reverse-geocodes exact lat/lng coordinates to human-readable address fields
 * using OpenStreetMap Nominatim so location fields stay synced with map pins.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseAddress | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  if (reverseCache.has(key)) return reverseCache.get(key)!;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&addressdetails=1`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const a = data?.address || {};
    const area = a.suburb || a.neighbourhood || a.quarter || a.hamlet || a.road || '';
    const city = a.city || a.town || a.village || a.municipality || a.county || '';
    const district = a.state_district || a.county || '';
    const state = a.state || '';
    const country = a.country || 'India';
    const pinCode = a.postcode || '';
    const fullAddress =
      [a.house_number, a.road, a.suburb || a.neighbourhood, city, state, pinCode]
        .filter(Boolean)
        .join(', ') ||
      data.display_name ||
      '';

    const result: ReverseAddress = { fullAddress, area, city, district, state, country, pinCode };
    reverseCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

/**
 * Free address geocoding via OpenStreetMap Nominatim (no API key needed).
 * Used only as a fallback when a record has an address but no coordinates.
 */
export async function geocodeAddress(query: string): Promise<LatLng | null> {
  const q = query.trim();
  if (!q) return null;
  if (cache.has(q)) return cache.get(q)!;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const hit = Array.isArray(data) ? data[0] : null;
    const result = hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
    cache.set(q, result);
    return result;
  } catch {
    return null;
  }
}
