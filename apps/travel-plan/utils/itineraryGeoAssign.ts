import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import {
  estimateChainLoad,
  type DriveEstimateParams,
} from './dayLoadEstimate';
import { dayEndPlace, dayStartPlace } from './dayItinerary';
import {
  DEFAULT_DAY_BUDGET_MINUTES,
  DEFAULT_DRIVE_BUFFER_RATIO,
} from './dayLoadSummary';
import { estimateDwellsForLabels, heuristicDwellMinutes } from './dwellEstimate';
import type {
  MultiDayItineraryPlan,
  PlaceDayAssignment,
} from './kmlItineraryPlan';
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
 * Dwell minutes use label heuristics (not a flat 60).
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

  const dwells = estimateDwellsForLabels(places.map((p) => p.label));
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
          dwellMinutes: dwells.get(item.placeIndex)?.dwellMinutes ?? 60,
          notes: '',
        })),
      };
    }),
  };
}

export type TimeBudgetAssignOptions = {
  dayBudgetMinutes?: number;
  driveEstimate?: DriveEstimateParams;
  /** Absolute stop ceiling per day (sanity). Default 8. */
  hardMaxStops?: number;
  /** Prefer these placeIndexes even if over soft budget. */
  mustVisitIndexes?: ReadonlySet<number>;
  /** Max corridor distance (km) before forcing pending. Default unlimited. */
  maxCorridorKm?: number;
};

export type TimeBudgetAssignResult = {
  plan: MultiDayItineraryPlan;
  /** Per placeIndex: dayIndex | 'pending' */
  assignments: PlaceDayAssignment[];
  pendingPlaceIndexes: number[];
};

function placeLatLng(place: PlaceRef): { latitude: number; longitude: number } {
  return { latitude: place.latitude, longitude: place.longitude };
}

function estimateDayLoadForIndexes(
  trip: Trip,
  places: readonly PlaceRef[],
  dayIndex: number,
  stopIndexes: readonly number[],
  dwellOf: (placeIndex: number) => number,
  driveEstimate: DriveEstimateParams,
): number {
  const anchors = planningDayAnchors(trip);
  const anchor = anchors[dayIndex];
  if (!anchor || !hasCoords(anchor.start) || !hasCoords(anchor.end)) {
    // Without both anchors, fall back to dwell-only load.
    return stopIndexes.reduce((sum, idx) => sum + dwellOf(idx), 0);
  }

  const scored = stopIndexes.map((placeIndex) => {
    const place = places[placeIndex]!;
    const { t } = corridorScore(place, anchor.start, anchor.end);
    return { placeIndex, t };
  });
  scored.sort((a, b) => a.t - b.t);

  const points = [placeLatLng(anchor.start)];
  const dwells = [0];
  for (const item of scored) {
    const place = places[item.placeIndex];
    if (!place || !hasCoords(place)) continue;
    points.push(placeLatLng(place));
    dwells.push(dwellOf(item.placeIndex));
  }
  points.push(placeLatLng(anchor.end));
  dwells.push(0);
  return estimateChainLoad(points, dwells, driveEstimate).dayLoadMinutes;
}

/**
 * Corridor-preferring assignment packed by dwell + buffered crow-flight drive.
 * Overflow (or far-off corridor) goes to pending — not discarded.
 */
