"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.haversineDistanceKm = haversineDistanceKm;
exports.parseMapCoordsFromText = parseMapCoordsFromText;
exports.resolveGoogleMapsUrl = resolveGoogleMapsUrl;
const EARTH_RADIUS_KM = 6371;
function haversineDistanceKm(a, b) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
/**
 * Extracts accurate coordinates from a Google Maps URL or plain "lat, lng" string.
 * Handles URLs where a parent region block (like !2sIndia!...!3d20.593684!4d78.96288)
 * appears before or instead of the place pin while @lat,lng holds the actual zoomed place.
 */
function parseMapCoordsFromText(text) {
    if (!text)
        return null;
    const atMatch = text.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
    const atPoint = atMatch
        ? { lat: Number(atMatch[1]), lng: Number(atMatch[2]) }
        : null;
    const placeMatches = [...text.matchAll(/!3d(-?\d{1,3}\.\d+)[^!]*!4d(-?\d{1,3}\.\d+)/g)]
        .map((m) => ({ lat: Number(m[1]), lng: Number(m[2]) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (placeMatches.length > 0) {
        if (atPoint && Number.isFinite(atPoint.lat) && Number.isFinite(atPoint.lng)) {
            let best = placeMatches[placeMatches.length - 1];
            let bestDist = haversineDistanceKm(atPoint, best);
            for (const cand of placeMatches) {
                const d = haversineDistanceKm(atPoint, cand);
                if (d < bestDist) {
                    bestDist = d;
                    best = cand;
                }
            }
            // If the !3d...!4d... pin is >25km away from the zoomed @lat,lng view (e.g. country centroid),
            // trust @lat,lng as the actual location.
            return bestDist <= 25 ? best : atPoint;
        }
        return placeMatches[placeMatches.length - 1];
    }
    const param = text.match(/[?&](?:q|ll|destination|center|query|daddr)=(-?\d{1,3}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i);
    if (param) {
        const lat = Number(param[1]);
        const lng = Number(param[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng))
            return { lat, lng };
    }
    if (atPoint && Number.isFinite(atPoint.lat) && Number.isFinite(atPoint.lng)) {
        return atPoint;
    }
    const pbMatch = text.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,3}\.\d+)/);
    if (pbMatch) {
        const lat = Number(pbMatch[2]);
        const lng = Number(pbMatch[1]);
        if (Number.isFinite(lat) && Number.isFinite(lng))
            return { lat, lng };
    }
    const plain = text.match(/(-?\d{1,3}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})/);
    if (plain) {
        const lat = Number(plain[1]);
        const lng = Number(plain[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng))
            return { lat, lng };
    }
    return null;
}
function isAllowedGoogleMapsHost(hostname) {
    const host = hostname.toLowerCase();
    return (host === 'maps.app.goo.gl' ||
        host === 'goo.gl' ||
        host === 'g.co' ||
        host === 'maps.google.com' ||
        /^([a-z0-9-]+\.)?google\.[a-z.]{2,6}$/i.test(host));
}
/**
 * Resolves shortened Google Maps share links (maps.app.goo.gl / goo.gl/maps)
 * by following redirects on allowed Google hosts and extracting coordinates.
 */
async function resolveGoogleMapsUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    const directCoords = parseMapCoordsFromText(trimmed);
    if (directCoords && !/^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl|g\.co)\b/i.test(trimmed)) {
        return { resolvedUrl: trimmed, coords: directCoords };
    }
    let currentUrl = trimmed;
    try {
        const parsed = new URL(currentUrl);
        if (!['http:', 'https:'].includes(parsed.protocol) || !isAllowedGoogleMapsHost(parsed.hostname)) {
            return { resolvedUrl: trimmed, coords: directCoords };
        }
        for (let hop = 0; hop < 6; hop++) {
            const check = new URL(currentUrl);
            if (!isAllowedGoogleMapsHost(check.hostname))
                break;
            const resp = await fetch(currentUrl, {
                method: 'GET',
                redirect: 'manual',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; OmniverseLogix/1.0)',
                },
                signal: AbortSignal.timeout(7000),
            });
            const loc = resp.headers.get('location');
            if (loc && resp.status >= 300 && resp.status < 400) {
                currentUrl = new URL(loc, currentUrl).toString();
                const found = parseMapCoordsFromText(currentUrl);
                if (found) {
                    return { resolvedUrl: currentUrl, coords: found };
                }
                continue;
            }
            if (resp.ok) {
                const html = (await resp.text()).slice(0, 60000);
                const metaMatch = html.match(/https:\/\/(?:www\.)?google\.[^"'\s<>]+\/maps\/[^"'\s<>]+/i)?.[0] ||
                    html.match(/center=(-?\d{1,3}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/i)?.[0];
                if (metaMatch) {
                    const decoded = metaMatch.replace(/&amp;/g, '&');
                    const htmlCoords = parseMapCoordsFromText(decoded);
                    if (htmlCoords) {
                        return { resolvedUrl: currentUrl, coords: htmlCoords };
                    }
                }
            }
            break;
        }
    }
    catch {
        // Fallback cleanly to whatever text parsing yielded
    }
    return { resolvedUrl: currentUrl, coords: parseMapCoordsFromText(currentUrl) || directCoords };
}
