import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { dayEndPlace, dayStartPlace } from './dayItinerary';
import type { MultiDayItineraryPlan } from './kmlItineraryPlan';
import {
  hasConfiguredOutboundFlight,
  resolveOutboundArrivalAirportPlace,
} from './returnAirport';

export type PlanningDayAnchor = {
  dayIndex: number;
  date: string;
  start: PlaceRef | null;
  end: PlaceRef | null;
  startLabel: string;
  endLabel: string;
};

type LatLng = { latitude: number; longitude: number };

function hasCoords(place: PlaceRef | null | undefined): place is PlaceRef {
  return (
    place != null &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Approximate km between two WGS84 points. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const r = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Project point P onto segment AB.
 * Returns distanceKm to segment and t in [0,1] clamped progress along AB.
 */
export function distanceToSegmentKm(
  point: LatLng,
  start: LatLng,
  end: LatLng,
): { distanceKm: number; t: number } {
  const abKm = haversineKm(start, end);
  if (abKm < 0.05) {
    return { distanceKm: haversineKm(point, start), t: 0 };
  }

  // Equirectangular local projection around segment midpoint for stable math.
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
  const apx = px - ax;
  const apy = py - ay;
  const abLen2 = abx * abx + aby * aby;
  const rawT = abLen2 > 0 ? (apx * abx + apy * aby) / abLen2 : 0;
  const t = Math.min(1, Math.max(0, rawT));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  // Convert local radians delta back to approx km (1 rad * R).
  const dx = (px - cx) * 6371;
  const dy = (py - cy) * 6371;
  return { distanceKm: Math.sqrt(dx * dx + dy * dy), t };
}

/**
 * Day corridor for AI / geo planning:
 * - Day 0 start: rental pickup, else outbound arrival airport, else dayStartPlace
 * - Other days: previous lodging (dayStartPlace)
 * - End: lodging or return airport (dayEndPlace)
 */
export function planningDayAnchors(trip: Trip): PlanningDayAnchor[] {
  return trip.days.map((day, dayIndex) => {
    let start = dayStartPlace(trip, dayIndex);
    if (dayIndex === 0 && !hasCoords(start) && hasConfiguredOutboundFlight(trip)) {
      const arrival = resolveOutboundArrivalAirportPlace(trip);
      if (arrival) start = arrival;
    }

    const end = dayEndPlace(trip, dayIndex);
    return {
      dayIndex,
      date: day.date,
      start,
      end,
      startLabel: start?.label ?? 'none',
      endLabel: end?.label ?? 'none',
    };
  });
}

function corridorScore(
  place: PlaceRef,
  start: PlaceRef | null,
  end: PlaceRef | null,
): { score: number; t: number } {
  if (!hasCoords(place)) {
    return { score: Number.POSITIVE_INFINITY, t: 0.5 };
  }
  if (hasCoords(start) && hasCoords(end)) {
    const { distanceKm, t } = distanceToSegmentKm(place, start, end);
    // Prefer places on/near the lodging–lodging (or airport–lodging) move that day.
    // Outside the segment still allowed but penalized.
    const outsidePenalty = t <= 0.02 || t >= 0.98 ? distanceKm * 0.15 : 0;
    return { score: distanceKm + outsidePenalty, t };
  }
  if (hasCoords(end)) {
    return { score: haversineKm(place, end), t: 1 };
  }
  if (hasCoords(start)) {
    return { score: haversineKm(place, start), t: 0 };
  }
  return { score: Number.POSITIVE_INFINITY, t: 0.5 };
}

/**
 * Assign each place to the day whose start→end corridor it fits best,
 * then order stops along that corridor (airport/hotel A → hotel B).
 */
export function assignPlacesToDayCorridors(
  trip: Trip,
  places: readonly PlaceRef[],
): MultiDayItineraryPlan {
  const anchors = planningDayAnchors(trip);
  const dayCount = anchors.length;
  if (dayCount === 0) {
    return { days: [] };
  }

  const byDay = new Map<number, Array<{ placeIndex: number; t: number }>>();
  for (let i = 0; i < dayCount; i += 1) {
    byDay.set(i, []);
  }

  places.forEach((place, placeIndex) => {
    let bestDay = 0;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestT = 0.5;
    for (const anchor of anchors) {
      const { score, t } = corridorScore(place, anchor.start, anchor.end);
      if (score < bestScore) {
        bestScore = score;
        bestDay = anchor.dayIndex;
        bestT = t;
      }
    }
    byDay.get(bestDay)!.push({ placeIndex, t: bestT });
  });

  return {
    days: anchors.map((anchor) => {
      const ordered = [...(byDay.get(anchor.dayIndex) ?? [])].sort((a, b) => a.t - b.t);
      return {
        dayIndex: anchor.dayIndex,
        stops: ordered.map((item) => ({
          placeIndex: item.placeIndex,
          dwellMinutes: 60,
          notes: '',
        })),
      };
    }),
  };
}
