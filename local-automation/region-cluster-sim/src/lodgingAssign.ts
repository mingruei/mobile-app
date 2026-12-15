import { estimateChainLoad, type DriveEstimateParams } from './dayLoadEstimate.ts';
import { haversineKm } from './haversine.ts';
import type { DwellEstimate } from './dwellEstimate.ts';
import type {
  CapacityParams,
  CapacityResult,
  ClusterResult,
  DayDraft,
  DayStopDraft,
  LatLng,
  LodgingSchedule,
  Outlier,
  SimPlace,
} from './types.ts';
import { DEFAULT_CAPACITY_PARAMS } from './capacity.ts';

export type LodgingAssignOptions = {
  places: readonly SimPlace[];
  cluster: ClusterResult;
  lodging: LodgingSchedule;
  existingDayCount: number;
  params?: Partial<CapacityParams>;
  mustVisitIndexes?: ReadonlySet<number>;
  lodgingBiasKm?: number;
  /** Per-place dwell minutes (heuristic/AI). Missing → params.defaultDwellMinutes. */
  dwellByPlace?: ReadonlyMap<number, DwellEstimate | number>;
  /** Soft day time budget. Default 600. */
  dayBudgetMinutes?: number;
  /** Pack by dwell + buffered drive instead of maxStops. Default true. */
  packByTime?: boolean;
  driveEstimate?: DriveEstimateParams;
  /** Absolute stop ceiling even when packing by time (sanity). Default 8. */
  hardMaxStops?: number;
};

function placePoint(place: SimPlace): LatLng {
  return { latitude: place.latitude, longitude: place.longitude };
}

function lodgingPoint(lodging: LodgingSchedule, dayIndex: number) {
  const night = lodging.nights.find((n) => n.dayIndex === dayIndex);
  if (!night) return null;
  return {
    label: night.lodging.label,
    latitude: night.lodging.latitude,
    longitude: night.lodging.longitude,
  };
}

function dayStartPoint(
  lodging: LodgingSchedule,
  dayIndex: number,
): LatLng | null {
  if (dayIndex === 1 && lodging.tripStart) {
    return {
      latitude: lodging.tripStart.latitude,
      longitude: lodging.tripStart.longitude,
    };
  }
  const prev = lodgingPoint(lodging, dayIndex - 1);
  if (prev) return prev;
  return lodgingPoint(lodging, dayIndex);
}

function resolveDwell(
  placeIndex: number,
  dwellByPlace: LodgingAssignOptions['dwellByPlace'],
  fallback: number,
): number {
  const raw = dwellByPlace?.get(placeIndex);
  if (raw == null) return fallback;
  if (typeof raw === 'number') return raw;
  return raw.dwellMinutes;
}

/**
 * Score a place against a day's lodging. Lower is better.
 * lodgingBiasKm soft-pulls borderline places toward their booked night city.
 */
function scorePlaceForDay(
  place: SimPlace,
  dayIndex: number,
  lodging: LodgingSchedule,
  lodgingBiasKm: number,
): number {
  const tonight = lodgingPoint(lodging, dayIndex);
  if (!tonight) return Infinity;
  const toTonight = haversineKm(placePoint(place), tonight);

  const prev = lodgingPoint(lodging, dayIndex - 1);
  const start =
    dayIndex === 1 && lodging.tripStart ? lodging.tripStart : prev;

  const fromStart = start
    ? haversineKm(placePoint(place), start)
    : toTonight;

  return toTonight + 0.35 * fromStart - lodgingBiasKm * 0.15;
}

function orderStopsFromStart(
  places: readonly SimPlace[],
  indexes: readonly number[],
  start: LatLng | null,
): number[] {
  return [...indexes].sort((a, b) => {
    if (!start) return a - b;
    return (
      haversineKm(placePoint(places[a]!), start) -
      haversineKm(placePoint(places[b]!), start)
    );
  });
}

function estimateDayLoadForStops(
  places: readonly SimPlace[],
  lodging: LodgingSchedule,
  dayIndex: number,
  stopIndexes: readonly number[],
  dwellOf: (placeIndex: number) => number,
  driveEstimate: DriveEstimateParams,
): number {
  const start = dayStartPoint(lodging, dayIndex);
  const end = lodgingPoint(lodging, dayIndex);
  if (!start || !end) return Infinity;

  const ordered = orderStopsFromStart(places, stopIndexes, start);
  const points: LatLng[] = [start];
  const dwells: number[] = [0];
  for (const idx of ordered) {
    const place = places[idx];
    if (!place?.hasCoords) continue;
    points.push(placePoint(place));
    dwells.push(dwellOf(idx));
  }
  points.push(end);
  dwells.push(0);
  return estimateChainLoad(points, dwells, driveEstimate).dayLoadMinutes;
}

