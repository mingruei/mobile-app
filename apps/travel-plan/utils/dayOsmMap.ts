import type { PlaceRef } from '../types/place';
import type { Trip, TripDay } from '../types/trip';
import { isPlaceStop } from './dayStop';
import type { PlaceDayAssignment } from './kmlItineraryPlan';
import { dayEndPlace, dayStartPlace } from './dayItinerary';

export type OsmMapPlace = {
  placeIndex: number;
  name: string;
  latitude: number;
  longitude: number;
  /** dayIndex | null discard | 'pending' 備用地點 */
  dayIndex: PlaceDayAssignment;
  /** Marker text; defaults to placeIndex + 1 (e.g. trip overview uses day number). */
  markerLabel?: string;
};

export type OsmMapAnchor = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  kind: 'start' | 'lodging' | 'airport';
};

/** Ordered itinerary polyline for one day (start → stops → lodging/airport). */
export type OsmMapRoute = {
  dayIndex: number;
  points: Array<{ latitude: number; longitude: number }>;
};

function hasMapCoords(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0)
  );
}

function pushRoutePoint(
  points: Array<{ latitude: number; longitude: number }>,
  latitude: number,
  longitude: number,
): void {
  const last = points[points.length - 1];
  if (
    last &&
    Math.abs(last.latitude - latitude) < 1e-6 &&
    Math.abs(last.longitude - longitude) < 1e-6
  ) {
    return;
  }
  points.push({ latitude, longitude });
}

/**
 * Day route for map arrows: 出發 → 景點（行程順序）→ 住宿／航站.
 * Includes return to lodging even when start and end are the same place.
 */
export function buildDayOsmRoute(trip: Trip, dayIndex: number): OsmMapRoute | null {
  const day = trip.days[dayIndex];
  if (!day) return null;

  const points: Array<{ latitude: number; longitude: number }> = [];
  const start = dayStartPlace(trip, dayIndex);
  if (start && hasMapCoords(start.latitude, start.longitude)) {
    pushRoutePoint(points, start.latitude, start.longitude);
  }
  for (const place of buildDayOsmPlaces(day, dayIndex)) {
    pushRoutePoint(points, place.latitude, place.longitude);
  }
  const end = dayEndPlace(trip, dayIndex);
  if (end && hasMapCoords(end.latitude, end.longitude)) {
    pushRoutePoint(points, end.latitude, end.longitude);
  }
  if (points.length < 2) return null;
  return { dayIndex, points };
}

export function buildTripOsmRoutes(trip: Trip): OsmMapRoute[] {
  const routes: OsmMapRoute[] = [];
  for (let dayIndex = 0; dayIndex < trip.days.length; dayIndex += 1) {
    const route = buildDayOsmRoute(trip, dayIndex);
    if (route) routes.push(route);
  }
  return routes;
}

/** Sightseeing stops for OSM — placeIndex = day.stops index; marker matches stopMapNumber. */
export function buildDayOsmPlaces(day: TripDay, dayIndex: number): OsmMapPlace[] {
  const places: OsmMapPlace[] = [];
  day.stops.forEach((stop, placeIndex) => {
    if (!isPlaceStop(stop) || !stop.place) return;
    if (!hasMapCoords(stop.place.latitude, stop.place.longitude)) return;
    const number = stopMapNumber(day, stop.id);
    places.push({
      placeIndex,
      name: stop.place.label,
      latitude: stop.place.latitude,
      longitude: stop.place.longitude,
      dayIndex,
      ...(number != null ? { markerLabel: String(number) } : {}),
    });
  });
  return places;
}

function anchorKindForPlace(
  place: PlaceRef,
  role: 'start' | 'end',
): OsmMapAnchor['kind'] {
  if (place.placeId.startsWith('airport:')) return 'airport';
  return role === 'start' ? 'start' : 'lodging';
}

/** Departure origin + end lodging / return airport as labeled anchors. */
export function buildDayOsmAnchors(trip: Trip, dayIndex: number): OsmMapAnchor[] {
  const start = dayStartPlace(trip, dayIndex);
  const end = dayEndPlace(trip, dayIndex);
  const seen = new Set<string>();
  const out: OsmMapAnchor[] = [];

  const push = (place: PlaceRef | null, role: 'start' | 'end') => {
    if (!place || !hasMapCoords(place.latitude, place.longitude)) return;
    const key = `${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const kind = anchorKindForPlace(place, role);
    const prefix =
      kind === 'airport' ? '航站' : role === 'start' ? '出發' : '住宿';
    out.push({
      id: `${role}:${key}`,
      label: `${prefix} · ${place.label}`,
      latitude: place.latitude,
      longitude: place.longitude,
      kind,
    });
  };

  push(start, 'start');
  push(end, 'end');
  return out;
}

/** 1-based map/timeline number for a sightseeing stop; null if not in day.stops. */
export function stopMapNumber(day: TripDay, stopId: string): number | null {
  const index = day.stops.findIndex((stop) => stop.id === stopId);
  if (index < 0) return null;
  const stop = day.stops[index];
  if (!stop || !isPlaceStop(stop)) return null;
  // Number = count of place stops up to this index (time_block has no pin).
  let number = 0;
  for (let i = 0; i <= index; i += 1) {
    const entry = day.stops[i];
    if (entry && isPlaceStop(entry)) number += 1;
  }
  return number > 0 ? number : null;
}

export function anchorBadgeForKind(kind: OsmMapAnchor['kind']): string {
  if (kind === 'lodging') return '宿';
  if (kind === 'airport') return '航';
  return '出';
}

/**
 * All sightseeing stops across the trip for an overview OSM map.
 * Marker label = day number (1, 2, …); placeIndex stays unique for selection.
 */
export function buildTripOsmPlaces(trip: Trip): OsmMapPlace[] {
  const places: OsmMapPlace[] = [];
  let placeIndex = 0;
  trip.days.forEach((day, dayIndex) => {
    const markerLabel = String(dayIndex + 1);
    for (const stop of day.stops) {
      if (!isPlaceStop(stop) || !stop.place) continue;
      if (!hasMapCoords(stop.place.latitude, stop.place.longitude)) continue;
      places.push({
        placeIndex,
        name: stop.place.label,
        latitude: stop.place.latitude,
        longitude: stop.place.longitude,
        dayIndex,
        markerLabel,
      });
      placeIndex += 1;
    }
  });
  return places;
}

/** Deduped start / lodging / airport anchors for every day. */
export function buildTripOsmAnchors(trip: Trip): OsmMapAnchor[] {
  const seen = new Set<string>();
  const out: OsmMapAnchor[] = [];
  for (let dayIndex = 0; dayIndex < trip.days.length; dayIndex += 1) {
    for (const anchor of buildDayOsmAnchors(trip, dayIndex)) {
      const key = `${anchor.latitude.toFixed(5)},${anchor.longitude.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...anchor,
        id: `trip:${key}`,
        label: `Day ${dayIndex + 1} · ${anchor.label}`,
      });
    }
  }
  return out;
}
