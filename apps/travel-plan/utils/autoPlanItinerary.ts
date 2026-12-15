import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import {
  assignPlacesToDaysByTimeBudget,
  planningDayAnchors,
  type TimeBudgetAssignResult,
} from './itineraryGeoAssign';
import type { PlaceDayAssignment } from './kmlItineraryPlan';
import { matchMustVisit, type MustVisitResult } from './mustVisit';
import {
  candidateIndexesFromCluster,
  clusterPlaces,
  filterClusterByTripCorridor,
  type PlaceClusterResult,
} from './placeCluster';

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
};

/**
 * Full auto plan: cluster (+ optional corridor) → must-visit → time-budget pack.
 * Cluster/corridor outliers become pending (must-visit always stays a candidate).
 */
export function autoPlanItinerary(
  trip: Trip,
  places: readonly PlaceRef[],
  options?: AutoPlanOptions,
): AutoPlanResult {
  const must = matchMustVisit(places, options?.mustPatterns ?? []);
  let cluster = clusterPlaces(places);

  const anchors = planningDayAnchors(trip);
  const firstStart = anchors[0]?.start;
  const lastEnd = anchors[anchors.length - 1]?.end;
  const useCorridor = options?.useCorridorFilter !== false;
  if (
    useCorridor &&
    firstStart &&
    lastEnd &&
    Number.isFinite(firstStart.latitude) &&
    Number.isFinite(lastEnd.latitude)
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
  const mustInSubset = new Set(
    [...must.placeIndexes]
      .map((orig) => subsetToOriginal.indexOf(orig))
      .filter((i) => i >= 0),
  );

  const packed = assignPlacesToDaysByTimeBudget(trip, subsetPlaceRefs, {
    dayBudgetMinutes: options?.dayBudgetMinutes ?? 600,
    driveEstimate: {
      speedKmh: 40,
      bufferRatio: options?.driveBufferRatio ?? 0.1,
    },
    mustVisitIndexes: mustInSubset,
  });

  const assignments: PlaceDayAssignment[] = places.map(() => 'pending');
  for (let subsetIndex = 0; subsetIndex < packed.assignments.length; subsetIndex += 1) {
    const original = subsetToOriginal[subsetIndex]!;
    assignments[original] = packed.assignments[subsetIndex] ?? 'pending';
  }

  const plan = {
    days: packed.plan.days.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({
        ...stop,
        placeIndex: subsetToOriginal[stop.placeIndex] ?? stop.placeIndex,
        notes: must.placeIndexes.has(subsetToOriginal[stop.placeIndex] ?? -1)
          ? 'must-visit'
          : stop.notes,
      })),
    })),
  };

  const pendingPlaceIndexes = assignments
    .map((a, i) => (a === 'pending' ? i : -1))
    .filter((i) => i >= 0);

  return {
    plan,
    assignments,
    pendingPlaceIndexes,
    cluster,
    must,
  };
}
