import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { estimateChainLoad } from './dayLoadEstimate';
import { heuristicDwellMinutes } from './dwellEstimate';
import {
  haversineKm,
  planningDayAnchors,
  type TimeBudgetAssignResult,
} from './itineraryGeoAssign';
import type { MultiDayItineraryPlan, PlaceDayAssignment } from './kmlItineraryPlan';
import { matchMustVisit, type MustVisitResult } from './mustVisit';
import {
  candidateIndexesFromCluster,
  clusterPlaces,
  filterClusterByTripCorridor,
  type PlaceClusterResult,
} from './placeCluster';
import {
  maxStopsForBudget,
  MIN_SIGHTSEEING_MINUTES,
  planningDayWindows,
  sightseeingBudgetMinutes,
  type PlanningDayWindow,
} from './planningDayWindows';
import {
  applySuggestedStayAreasToTrip,
  suggestLodgingAreas,
  suggestedStayForDay,
  type SuggestedLodgingStay,
} from './suggestLodgingAreas';

export type AutoPlanOptions = {
  mustPatterns?: readonly string[];
  dayBudgetMinutes?: number;
  driveBufferRatio?: number;
  corridorMaxKm?: number;
  /** When true (default), filter clusters by trip start→end corridor. */
  useCorridorFilter?: boolean;
};

export type AutoPlanResult = TimeBudgetAssignResult & {
  cluster: PlaceClusterResult;
  must: MustVisitResult;
  stays: SuggestedLodgingStay[];
  dayWindows: PlanningDayWindow[];
};

