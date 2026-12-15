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

/** Minimal UA: browser UAs make maps.app.goo.gl serve a JS interstitial instead of 302. */
const SHORTLINK_USER_AGENT = 'Mozilla/5.0';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export type ResolvedMapsShare = {
  places: PlaceRef[];
  /** Present when the share resolved as a Google Maps saved/shared list. */
  listName?: string | null;
};

/** True when the share should open the day-assignment UI (not one-tap 備用地點). */
export function isMapsListImport(resolved: ResolvedMapsShare): boolean {
  if (resolved.listName != null && resolved.listName.trim().length > 0) {
    return resolved.places.length > 0;
  }
  return resolved.places.length > 1;
}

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

type FetchedMapsPage = {
  url: string;
  html: string;
};

async function fetchMapsPage(url: string): Promise<FetchedMapsPage> {
  const isShort = /maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url);
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': isShort ? SHORTLINK_USER_AGENT : BROWSER_USER_AGENT,
    },
  });
  const html = await response.text();
  return { url: response.url || url, html };
}

async function expandShortMapsUrl(url: string): Promise<string> {
  if (!/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return url;
  try {
    const page = await fetchMapsPage(url);
    if (page.url) return page.url;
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
  formattedAddress?: string | null,
): PlaceRef {
  return {
    placeId: `maps-share:${latitude.toFixed(6)},${longitude.toFixed(6)}`,
    label,
    formattedAddress: formattedAddress ?? null,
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

function extractListId(source: string): string | null {
  const fromPath = source.match(/\/placelists\/list\/(-?[\w-]+)/i);
  if (fromPath?.[1]) return fromPath[1];
  const fromData = source.match(/!2s(-?[\w-]{8,})!/);
  if (fromData?.[1]) return fromData[1];
  const fromQuery = source.match(/[?&](?:mid|list)=(-?[\w-]+)/i);
  if (fromQuery?.[1]) return fromQuery[1];
  return null;
}

function extractListToken(source: string): string | null {
  const encoded = source.match(/token%3D([\w-]+)/i);
  if (encoded?.[1]) return encoded[1];
  const plain = source.match(/[?&]token=([\w-]+)/i);
  if (plain?.[1]) return plain[1];
  return null;
}

/** Prefer the preload getlist URL embedded in the list HTML page. */
export function extractGetlistUrlFromHtml(pageHtml: string): string | null {
  const match = pageHtml.match(/href="([^"]*entitylist\/getlist[^"]*)"/i);
  if (!match?.[1]) return null;
  let rawUrl = match[1]
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
  if (rawUrl.startsWith('/')) {
    rawUrl = `https://www.google.com${rawUrl}`;
  }
  return rawUrl;
}

function buildGetlistUrl(listId: string, token: string | null): string {
  const listPageUrl = token
    ? `https://www.google.com/maps/placelists/list/${listId}?token=${token}`
    : `https://www.google.com/maps/placelists/list/${listId}`;
  // Session id is not strictly validated; a random value is enough.
  // Shape mirrors the Maps list page request (list id lives in !13s page URL).
  const session = `triplo${Date.now().toString(36)}`;
  const pb =
    `!2e2!3e2!4i500!6m3!1s${session}!15i204459!28e2` +
    `!13s${encodeURIComponent(listPageUrl)}!16b1`;
  const qs = new URLSearchParams({ authuser: '0', hl: 'zh-TW', gl: 'tw' });
  return `https://www.google.com/maps/preview/entitylist/getlist?${qs.toString()}&pb=${pb}`;
}

/** Strip Google XSSI prefix `)]}'` before JSON.parse. */
export function stripGoogleXssi(raw: string): string {
  let i = 0;
  while (i < raw.length && ")]}'\\\n\r ".includes(raw[i]!)) {
    i += 1;
  }
  return raw.slice(i);
}

function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function placeRefFromListItem(item: unknown): PlaceRef | null {
  const row = asArray(item);
  if (!row || row.length <= 2) return null;
  const name = asString(row[2]);
  if (!name) return null;

  const info = asArray(row[1]);
  let address: string | null = null;
  let latitude: number | null = null;
  let longitude: number | null = null;
  let googlePlaceId: string | null = null;

  if (info) {
    address = asString(info[4]) ?? asString(info[2]);
    const coords = asArray(info[5]);
    if (coords && coords.length > 3) {
      latitude = asNumber(coords[2]);
      longitude = asNumber(coords[3]);
    }
    googlePlaceId = asString(info[7]);
  }

  if (
    latitude == null ||
    longitude == null ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    // Keep named entries without coords so the user can still refine later.
    return {
      placeId: googlePlaceId
        ? `gmaps-list:${googlePlaceId}`
        : `maps-share:${encodeURIComponent(name).slice(0, 80)}`,
      label: name,
      formattedAddress: address,
      latitude: 0,
      longitude: 0,
    };
  }

  if (googlePlaceId) {
    return {
      placeId: googlePlaceId,
      label: name,
      formattedAddress: address,
      latitude,
      longitude,
    };
  }
  return syntheticPlaceRef(name, latitude, longitude, address);
}

/** Parse entitylist/getlist JSON into PlaceRefs. */
export function parseMapsListGetlistResponse(raw: string): ResolvedMapsShare {
  const data = JSON.parse(stripGoogleXssi(raw)) as unknown;
  const rootList = asArray(data);
  const root = rootList ? asArray(rootList[0]) : null;
  if (!root) {
    throw new Error('無法解析 Google Maps 清單回應');
  }

  const listName = asString(root[4]);
  const items = asArray(root[8]) ?? [];
  const places: PlaceRef[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const place = placeRefFromListItem(item);
    if (!place) continue;
    const key = `${place.placeId}|${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(place);
  }

  return { places, listName };
}

function pageLooksLikeMapsList(url: string, html: string): boolean {
  if (/\/placelists\/list\//i.test(url)) return true;
  if (/entitylist\/getlist/i.test(html)) return true;
  if (/\/placelists\//i.test(html)) return true;
  if (extractListId(url)) return true;
  return false;
}

/**
 * Fetch a Google Maps saved/shared list and return all places.
 * Returns null when the URL is not a public list (e.g. a single place).
 */
export async function fetchGoogleMapsListPlaces(
  url: string,
): Promise<ResolvedMapsShare | null> {
  let page: FetchedMapsPage;
  try {
    page = await fetchMapsPage(url);
  } catch {
    return null;
  }

  if (!pageLooksLikeMapsList(page.url, page.html)) {
    return null;
  }

  let apiUrl = extractGetlistUrlFromHtml(page.html);
  if (!apiUrl) {
    const listId = extractListId(page.url) ?? extractListId(page.html);
    if (!listId) return null;
    const token = extractListToken(page.url) ?? extractListToken(page.html);
    apiUrl = buildGetlistUrl(listId, token);
  }

  try {
    const response = await fetch(apiUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': BROWSER_USER_AGENT },
    });
    if (!response.ok) return null;
    const raw = await response.text();
    const parsed = parseMapsListGetlistResponse(raw);
    if (parsed.places.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function resolveSingleMapsUrl(
  url: string,
  payload: IncomingSharePayload,
  preferShareLabel: boolean,
): Promise<PlaceRef> {
  const expanded = await expandShortMapsUrl(url);
  const coords = parseCoordsFromMapsUrl(expanded);
  const nameFromUrl = parsePlaceNameFromMapsUrl(expanded);
  const nameFromShare = preferShareLabel ? labelFromSharePayload(payload) : null;
  const label = nameFromShare || nameFromUrl || '地圖分享地點';

  const refined = await refinePlaceWithAutocomplete(label, coords);
  if (refined) return refined;

  if (coords) {
    return syntheticPlaceRef(label, coords.latitude, coords.longitude);
  }

  return {
    placeId: `maps-share:${encodeURIComponent(label).slice(0, 80)}`,
    label,
    formattedAddress: expanded,
    latitude: 0,
    longitude: 0,
  };
}

/**
 * Resolve a Google Maps share into one or more PlaceRefs.
 * Shared lists expand to every contained place; single-place links stay one entry.
 */
export async function resolveGoogleMapsShareToPlaces(
  payload: IncomingSharePayload,
): Promise<ResolvedMapsShare> {
  const candidates = extractShareCandidateUrls(payload);
  if (candidates.length === 0) {
    throw new Error('分享內容不是 Google Maps 地點連結');
  }

  // Prefer list parsing on the first link (Maps shares one list URL).
  // Skip obvious single-place deep links to avoid an extra network round-trip.
  const firstUrl = candidates[0]!;
  const looksLikeSinglePlace =
    /\/maps\/place\//i.test(firstUrl) && !/placelists/i.test(firstUrl);
  if (!looksLikeSinglePlace) {
    const listResult = await fetchGoogleMapsListPlaces(firstUrl);
    if (listResult && listResult.places.length > 0) {
      return listResult;
    }
  }

  const places: PlaceRef[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < candidates.length; i += 1) {
    const url = candidates[i]!;
    try {
      const place = await resolveSingleMapsUrl(url, payload, i === 0);
      const key = `${place.placeId}|${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(place);
    } catch {
      // Try remaining candidates.
    }
  }

  if (places.length === 0) {
    throw new Error('無法從 Google Maps 分享解析地點');
  }
  return { places };
}

/**
 * Resolve a Google Maps share payload into a PlaceRef for 備用地點.
 * @deprecated Prefer resolveGoogleMapsShareToPlaces for list support.
 */
export async function resolveGoogleMapsShareToPlace(
  payload: IncomingSharePayload,
): Promise<PlaceRef> {
  const resolved = await resolveGoogleMapsShareToPlaces(payload);
  const first = resolved.places[0];
  if (!first) {
    throw new Error('無法從 Google Maps 分享解析地點');
  }
  return first;
}