export function assignDaysByLodging(options: LodgingAssignOptions): CapacityResult {
  const {
    places,
    cluster,
    lodging,
    existingDayCount,
    mustVisitIndexes = new Set(),
    lodgingBiasKm = 25,
    dwellByPlace,
    packByTime = true,
    dayBudgetMinutes = 600,
    driveEstimate = { speedKmh: 40, bufferRatio: 0.1 },
    hardMaxStops = 8,
  } = options;
  const params: CapacityParams = {
    ...DEFAULT_CAPACITY_PARAMS,
    ...options.params,
  };

  const dwellOf = (placeIndex: number) =>
    resolveDwell(placeIndex, dwellByPlace, params.defaultDwellMinutes);

  const dayIndexes = lodging.nights
    .map((n) => n.dayIndex)
    .filter((d) => d >= 1 && d <= existingDayCount)
    .sort((a, b) => a - b);

  const pendingFiltered = [...cluster.outliers].filter(
    (o) => !mustVisitIndexes.has(o.placeIndex),
  );
  const candidateIndexes = new Set<number>();

  for (const region of cluster.regions) {
    for (const idx of region.placeIndexes) candidateIndexes.add(idx);
  }
  for (const idx of mustVisitIndexes) candidateIndexes.add(idx);

  const dayStops = new Map<number, number[]>();
  for (const d of dayIndexes) dayStops.set(d, []);

  const scored: Array<{ placeIndex: number; dayIndex: number; score: number }> =
    [];
  for (const placeIndex of candidateIndexes) {
    const place = places[placeIndex];
    if (!place?.hasCoords) continue;
    let bestDay = -1;
    let bestScore = Infinity;
    for (const dayIndex of dayIndexes) {
      const score = scorePlaceForDay(place, dayIndex, lodging, lodgingBiasKm);
      if (score < bestScore) {
        bestScore = score;
        bestDay = dayIndex;
      }
    }
    if (bestDay >= 0) {
      scored.push({ placeIndex, dayIndex: bestDay, score: bestScore });
    }
  }

  scored.sort((a, b) => {
    const am = mustVisitIndexes.has(a.placeIndex) ? 0 : 1;
    const bm = mustVisitIndexes.has(b.placeIndex) ? 0 : 1;
    if (am !== bm) return am - bm;
    return a.score - b.score;
  });

  const stopCeiling = packByTime
    ? Math.max(hardMaxStops, params.maxStopsPerDay)
    : params.maxStopsPerDay;

  const canFit = (
    dayIndex: number,
    placeIndex: number,
  ): { ok: boolean; load: number } => {
    const current = dayStops.get(dayIndex) ?? [];
    if (current.length >= stopCeiling) {
      return { ok: false, load: Infinity };
    }
    if (!packByTime) {
      return { ok: current.length < params.maxStopsPerDay, load: current.length };
    }
    const next = [...current, placeIndex];
    const load = estimateDayLoadForStops(
      places,
      lodging,
      dayIndex,
      next,
      dwellOf,
      driveEstimate,
    );
    return { ok: load <= dayBudgetMinutes, load };
  };

  for (const item of scored) {
    const place = places[item.placeIndex]!;
    const tonight = lodgingPoint(lodging, item.dayIndex);
    if (!tonight) continue;

    const dist = haversineKm(placePoint(place), tonight);
    if (dist > lodgingBiasKm * 2.2 && !mustVisitIndexes.has(item.placeIndex)) {
      pendingFiltered.push({
        placeIndex: item.placeIndex,
        nearestRegionId: null,
        distanceKm: dist,
        reason: 'lodging',
      });
      continue;
    }

    let targetDay = item.dayIndex;
    let fit = canFit(targetDay, item.placeIndex);

    if (!fit.ok) {
      const sameLabelDays = dayIndexes
        .filter((d) => {
          const n = lodgingPoint(lodging, d);
          return n && n.label === tonight.label;
        })
        .map((d) => ({ dayIndex: d, fit: canFit(d, item.placeIndex) }))
        .filter((x) => x.fit.ok)
        .sort((a, b) => a.fit.load - b.fit.load);

      if (sameLabelDays.length > 0) {
        targetDay = sameLabelDays[0]!.dayIndex;
        fit = sameLabelDays[0]!.fit;
      } else if (!mustVisitIndexes.has(item.placeIndex)) {
        pendingFiltered.push({
          placeIndex: item.placeIndex,
          nearestRegionId: null,
          distanceKm: dist,
          reason: 'capacity',
        });
        continue;
      }
      // Must-visit may still exceed budget when no day fits.
    }

    dayStops.get(targetDay)!.push(item.placeIndex);
  }

  const days: DayDraft[] = [];
  for (const dayIndex of dayIndexes) {
    const indexes = dayStops.get(dayIndex) ?? [];
    const start = dayStartPoint(lodging, dayIndex);
    const ordered = orderStopsFromStart(places, indexes, start);
    const stops: DayStopDraft[] = ordered.map((placeIndex) => ({
      placeIndex,
      regionId: 'lodging',
      dwellMinutes: dwellOf(placeIndex),
      notes: mustVisitIndexes.has(placeIndex) ? 'must-visit' : '',
    }));
    const night = lodgingPoint(lodging, dayIndex);
    days.push({
      dayIndex,
      regionIds: ['lodging'],
      stops,
      summary: night ? `住宿：${night.label}` : '',
    });
  }

  const trimmed = days.filter((d) => d.dayIndex <= existingDayCount);
  while (trimmed.length < existingDayCount) {
    const next = trimmed.length + 1;
    trimmed.push({
      dayIndex: next,
      regionIds: ['lodging'],
      stops: [],
      summary: '',
    });
  }

  return {
    days: trimmed,
    suggestedDayCount: trimmed.filter((d) => d.stops.length > 0).length,
    existingDayCount,
    fitsTripDays: true,
    extraDaysNeeded: 0,
    pendingUserDecision: pendingFiltered,
    params,
  };
}