export function assignPlacesToDaysByTimeBudget(
  trip: Trip,
  places: readonly PlaceRef[],
  options?: TimeBudgetAssignOptions,
): TimeBudgetAssignResult {
  const dayBudgetMinutes = options?.dayBudgetMinutes ?? DEFAULT_DAY_BUDGET_MINUTES;
  const driveEstimate: DriveEstimateParams = {
    speedKmh: options?.driveEstimate?.speedKmh ?? 40,
    bufferRatio: options?.driveEstimate?.bufferRatio ?? DEFAULT_DRIVE_BUFFER_RATIO,
  };
  const hardMaxStops = options?.hardMaxStops ?? 8;
  const mustVisitIndexes = options?.mustVisitIndexes ?? new Set<number>();
  const maxCorridorKm = options?.maxCorridorKm;

  const anchors = planningDayAnchors(trip);
  const dayCount = anchors.length;
  const assignments: PlaceDayAssignment[] = places.map(() => 'pending');
  if (dayCount === 0) {
    return {
      plan: { days: [] },
      assignments,
      pendingPlaceIndexes: places.map((_, i) => i),
    };
  }

  const dwells = estimateDwellsForLabels(places.map((p) => p.label));
  const dwellOf = (placeIndex: number) =>
    dwells.get(placeIndex)?.dwellMinutes ?? heuristicDwellMinutes(places[placeIndex]?.label ?? '');

  const dayStops = new Map<number, number[]>();
  for (let i = 0; i < dayCount; i += 1) dayStops.set(i, []);

  type Scored = { placeIndex: number; dayIndex: number; score: number; t: number };
  const scored: Scored[] = [];
  places.forEach((place, placeIndex) => {
    if (!hasCoords(place)) return;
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
    scored.push({ placeIndex, dayIndex: bestDay, score: bestScore, t: bestT });
  });

  scored.sort((a, b) => {
    const am = mustVisitIndexes.has(a.placeIndex) ? 0 : 1;
    const bm = mustVisitIndexes.has(b.placeIndex) ? 0 : 1;
    if (am !== bm) return am - bm;
    return a.score - b.score;
  });

  const canFit = (dayIndex: number, placeIndex: number): { ok: boolean; load: number } => {
    const current = dayStops.get(dayIndex) ?? [];
    if (current.length >= hardMaxStops) return { ok: false, load: Infinity };
    const next = [...current, placeIndex];
    const load = estimateDayLoadForIndexes(
      trip,
      places,
      dayIndex,
      next,
      dwellOf,
      driveEstimate,
    );
    return { ok: load <= dayBudgetMinutes, load };
  };

  const sameLodgingDays = (dayIndex: number): number[] => {
    const end = anchors[dayIndex]?.end;
    if (!end) return [dayIndex];
    return anchors
      .filter(
        (a) =>
          a.end &&
          Math.abs(a.end.latitude - end.latitude) < 1e-4 &&
          Math.abs(a.end.longitude - end.longitude) < 1e-4,
      )
      .map((a) => a.dayIndex);
  };

  for (const item of scored) {
    if (
      maxCorridorKm != null &&
      item.score > maxCorridorKm &&
      !mustVisitIndexes.has(item.placeIndex)
    ) {
      continue; // stays pending
    }

    let targetDay = item.dayIndex;
    let fit = canFit(targetDay, item.placeIndex);
    if (!fit.ok) {
      const alternates = sameLodgingDays(item.dayIndex)
        .map((d) => ({ dayIndex: d, fit: canFit(d, item.placeIndex) }))
        .filter((x) => x.fit.ok)
        .sort((a, b) => a.fit.load - b.fit.load);
      if (alternates.length > 0) {
        targetDay = alternates[0]!.dayIndex;
        fit = alternates[0]!.fit;
      } else if (!mustVisitIndexes.has(item.placeIndex)) {
        continue; // pending
      }
      // must-visit may exceed budget
    }

    dayStops.get(targetDay)!.push(item.placeIndex);
    assignments[item.placeIndex] = targetDay;
  }

  const plan: MultiDayItineraryPlan = {
    days: anchors.map((anchor) => {
      const indexes = dayStops.get(anchor.dayIndex) ?? [];
      const ordered = [...indexes]
        .map((placeIndex) => {
          const place = places[placeIndex]!;
          const { t } = corridorScore(place, anchor.start, anchor.end);
          return { placeIndex, t };
        })
        .sort((a, b) => a.t - b.t);
      return {
        dayIndex: anchor.dayIndex,
        stops: ordered.map((item) => ({
          placeIndex: item.placeIndex,
          dwellMinutes: dwellOf(item.placeIndex),
          notes: mustVisitIndexes.has(item.placeIndex) ? 'must-visit' : '',
        })),
      };
    }),
  };

  const pendingPlaceIndexes = assignments
    .map((a, i) => (a === 'pending' ? i : -1))
    .filter((i) => i >= 0);

  return { plan, assignments, pendingPlaceIndexes };
}
