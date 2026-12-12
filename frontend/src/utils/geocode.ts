import type { LatLng } from './mapCoords';

const cache = new Map<string, LatLng | null>();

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
