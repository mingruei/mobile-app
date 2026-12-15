import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { haversineKm } from './itineraryGeoAssign';
import {
  resolveOutboundArrivalAirportPlace,
  resolveReturnAirportPlace,
} from './returnAirport';

export const KML_IMPORT_MAX_PLACES = 40;

type LatLng = { latitude: number; longitude: number };

const AIRPORT_AXIS_MIN_KM = 5;

export type KmlPlace = {
  name: string;
  description: string | null;
  latitude: number;
  longitude: number;
};

export class KmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KmlParseError';
  }
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagContent(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = re.exec(block);
  if (!match?.[1]) return null;
  const decoded = decodeXmlEntities(match[1]);
  return decoded.length > 0 ? decoded : null;
}

function parseCoordinates(raw: string): { latitude: number; longitude: number } | null {
  // KML Point coordinates: longitude,latitude[,altitude] — may include whitespace/newlines.
  const first = raw.trim().split(/\s+/)[0] ?? '';
  const parts = first.split(',');
  if (parts.length < 2) return null;
  const longitude = Number.parseFloat(parts[0]!);
  const latitude = Number.parseFloat(parts[1]!);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

function nearlySame(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): boolean {
  return Math.abs(a.latitude - b.latitude) < 1e-5 && Math.abs(a.longitude - b.longitude) < 1e-5;
}

function stableKmlPlaceId(name: string, latitude: number, longitude: number): string {
  const lat = latitude.toFixed(5);
  const lng = longitude.toFixed(5);
  const label = name.trim().toLowerCase().slice(0, 40);
  const raw = `${lat},${lng},${label}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return `kml:${lat}_${lng}_${hash.toString(36)}`;
}

function hasUsableCoords(point: LatLng | null | undefined): point is LatLng {
  return (
    point != null &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    !(point.latitude === 0 && point.longitude === 0)
  );
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Unclamped progress of point along start→end (0 at start, 1 at end).
 * Places before/beyond the airports still get a comparable order.
 */
export function progressAlongAxis(
  point: LatLng,
  start: LatLng,
  end: LatLng,
): number {
  const midLat = toRad((start.latitude + end.latitude) / 2);
  const x = (lng: number) => toRad(lng) * Math.cos(midLat);
  const y = (lat: number) => toRad(lat);
  const ax = x(start.longitude);
  const ay = y(start.latitude);
  const bx = x(end.longitude);
  const by = y(end.latitude);
  const px = x(point.longitude);
  const py = y(point.latitude);
  const abx = bx - ax;
  const aby = by - ay;
  const abLen2 = abx * abx + aby * aby;
  if (abLen2 <= 0) return 0;
  return (px * abx + py * aby - (ax * abx + ay * aby)) / abLen2;
}

/**
 * East → west (longitude desc), then south → north (latitude asc).
 * Fallback when the trip has no usable outbound/return airport axis.
 */
export function sortKmlPlacesEastToWestSouthToNorth(
  places: readonly KmlPlace[],
): KmlPlace[] {
  return [...places].sort((a, b) => {
    if (a.longitude !== b.longitude) {
      return b.longitude - a.longitude;
    }
    if (a.latitude !== b.latitude) {
      return a.latitude - b.latitude;
    }
    return a.name.localeCompare(b.name, 'zh-Hant');
  });
}

/** Sort along geographic axis from `from` toward `to`. */
export function sortKmlPlacesAlongAxis(
  places: readonly KmlPlace[],
  from: LatLng,
  to: LatLng,
): KmlPlace[] {
  return [...places].sort((a, b) => {
    const ta = progressAlongAxis(a, from, to);
    const tb = progressAlongAxis(b, from, to);
    if (ta !== tb) return ta - tb;
    if (a.latitude !== b.latitude) return a.latitude - b.latitude;
    if (a.longitude !== b.longitude) return b.longitude - a.longitude;
    return a.name.localeCompare(b.name, 'zh-Hant');
  });
}

/**
 * Prefer axis: outbound arrival airport → return departure airport.
 * If missing / same airport / no coords → east→west, south→north.
 */
export function sortKmlPlacesForTrip(
  places: readonly KmlPlace[],
  trip: Trip,
): KmlPlace[] {
  const from = resolveOutboundArrivalAirportPlace(trip);
  const to = resolveReturnAirportPlace(trip);
  // Ignore rental-pickup fallback (not an airport identity).
  if (
    !hasUsableCoords(from) ||
    !hasUsableCoords(to) ||
    !from.placeId.startsWith('airport:') ||
    !to.placeId.startsWith('airport:')
  ) {
    return sortKmlPlacesEastToWestSouthToNorth(places);
  }
  if (haversineKm(from, to) < AIRPORT_AXIS_MIN_KM) {
    return sortKmlPlacesEastToWestSouthToNorth(places);
  }
  return sortKmlPlacesAlongAxis(places, from, to);
}

/** Same geographic ordering as KML import, for Google Maps list PlaceRefs. */
export function sortPlaceRefsForTrip(
  places: readonly PlaceRef[],
  trip: Trip,
): PlaceRef[] {
  const asKml: KmlPlace[] = places.map((place) => ({
    name: place.label,
    description: place.formattedAddress ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
  }));
  const sorted = sortKmlPlacesForTrip(asKml, trip);
  const remaining = [...places];
  const out: PlaceRef[] = [];
  for (const item of sorted) {
    const index = remaining.findIndex(
      (place) =>
        place.label === item.name &&
        Math.abs(place.latitude - item.latitude) < 1e-6 &&
        Math.abs(place.longitude - item.longitude) < 1e-6,
    );
    if (index < 0) continue;
    out.push(remaining[index]!);
    remaining.splice(index, 1);
  }
  return out.concat(remaining);
}

/**
 * Parse Google My Maps / Earth KML into placemarks with coordinates.
 * Skips marks without Point coordinates; drops near-duplicate coords.
 * Does not sort — call sortKmlPlacesForTrip / east-west helper after parse.
 */
export function parseKmlPlaces(xml: string): KmlPlace[] {
  const trimmed = xml?.trim() ?? '';
  if (!trimmed) {
    throw new KmlParseError('KML 內容是空的');
  }
  if (!/<kml\b/i.test(trimmed) && !/<placemark\b/i.test(trimmed)) {
    throw new KmlParseError('不是有效的 KML（找不到 kml／Placemark）');
  }

  const placemarkRe = /<placemark\b[^>]*>([\s\S]*?)<\/placemark>/gi;
  const places: KmlPlace[] = [];
  let match: RegExpExecArray | null;
  while ((match = placemarkRe.exec(trimmed)) != null) {
    const block = match[1] ?? '';
    const coordsRaw = tagContent(block, 'coordinates');
    if (!coordsRaw) continue;
    // Prefer Point coordinates; skip LineString/Polygon by requiring Point wrapper when present.
    const pointBlock = /<point\b[^>]*>[\s\S]*?<\/point>/i.exec(block)?.[0];
    const coordsSource = pointBlock
      ? tagContent(pointBlock, 'coordinates') ?? coordsRaw
      : coordsRaw;
    // If the placemark has a LineString/Polygon but no Point, skip.
    if (!pointBlock && /<(linestring|polygon)\b/i.test(block)) {
      continue;
    }
    const coords = parseCoordinates(coordsSource);
    if (!coords) continue;

    if (places.some((place) => nearlySame(place, coords))) {
      continue;
    }

    const name = tagContent(block, 'name') ?? `地點 ${places.length + 1}`;
    const description = tagContent(block, 'description');
    places.push({
      name,
      description,
      latitude: coords.latitude,
      longitude: coords.longitude,
    });
  }

  if (places.length === 0) {
    throw new KmlParseError('KML 裡沒有可匯入的地點（需要含座標的 Placemark）');
  }

  return places;
}

export function kmlPlaceToPlaceRef(place: KmlPlace): PlaceRef {
  return {
    placeId: stableKmlPlaceId(place.name, place.latitude, place.longitude),
    label: place.name,
    formattedAddress: place.description?.slice(0, 200) ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

export function kmlPlacesToPlaceRefs(places: readonly KmlPlace[]): PlaceRef[] {
  return places.map(kmlPlaceToPlaceRef);
}
