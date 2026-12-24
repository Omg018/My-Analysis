import { apiRequest } from '../api/client';

/**
 * Extracts coordinates from a Google Maps URL or plain "lat, lng" text.
 *
 * Google Maps URLs can contain a parent context block (like `!2sIndia!...!3d20.593684!4d78.96288`)
 * far away from the zoomed place (`@19.139415,74.7201395,19.42z`). We prefer the nearest
 * `!3d...!4d...` pin within 25 km of `@lat,lng`, or fall back to `@lat,lng` when the !3d...!4d...
 * block is only a distant country/region centroid.
 */
export function parseMapCoords(text: string): string | null {
  if (!text) return null;

  const atMatch = text.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
  const atPoint: LatLng | null = atMatch
    ? { lat: Number(atMatch[1]), lng: Number(atMatch[2]) }
    : null;

  // Collect all explicit !3d<lat>!4d<lng> place pins
  const placeMatches = [...text.matchAll(/!3d(-?\d{1,3}\.\d+)[^!]*!4d(-?\d{1,3}\.\d+)/g)]
    .map((m) => ({ lat: Number(m[1]), lng: Number(m[2]), raw: `${m[1]},${m[2]}` }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

  if (placeMatches.length > 0) {
    if (atPoint && Number.isFinite(atPoint.lat) && Number.isFinite(atPoint.lng)) {
      let best = placeMatches[placeMatches.length - 1];
      let bestDist = haversineKm(atPoint, best);
      for (const cand of placeMatches) {
        const d = haversineKm(atPoint, cand);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      if (bestDist <= 25) return best.raw;
      return `${atPoint.lat},${atPoint.lng}`;
    }
    return placeMatches[placeMatches.length - 1].raw;
  }

  // Query parameters: ?q=18.5,73.8 / &ll= / &destination= / &center= / &daddr=
  const param = text.match(
    /[?&](?:q|ll|destination|center|query|daddr)=(-?\d{1,3}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i
  );
  if (param) return `${param[1]},${param[2]}`;

  if (atPoint && Number.isFinite(atPoint.lat) && Number.isFinite(atPoint.lng)) {
    return `${atPoint.lat},${atPoint.lng}`;
  }

  // Google embed pb format: !2d<lng>!3d<lat>
  const pbMatch = text.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,3}\.\d+)/);
  if (pbMatch) return `${pbMatch[2]},${pbMatch[1]}`;

  // Plain "lat, lng" text
  const plain = text.match(/(-?\d{1,3}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})/);
  if (plain) return `${plain[1]},${plain[2]}`;

  return null;
}

export function isShortMapUrl(text: string): boolean {
  return /^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\b/i.test(text.trim());
}

export async function resolveMapInput(
  raw: string
): Promise<{ resolvedUrl: string; coords: LatLng | null }> {
  const trimmed = raw.trim();
  if (!trimmed) return { resolvedUrl: '', coords: null };
  if (isShortMapUrl(trimmed)) {
    try {
      const res = await apiRequest<{ resolvedUrl: string; coords: LatLng | null }>(
        '/clients/resolve-map-url',
        { method: 'POST', body: JSON.stringify({ url: trimmed }) }
      );
      return {
        resolvedUrl: res.resolvedUrl || trimmed,
        coords: res.coords || parseCoordsPair(res.resolvedUrl || trimmed),
      };
    } catch {
      return { resolvedUrl: trimmed, coords: parseCoordsPair(trimmed) };
    }
  }
  return { resolvedUrl: trimmed, coords: parseCoordsPair(trimmed) };
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Parses the first coordinate pair found in a Google Maps URL or "lat, lng" text. */
export function parseCoordsPair(text: string): LatLng | null {
  const coords = parseMapCoords(text);
  if (!coords) return null;
  const [lat, lng] = coords.split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** Great-circle (straight-line) distance between two points, in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
