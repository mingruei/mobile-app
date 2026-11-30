import type { PlaceRef } from '../types/place';
import type { IncomingSharePayload } from './tripSharedDocumentsStorage';
import {
  createPlaceSessionToken,
  fetchPlaceSuggestions,
  fetchSelectedPlace,
} from './googlePlaces';
import { isGooglePlacesConfigured } from './googlePlacesConfig';

const URL_IN_TEXT =
  /https?:\/\/[^\s<>"']+|geo:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?[^\s]*/gi;

function isGoogleMapsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^geo:/i.test(trimmed)) return true;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    if (host === 'maps.app.goo.gl') return true;
    if (host === 'maps.google.com' || host.startsWith('maps.google.')) return true;
    if (host === 'goo.gl' && path.startsWith('/maps')) return true;
    if (
      (host === 'google.com' ||
        host === 'www.google.com' ||
        host.endsWith('.google.com')) &&
      path.startsWith('/maps')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Collect candidate URLs from share title / text / webUrl. */
export function extractShareCandidateUrls(payload: IncomingSharePayload): string[] {
  const out: string[] = [];
  const push = (value: string | null | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    if (isGoogleMapsUrl(trimmed)) {
      out.push(trimmed);
      return;
    }
    for (const match of trimmed.matchAll(URL_IN_TEXT)) {
      const found = match[0]?.replace(/[),.;]+$/g, '');
      if (found && isGoogleMapsUrl(found)) out.push(found);
    }
  };
  push(payload.webUrl);
  push(payload.text);
  push(payload.title);
  return [...new Set(out)];
}

export function isGoogleMapsPlaceShare(payload: IncomingSharePayload | null): boolean {
  if (!payload) return false;
  const files = payload.files ?? [];
  // Prefer attachments when files are present (screenshots / PDFs).
  if (files.some((file) => Boolean(file?.path))) return false;
  return extractShareCandidateUrls(payload).length > 0;
}

async function expandShortMapsUrl(url: string): Promise<string> {
  if (!/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return url;
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'follow' });
    if (response.url) return response.url;
  } catch {
    // Keep original short URL.
  }
  return url;
}

function decodePlaceSegment(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/g, ' ')).trim();
  } catch {
    return segment.replace(/\+/g, ' ').trim();
  }
}

function parseCoordsFromMapsUrl(url: string): { latitude: number; longitude: number } | null {
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
    /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (!match) continue;
    const latitude = Number.parseFloat(match[1]!);
    const longitude = Number.parseFloat(match[2]!);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
    return { latitude, longitude };
  }
  return null;
}

function parsePlaceNameFromMapsUrl(url: string): string | null {
  const placeMatch = url.match(/\/place\/([^/@?]+)/);
  if (placeMatch?.[1]) {
    const name = decodePlaceSegment(placeMatch[1]);
    if (name && !/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(name)) return name;
  }
  try {
    const parsed = new URL(url);
    const q = parsed.searchParams.get('q') ?? parsed.searchParams.get('query');
    if (q && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(q.trim())) {
      return decodePlaceSegment(q);
    }
  } catch {
    // ignore
  }
  const geoName = url.match(/^geo:[^?]*\?q=([^&]+)/i);
  if (geoName?.[1]) {
    const name = decodePlaceSegment(geoName[1]);
    if (name && !/^-?\d/.test(name)) return name;
  }
  return null;
}

function labelFromSharePayload(payload: IncomingSharePayload): string | null {
  const title = payload.title?.trim();
  if (title && !isGoogleMapsUrl(title) && !/^https?:\/\//i.test(title)) {
    // Strip trailing URL lines often appended by Maps share text.
    const firstLine = title.split(/\n/)[0]?.trim() ?? '';
    if (firstLine && !isGoogleMapsUrl(firstLine)) return firstLine;
  }
  const text = payload.text?.trim();
  if (text) {
    const firstLine = text.split(/\n/).map((line) => line.trim()).find((line) => {
      if (!line) return false;
      if (isGoogleMapsUrl(line)) return false;
      if (/^https?:\/\//i.test(line)) return false;
      return true;
    });
    if (firstLine) return firstLine;
  }
  return null;
}

function syntheticPlaceRef(
  label: string,
  latitude: number,
  longitude: number,
): PlaceRef {
  return {
    placeId: `maps-share:${latitude.toFixed(6)},${longitude.toFixed(6)}`,
    label,
    formattedAddress: null,
    latitude,
    longitude,
  };
}

async function refinePlaceWithAutocomplete(
  label: string,
  coords: { latitude: number; longitude: number } | null,
): Promise<PlaceRef | null> {
  if (!isGooglePlacesConfigured()) return null;
  const query = coords
    ? `${label} ${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`
    : label;
  try {
    const token = createPlaceSessionToken();
    const suggestions = await fetchPlaceSuggestions(query, token);
    const first = suggestions[0];
    if (!first) return null;
    return await fetchSelectedPlace(first.placeId, token);
  } catch {
    return null;
  }
}

/**
 * Resolve a Google Maps share payload into a PlaceRef for 備用地點.
 */
export async function resolveGoogleMapsShareToPlace(
  payload: IncomingSharePayload,
): Promise<PlaceRef> {
  const candidates = extractShareCandidateUrls(payload);
  if (candidates.length === 0) {
    throw new Error('分享內容不是 Google Maps 地點連結');
  }

  const expanded = await expandShortMapsUrl(candidates[0]!);
  const coords = parseCoordsFromMapsUrl(expanded);
  const nameFromUrl = parsePlaceNameFromMapsUrl(expanded);
  const nameFromShare = labelFromSharePayload(payload);
  const label = nameFromShare || nameFromUrl || '地圖分享地點';

  const refined = await refinePlaceWithAutocomplete(label, coords);
  if (refined) return refined;

  if (coords) {
    return syntheticPlaceRef(label, coords.latitude, coords.longitude);
  }

  // No coords and Places API unavailable / failed — still keep a named pin.
  return {
    placeId: `maps-share:${encodeURIComponent(label).slice(0, 80)}`,
    label,
    formattedAddress: expanded,
    latitude: 0,
    longitude: 0,
  };
}