function hasCoords(
  place: { latitude: number; longitude: number } | null | undefined,
): boolean {
  return (
    place != null &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

function remapStaysToOriginalPlaces(
  stays: readonly SuggestedLodgingStay[],
  assignments: readonly PlaceDayAssignment[],
): SuggestedLodgingStay[] {
  return stays.map((stay) => ({
    ...stay,
    placeIndexes: assignments
      .map((assigned, placeIndex) =>
        typeof assigned === 'number' && stay.visitDayIndexes.includes(assigned)
          ? placeIndex
          : -1,
      )
      .filter((placeIndex) => placeIndex >= 0),
  }));
}

function dayStopIndexes(
  assignments: readonly PlaceDayAssignment[],
  dayIndex: number,
): number[] {
  return assignments
    .map((assigned, placeIndex) => (assigned === dayIndex ? placeIndex : -1))
    .filter((placeIndex) => placeIndex >= 0);
}

function dayLoadMinutes(
  trip: Trip,
  places: readonly PlaceRef[],
  dayIndex: number,
  stopIndexes: readonly number[],
  driveBufferRatio: number,
): number {
  const anchors = planningDayAnchors(trip);
  const anchor = anchors[dayIndex];
  if (!anchor || !hasCoords(anchor.start) || !hasCoords(anchor.end)) {
    return stopIndexes.reduce(
      (sum, index) => sum + heuristicDwellMinutes(places[index]?.label ?? ''),
      0,
    );
  }
  const ordered = [...stopIndexes].sort((a, b) => {
    const placeA = places[a]!;
    const placeB = places[b]!;
    return haversineKm(anchor.start!, placeA) - haversineKm(anchor.start!, placeB);
  });
  const points = [
    { latitude: anchor.start.latitude, longitude: anchor.start.longitude },
    ...ordered.map((index) => ({
      latitude: places[index]!.latitude,
      longitude: places[index]!.longitude,
    })),
    { latitude: anchor.end.latitude, longitude: anchor.end.longitude },
  ];
  return estimateChainLoad(points, [0, ...ordered.map((index) => heuristicDwellMinutes(places[index]?.label ?? '')), 0], {
    speedKmh: 40,
    bufferRatio: driveBufferRatio,
  }).dayLoadMinutes;
}

function nearestStayDay(
  place: PlaceRef,
  stays: readonly SuggestedLodgingStay[],
): number | null {
  let bestDay: number | null = null;
  let bestKm = Infinity;
  for (const stay of stays) {
    const km = haversineKm(place, stay.centroid);
    if (km >= bestKm) continue;
    const visitDays = stay.visitDayIndexes.length > 0 ? stay.visitDayIndexes : stay.nightDayIndexes;
    if (visitDays.length === 0) continue;
    bestKm = km;
    bestDay = visitDays[0] ?? null;
  }
  return bestDay;
}

function buildPlan(
  trip: Trip,
  places: readonly PlaceRef[],
  assignments: readonly PlaceDayAssignment[],
  mustIndexes: ReadonlySet<number>,
): MultiDayItineraryPlan {
  const anchors = planningDayAnchors(trip);
  return {
    days: trip.days.map((_, dayIndex) => {
      const indexes = dayStopIndexes(assignments, dayIndex);
      const start = anchors[dayIndex]?.start;
      const ordered = [...indexes].sort((a, b) => {
        if (!start || !hasCoords(start)) return 0;
        return haversineKm(start, places[a]!) - haversineKm(start, places[b]!);
      });
      return {
        dayIndex,
        stops: ordered.map((placeIndex) => ({
          placeIndex,
          dwellMinutes: heuristicDwellMinutes(places[placeIndex]?.label ?? ''),
          notes: mustIndexes.has(placeIndex) ? 'must-visit' : '',
        })),
      };
    }),
  };
}

/**
 * One-shot itinerary plan:
 * 1. cluster / must-visit filter
 * 2. plan overnight stay areas from route + trip length
 * 3. assign each day's sights around those stay points
 */
export function autoPlanItinerary(
  trip: Trip,
  places: readonly PlaceRef[],
  options?: AutoPlanOptions,
): AutoPlanResult {
  const must = matchMustVisit(places, options?.mustPatterns ?? []);
  let cluster = clusterPlaces(places);
  const dayBudgetMinutes = options?.dayBudgetMinutes ?? 600;
  const driveBufferRatio = options?.driveBufferRatio ?? 0.1;
  const dayWindows = planningDayWindows(trip, dayBudgetMinutes);

  const anchors = planningDayAnchors(trip);
  const firstStart = anchors[0]?.start;
  const lastEnd = anchors[anchors.length - 1]?.end;
  const useCorridor = options?.useCorridorFilter !== false;
  const roundTrip =
    firstStart &&
    lastEnd &&
    Number.isFinite(firstStart.latitude) &&
    Number.isFinite(lastEnd.latitude) &&
    haversineKm(firstStart, lastEnd) < 25;
  if (
    useCorridor &&
    firstStart &&
    lastEnd &&
    Number.isFinite(firstStart.latitude) &&
    Number.isFinite(lastEnd.latitude) &&
    !roundTrip
  ) {
    cluster = filterClusterByTripCorridor(
      places,
      cluster,
      firstStart,
      lastEnd,
      options?.corridorMaxKm ?? 70,
    );
  }

  const { candidates } = candidateIndexesFromCluster(cluster, must.placeIndexes);
  const subsetToOriginal = [...candidates].sort((a, b) => a - b);
  const subsetPlaceRefs = subsetToOriginal.map((i) => places[i]!);

  const lodging = suggestLodgingAreas(trip, subsetPlaceRefs);
  const planningTrip =
    lodging.stays.length > 0
      ? applySuggestedStayAreasToTrip(trip, lodging.stays)
      : trip;

  const assignments: PlaceDayAssignment[] = places.map(() => 'pending');
  for (let subsetIndex = 0; subsetIndex < lodging.assignments.length; subsetIndex += 1) {
    const original = subsetToOriginal[subsetIndex]!;
    assignments[original] = lodging.assignments[subsetIndex] ?? 'pending';
  }

  for (const original of must.placeIndexes) {
    if (typeof assignments[original] === 'number') continue;
    const place = places[original];
    if (!place) continue;
    const dayIndex = nearestStayDay(place, lodging.stays);
    if (dayIndex != null) assignments[original] = dayIndex;
  }

  const maxStops = maxStopsForBudget(dayBudgetMinutes, 5);
  for (let dayIndex = 0; dayIndex < trip.days.length; dayIndex += 1) {
    const budget = Math.min(
      dayBudgetMinutes,
      sightseeingBudgetMinutes(trip, dayIndex, dayBudgetMinutes),
    );
    const stay = suggestedStayForDay(lodging.stays, dayIndex);
    let stops = dayStopIndexes(assignments, dayIndex);
    const overflow: number[] = [];
    while (
      stops.length > 0 &&
      (budget < MIN_SIGHTSEEING_MINUTES ||
        stops.length > maxStops ||
        dayLoadMinutes(planningTrip, places, dayIndex, stops, driveBufferRatio) > budget)
    ) {
      const ranked = [...stops].sort((a, b) => {
        const mustA = must.placeIndexes.has(a) ? 1 : 0;
        const mustB = must.placeIndexes.has(b) ? 1 : 0;
        if (mustA !== mustB) return mustA - mustB;
        const stayPoint = stay?.centroid ?? planningDayAnchors(planningTrip)[dayIndex]?.end;
        if (!stayPoint) return 0;
        return haversineKm(places[b]!, stayPoint) - haversineKm(places[a]!, stayPoint);
      });
      const drop = ranked[0];
      if (drop == null) break;
      if (
        must.placeIndexes.has(drop) &&
        stops.every((index) => must.placeIndexes.has(index))
      ) {
        break;
      }
      overflow.push(drop);
      assignments[drop] = 'pending';
      stops = stops.filter((index) => index !== drop);
    }
    for (const placeIndex of overflow) {
      if (must.placeIndexes.has(placeIndex)) {
        assignments[placeIndex] = dayIndex;
      }
    }
  }

  const pendingPlaceIndexes = assignments
    .map((assigned, index) => (assigned === 'pending' ? index : -1))
    .filter((index) => index >= 0);

  return {
    plan: buildPlan(planningTrip, places, assignments, must.placeIndexes),
    assignments,
    pendingPlaceIndexes,
    cluster,
    must,
    stays: remapStaysToOriginalPlaces(lodging.stays, assignments),
    dayWindows: lodging.dayWindows.length > 0 ? lodging.dayWindows : dayWindows,
  };
}
