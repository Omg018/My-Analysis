/**
 * Extracts coordinates from a Google Maps URL or plain "lat, lng" text.
 *
 * A Google Maps URL contains several coordinate pairs. The most accurate one is
 * the actual place pin (`!3d<lat>!4d<lng>`); the `@lat,lng` value is only the
 * map viewport centre and can be a street or more away from the place.
 */
export function parseMapCoords(text: string): string | null {
  if (!text) return null;

  // Actual place pin, e.g. data=...!3d18.5083!4d73.8301
  const place = text.match(/!3d(-?\d{1,3}\.\d+)[^!]*!4d(-?\d{1,3}\.\d+)/);
  if (place) return `${place[1]},${place[2]}`;

  // Query parameters: ?q=18.5,73.8 / &ll= / &destination= / &center=
  const param = text.match(
    /[?&](?:q|ll|destination|center|query)=(-?\d{1,3}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i
  );
  if (param) return `${param[1]},${param[2]}`;

  // Viewport centre, e.g. /@18.5089,73.8292,17z (fallback only)
  const at = text.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
  if (at) return `${at[1]},${at[2]}`;

  // Plain "lat, lng" text
  const plain = text.match(/(-?\d{1,3}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})/);
  if (plain) return `${plain[1]},${plain[2]}`;

  return null;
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
