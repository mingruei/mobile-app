import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { estimateChainLoad } from './dayLoadEstimate';
import { heuristicDwellMinutes } from './dwellEstimate';
import {
  distanceToSegmentKm,
  haversineKm,
  planningDayAnchors,
} from './itineraryGeoAssign';
import type { PlaceDayAssignment } from './kmlItineraryPlan';
import {
  clusterPlaces,
  type PlaceRegion,
} from './placeCluster';
import {
  maxStopsForBudget,
  MIN_SIGHTSEEING_MINUTES,
  planningDayWindows,
  type PlanningDayWindow,
} from './planningDayWindows';
import { isReturnDepartureDay } from './returnAirport';

export type SuggestedLodgingStay = {
  areaLabel: string;
  centroid: { latitude: number; longitude: number };
  /** Day indexes that overnight in this area. Last return-flight day is excluded. */
  nightDayIndexes: number[];
  /** Day indexes whose sightseeing is assigned around this area. */
  visitDayIndexes: number[];
  placeIndexes: number[];
};

export type SuggestLodgingAreasResult = {
  stays: SuggestedLodgingStay[];
  assignments: PlaceDayAssignment[];
  pendingPlaceIndexes: number[];
  dayWindows: PlanningDayWindow[];
};

const AREA_CLUSTER = { mergeKm: 18, outlierKm: 70 };
const ABSORB_SINGLETON_KM = 40;
const DAY_BUDGET_MINUTES = 600;
const RETURN_DAY_BUDGET_MINUTES = 360;
const HARD_MAX_STOPS = 8;
const RETURN_DAY_MAX_STOPS = 3;
const ROUND_TRIP_KM = 40;
const NEAR_END_KM = 40;
const LABEL_NEIGHBOR_KM = 8;
const NEAR_HOME_KM = 48;

type StayPlan = {
  region: PlaceRegion;
  nights: number;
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

function centroidPlace(region: PlaceRegion, label: string): PlaceRef {
  return {
    placeId: `area:${region.regionId}`,
    label,
    latitude: region.centroid.latitude,
    longitude: region.centroid.longitude,
  };
}

function regionFromMembers(
  places: readonly PlaceRef[],
  regionId: string,
  members: number[],
  extraSpanKm = 0,
): PlaceRegion {
  const pts = members
    .map((index) => places[index])
    .filter((place): place is PlaceRef => place != null && hasCoords(place));
  const centroid = {
    latitude: pts.reduce((sum, p) => sum + p.latitude, 0) / Math.max(1, pts.length),
    longitude:
      pts.reduce((sum, p) => sum + p.longitude, 0) / Math.max(1, pts.length),
  };
  let spanKm = extraSpanKm;
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      spanKm = Math.max(spanKm, haversineKm(pts[i]!, pts[j]!));
    }
  }
  return {
    regionId,
    placeIndexes: [...members].sort((a, b) => a - b),
    centroid,
    spanKm,
  };
}

function areaLabelForRegion(
  places: readonly PlaceRef[],
  region: PlaceRegion,
): string {
  let bestIndex = region.placeIndexes[0] ?? 0;
  let bestNeighbors = -1;
  let bestKm = Infinity;
  for (const placeIndex of region.placeIndexes) {
    const place = places[placeIndex];
    if (!place || !hasCoords(place)) continue;
    let neighbors = 0;
    for (const otherIndex of region.placeIndexes) {
      if (otherIndex === placeIndex) continue;
      const other = places[otherIndex];
      if (!other || !hasCoords(other)) continue;
      if (haversineKm(place, other) <= LABEL_NEIGHBOR_KM) neighbors += 1;
    }
    const km = haversineKm(place, region.centroid);
    if (
      neighbors > bestNeighbors ||
      (neighbors === bestNeighbors && km < bestKm)
    ) {
      bestNeighbors = neighbors;
      bestKm = km;
      bestIndex = placeIndex;
    }
  }
  const name = places[bestIndex]?.label?.trim() || region.regionId;
  return `${name}一帶`;
}

function orderRegionsFromStart(
  regions: readonly PlaceRegion[],
  start: { latitude: number; longitude: number } | null,
): PlaceRegion[] {
  if (regions.length <= 1) return [...regions];
  const remaining = [...regions];
  const ordered: PlaceRegion[] = [];
  let cursor = start ?? remaining[0]!.centroid;
  while (remaining.length > 0) {
    let best = 0;
    let bestKm = Infinity;
    remaining.forEach((region, index) => {
      const km = haversineKm(cursor, region.centroid);
      if (km < bestKm) {
        bestKm = km;
        best = index;
      }
    });
    const next = remaining.splice(best, 1)[0]!;
    ordered.push(next);
    cursor = next.centroid;
  }
  return ordered;
}

/**
 * Round trips visit farther regions first and keep nearby areas for the
 * return leg, so the last nights can sit back near the departure airport.
 */
function orderRegionsForRoundTrip(
  regions: readonly PlaceRegion[],
  start: { latitude: number; longitude: number },
): PlaceRegion[] {
  const nearestFirst = orderRegionsFromStart(regions, start);
  if (nearestFirst.length <= 2) return nearestFirst;

  const home = nearestFirst[0]!;
  const rest = nearestFirst.slice(1);
  const far = rest.filter(
    (region) => haversineKm(start, region.centroid) > NEAR_HOME_KM,
  );
  const near = rest.filter(
    (region) => haversineKm(start, region.centroid) <= NEAR_HOME_KM,
  );
  const farOrdered = orderRegionsFromStart(far, home.centroid);
  const nearStart =
    farOrdered[farOrdered.length - 1]?.centroid ?? home.centroid;
  const nearOrdered = orderRegionsFromStart(near, nearStart);
  return [home, ...farOrdered, ...nearOrdered];
}

/**
 * Open-jaw trips walk the arrival→departure corridor. Ordering by progress
 * keeps Usuki/Oita/Yufuin before Kitakyushu and Fukuoka, so the route does
 * not leave the east and later bounce back.
 */
function orderRegionsOpenJaw(
  regions: readonly PlaceRegion[],
  start: { latitude: number; longitude: number } | null,
  end: { latitude: number; longitude: number } | null,
): PlaceRegion[] {
  if (!start || !end) return orderRegionsFromStart(regions, start);
  return [...regions].sort((a, b) => {
    const ta = distanceToSegmentKm(a.centroid, start, end).t;
    const tb = distanceToSegmentKm(b.centroid, start, end).t;
    if (ta !== tb) return ta - tb;
    return haversineKm(start, a.centroid) - haversineKm(start, b.centroid);
  });
}

function orderRegionsForTrip(
  regions: readonly PlaceRegion[],
  start: { latitude: number; longitude: number } | null,
  end: { latitude: number; longitude: number } | null,
  roundTrip: boolean,
): PlaceRegion[] {
  if (roundTrip && start) return orderRegionsForRoundTrip(regions, start);
  if (start && end && haversineKm(start, end) >= ROUND_TRIP_KM) {
    return orderRegionsOpenJaw(regions, start, end);
  }
  return orderRegionsFromStart(regions, start);
}

function mergeClosestRegions(
  places: readonly PlaceRef[],
  regions: PlaceRegion[],
): PlaceRegion[] {
  if (regions.length < 2) return regions;
  let bestI = 0;
  let bestJ = 1;
  let bestKm = Infinity;
  for (let i = 0; i < regions.length; i += 1) {
    for (let j = i + 1; j < regions.length; j += 1) {
      const km = haversineKm(regions[i]!.centroid, regions[j]!.centroid);
      if (km < bestKm) {
        bestKm = km;
        bestI = i;
        bestJ = j;
      }
    }
  }
  const a = regions[bestI]!;
  const b = regions[bestJ]!;
  const merged = regionFromMembers(
    places,
    a.regionId,
    [...a.placeIndexes, ...b.placeIndexes],
    Math.max(a.spanKm, b.spanKm, bestKm),
  );
  return regions
    .filter((_, index) => index !== bestI && index !== bestJ)
    .concat(merged);
}

/** Fold lone places into a nearby cluster so they do not consume a whole night. */
function absorbSingletonRegions(
  places: readonly PlaceRef[],
  regions: PlaceRegion[],
): PlaceRegion[] {
  let current = [...regions];
  let changed = true;
  while (changed && current.length > 1) {
    changed = false;
    const singletonIndex = current.findIndex(
      (region) => region.placeIndexes.length === 1,
    );
    if (singletonIndex < 0) break;
    const singleton = current[singletonIndex]!;
    let nearestIndex = -1;
    let nearestKm = Infinity;
    current.forEach((region, index) => {
      if (index === singletonIndex) return;
      const km = haversineKm(singleton.centroid, region.centroid);
      if (km < nearestKm) {
        nearestKm = km;
        nearestIndex = index;
      }
    });
    if (nearestIndex < 0 || nearestKm > ABSORB_SINGLETON_KM) break;
    const host = current[nearestIndex]!;
    const merged = regionFromMembers(
      places,
      host.regionId,
      [...host.placeIndexes, ...singleton.placeIndexes],
      Math.max(host.spanKm, nearestKm),
    );
    current = current
      .filter((_, index) => index !== singletonIndex && index !== nearestIndex)
      .concat(merged);
    changed = true;
  }
  return current;
}

function estimateRegionDays(
  places: readonly PlaceRef[],
  region: PlaceRegion,
): number {
  const dwell = region.placeIndexes.reduce((sum, index) => {
    const label = places[index]?.label ?? '';
    return sum + heuristicDwellMinutes(label);
  }, 0);
  return Math.max(1, Math.ceil(dwell / DAY_BUDGET_MINUTES));
}

function allocateNights(
  regions: readonly PlaceRegion[],
  places: readonly PlaceRef[],
  nightCount: number,
): number[] {
  if (regions.length === 0) return [];
  const nights = regions.map(() => 1);
  let remaining = nightCount - regions.length;
  if (remaining <= 0) {
    return nights.map((_, index) => (index < nightCount ? 1 : 0));
  }

  const weights = regions.map((region) =>
    Math.max(
      estimateRegionDays(places, region),
      Math.ceil(region.placeIndexes.length / 3),
    ),
  );
  while (remaining > 0) {
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < regions.length; i += 1) {
      const score = weights[i]! / nights[i]!;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    nights[best] += 1;
    remaining -= 1;
  }
  return nights;
}

function nearestNeighborOrder(
  places: readonly PlaceRef[],
  placeIndexes: readonly number[],
  start: { latitude: number; longitude: number },
): number[] {
  const remaining = [...placeIndexes];
  const ordered: number[] = [];
  let cursor = start;
  while (remaining.length > 0) {
    let best = 0;
    let bestKm = Infinity;
    remaining.forEach((placeIndex, index) => {
      const place = places[placeIndex];
      if (!place) return;
      const km = haversineKm(cursor, place);
      if (km < bestKm) {
        bestKm = km;
        best = index;
      }
    });
    const next = remaining.splice(best, 1)[0]!;
    ordered.push(next);
    const place = places[next];
    if (place && hasCoords(place)) cursor = place;
  }
  return ordered;
}

function dayLoadForStops(
  places: readonly PlaceRef[],
  area: PlaceRef,
  stopIndexes: readonly number[],
): number {
  const points = [
    { latitude: area.latitude, longitude: area.longitude },
    ...stopIndexes.map((index) => ({
      latitude: places[index]!.latitude,
      longitude: places[index]!.longitude,
    })),
    { latitude: area.latitude, longitude: area.longitude },
  ];
  const dwells = [
    0,
    ...stopIndexes.map((index) =>
      heuristicDwellMinutes(places[index]?.label ?? ''),
    ),
    0,
  ];
  return estimateChainLoad(points, dwells, {
    speedKmh: 40,
    bufferRatio: 0.1,
  }).dayLoadMinutes;
}

function packPlacesOntoDays(
  places: readonly PlaceRef[],
  placeIndexes: readonly number[],
  dayIndexes: readonly number[],
  area: PlaceRef,
  assignments: PlaceDayAssignment[],
  options: {
    budgetMinutes: number | ((dayIndex: number) => number);
    maxStops: number | ((dayIndex: number) => number);
  },
): number[] {
  const usableDays = dayIndexes.filter((dayIndex) => {
    const budget =
      typeof options.budgetMinutes === 'function'
        ? options.budgetMinutes(dayIndex)
        : options.budgetMinutes;
    const maxStops =
      typeof options.maxStops === 'function'
        ? options.maxStops(dayIndex)
        : options.maxStops;
    return budget >= MIN_SIGHTSEEING_MINUTES && maxStops > 0;
  });
  if (usableDays.length === 0) return [...placeIndexes];
  const buckets: number[][] = usableDays.map(() => []);
  const leftover: number[] = [];
  const ordered = nearestNeighborOrder(places, placeIndexes, area);
  const budgetOf = (dayIndex: number) =>
    typeof options.budgetMinutes === 'function'
      ? options.budgetMinutes(dayIndex)
      : options.budgetMinutes;
  const maxStopsOf = (dayIndex: number) =>
    typeof options.maxStops === 'function'
      ? options.maxStops(dayIndex)
      : options.maxStops;
  const typicalMax = Math.max(...usableDays.map((dayIndex) => maxStopsOf(dayIndex)));
  const softMax = Math.min(
    typicalMax,
    Math.max(3, Math.ceil(placeIndexes.length / usableDays.length) + 1),
  );

  for (const placeIndex of ordered) {
    let bestDay = -1;
    let bestCount = Infinity;
    let bestLoad = Infinity;
    const tryCap = (capForDay: (dayIndex: number) => number) => {
      usableDays.forEach((dayIndex, slot) => {
        const current = buckets[slot]!;
        if (current.length >= capForDay(dayIndex)) return;
        const next = [...current, placeIndex];
        const load = dayLoadForStops(places, area, next);
        if (load > budgetOf(dayIndex)) return;
        if (
          current.length < bestCount ||
          (current.length === bestCount && load < bestLoad)
        ) {
          bestDay = slot;
          bestCount = current.length;
          bestLoad = load;
        }
      });
    };
    tryCap((dayIndex) => Math.min(softMax, maxStopsOf(dayIndex)));
    if (bestDay < 0) tryCap((dayIndex) => maxStopsOf(dayIndex));
    if (bestDay < 0) {
      leftover.push(placeIndex);
      continue;
    }
    buckets[bestDay]!.push(placeIndex);
    assignments[placeIndex] = usableDays[bestDay]!;
  }
  return leftover;
}

function buildStayPlans(
  regions: readonly PlaceRegion[],
  nightAlloc: readonly number[],
  lodgingNights: number,
  end: { latitude: number; longitude: number } | null,
  roundTrip: boolean,
): StayPlan[] {
  const stays: StayPlan[] = regions
    .map((region, index) => ({
      region,
      nights: nightAlloc[index] ?? 0,
    }))
    .filter((stay) => stay.nights > 0);

  if (!roundTrip || !end || stays.length === 0) return stays;

  const last = stays[stays.length - 1]!;
  if (haversineKm(last.region.centroid, end) <= NEAR_END_KM) return stays;

  let homeIndex = 0;
  let homeKm = Infinity;
  stays.forEach((stay, index) => {
    const km = haversineKm(stay.region.centroid, end);
    if (km < homeKm) {
      homeKm = km;
      homeIndex = index;
    }
  });
  if (homeKm > NEAR_END_KM + 15) return stays;

  const home = stays[homeIndex]!;
  if (home.nights >= 2) {
    const returnNights = home.nights >= 4 && lodgingNights >= 8 ? 2 : 1;
    home.nights -= returnNights;
    stays.push({ region: home.region, nights: returnNights });
    return stays.filter((stay) => stay.nights > 0);
  }

  const reserve = lodgingNights >= 8 ? 2 : 1;
  let taken = 0;
  while (taken < reserve) {
    let donor = -1;
    let donorNights = 1;
    stays.forEach((stay, index) => {
      if (index === homeIndex) return;
      if (stay.nights > donorNights) {
        donorNights = stay.nights;
        donor = index;
      }
    });
    if (donor < 0) break;
    stays[donor]!.nights -= 1;
    taken += 1;
  }
  if (taken > 0) {
    stays.push({ region: home.region, nights: taken });
  }
  return stays.filter((stay) => stay.nights > 0);
}

/**
 * Suggest overnight areas from imported places and trip length.
 * Centroids are planning stand-ins only — this never writes hotel lodgingPlace.
 */
export function suggestLodgingAreas(
  trip: Trip,
  places: readonly PlaceRef[],
): SuggestLodgingAreasResult {
  const dayCount = trip.days.length;
  const assignments: PlaceDayAssignment[] = places.map(() => 'pending');
  const dayWindows = planningDayWindows(trip, DAY_BUDGET_MINUTES);
  if (dayCount === 0 || places.length === 0) {
    return {
      stays: [],
      assignments,
      pendingPlaceIndexes: places.map((_, index) => index),
      dayWindows,
    };
  }

  const clustered = clusterPlaces(places, AREA_CLUSTER);
  for (const outlier of clustered.outliers) {
    assignments[outlier.placeIndex] = 'pending';
  }

  let regions = clustered.regions.filter((region) => region.placeIndexes.length > 0);
  regions = absorbSingletonRegions(places, regions);
  const returnDay = isReturnDepartureDay(trip, dayCount - 1);
  const lodgingNights = Math.max(1, returnDay ? dayCount - 1 : dayCount);
  while (regions.length > lodgingNights) {
    regions = mergeClosestRegions(places, regions);
  }

  const anchors = planningDayAnchors(trip);
  const start = hasCoords(anchors[0]?.start) ? anchors[0]!.start : null;
  const endAnchor = hasCoords(anchors[dayCount - 1]?.end)
    ? anchors[dayCount - 1]!.end
    : start;

  if (regions.length === 0) {
    return {
      stays: [],
      assignments,
      pendingPlaceIndexes: assignments
        .map((value, index) => (value === 'pending' ? index : -1))
        .filter((index) => index >= 0),
      dayWindows,
    };
  }

  const budgetOf = (dayIndex: number) => {
    const window = dayWindows[dayIndex];
    if (window && window.constrainedBy !== 'none') return window.budgetMinutes;
    if (returnDay && dayIndex === dayCount - 1) return RETURN_DAY_BUDGET_MINUTES;
    return DAY_BUDGET_MINUTES;
  };
  const maxStopsOf = (dayIndex: number) => {
    const hard =
      returnDay && dayIndex === dayCount - 1 ? RETURN_DAY_MAX_STOPS : HARD_MAX_STOPS;
    return maxStopsForBudget(budgetOf(dayIndex), hard);
  };

  const roundTrip =
    hasCoords(start) &&
    hasCoords(endAnchor) &&
    haversineKm(start, endAnchor) < ROUND_TRIP_KM;
  regions = orderRegionsForTrip(regions, start, endAnchor, roundTrip);
  const nightAlloc = allocateNights(regions, places, lodgingNights);
  const stayPlans = buildStayPlans(
    regions,
    nightAlloc,
    lodgingNights,
    endAnchor,
    roundTrip || returnDay,
  );

  const stays: SuggestedLodgingStay[] = [];
  let nightCursor = 0;
  const unassigned = new Set(
    regions.flatMap((region) => region.placeIndexes),
  );

  stayPlans.forEach((plan, planIndex) => {
    const nightDayIndexes: number[] = [];
    for (let i = 0; i < plan.nights && nightCursor < lodgingNights; i += 1) {
      nightDayIndexes.push(nightCursor);
      nightCursor += 1;
    }
    const visitDayIndexes = [...nightDayIndexes];
    const isLastStay = planIndex === stayPlans.length - 1;
    if (returnDay && isLastStay) {
      visitDayIndexes.push(dayCount - 1);
    }

    const areaLabel = areaLabelForRegion(places, plan.region);
    const area = centroidPlace(plan.region, areaLabel);
    const regionUnassigned = plan.region.placeIndexes.filter((placeIndex) =>
      unassigned.has(placeIndex),
    );
    const laterSameRegionNights = stayPlans
      .slice(planIndex + 1)
      .filter((later) => later.region === plan.region)
      .reduce((sum, later) => sum + later.nights, 0);
    const keepForLater =
      laterSameRegionNights > 0
        ? Math.min(
            Math.max(0, regionUnassigned.length - 1),
            laterSameRegionNights * 2 + (returnDay ? 2 : 0),
          )
        : 0;
    const candidates =
      keepForLater > 0
        ? [...regionUnassigned]
            .sort(
              (a, b) =>
                haversineKm(places[a]!, plan.region.centroid) -
                haversineKm(places[b]!, plan.region.centroid),
            )
            .slice(0, Math.max(0, regionUnassigned.length - keepForLater))
        : regionUnassigned;

    const nightBudgetDays = visitDayIndexes.filter(
      (dayIndex) => !(returnDay && dayIndex === dayCount - 1),
    );
    const leftoverAfterNights = packPlacesOntoDays(
      places,
      candidates,
      nightBudgetDays.length > 0 ? nightBudgetDays : visitDayIndexes,
      area,
      assignments,
      { budgetMinutes: budgetOf, maxStops: maxStopsOf },
    );
    for (const placeIndex of candidates) {
      if (assignments[placeIndex] !== 'pending') unassigned.delete(placeIndex);
    }

    if (returnDay && isLastStay) {
      const returnCandidates = [
        ...leftoverAfterNights,
        ...[...unassigned].filter((placeIndex) => {
          const place = places[placeIndex];
          return (
            place != null &&
            hasCoords(place) &&
            (haversineKm(place, plan.region.centroid) <= 45 ||
              (hasCoords(endAnchor) && haversineKm(place, endAnchor) <= 35))
          );
        }),
      ];
      const uniqueReturn = [...new Set(returnCandidates)].filter(
        (placeIndex) => assignments[placeIndex] === 'pending',
      );
      const returnArea = hasCoords(endAnchor)
        ? {
            placeId: 'return-end',
            label: areaLabel,
            latitude: endAnchor.latitude,
            longitude: endAnchor.longitude,
          }
        : area;
      packPlacesOntoDays(
        places,
        uniqueReturn,
        [dayCount - 1],
        returnArea,
        assignments,
        {
          budgetMinutes: budgetOf,
          maxStops: maxStopsOf,
        },
      );
      for (const placeIndex of uniqueReturn) {
        if (assignments[placeIndex] !== 'pending') unassigned.delete(placeIndex);
      }

      const lastDay = dayCount - 1;
      const lastDayCount = assignments.filter((value) => value === lastDay).length;
      if (
        lastDayCount === 0 &&
        hasCoords(endAnchor) &&
        budgetOf(lastDay) >= MIN_SIGHTSEEING_MINUTES
      ) {
        const movable = places
          .map((place, placeIndex) => ({ place, placeIndex }))
          .filter(
            ({ place, placeIndex }) =>
              typeof assignments[placeIndex] === 'number' &&
              assignments[placeIndex] !== lastDay &&
              hasCoords(place) &&
              haversineKm(place, endAnchor) <= 30,
          )
          .sort(
            (a, b) => haversineKm(a.place, endAnchor) - haversineKm(b.place, endAnchor),
          )
          .slice(0, Math.min(2, maxStopsOf(lastDay)));
        for (const item of movable) {
          assignments[item.placeIndex] = lastDay;
        }
      }
    }

    stays.push({
      areaLabel,
      centroid: plan.region.centroid,
      nightDayIndexes,
      visitDayIndexes,
      placeIndexes: [],
    });
  });

  for (const stay of stays) {
    stay.placeIndexes = assignments
      .map((assigned, placeIndex) =>
        typeof assigned === 'number' && stay.visitDayIndexes.includes(assigned)
          ? placeIndex
          : -1,
      )
      .filter((placeIndex) => placeIndex >= 0);
  }

  const pendingPlaceIndexes = assignments
    .map((value, index) => (value === 'pending' ? index : -1))
    .filter((index) => index >= 0);

  return { stays, assignments, pendingPlaceIndexes, dayWindows };
}

export function formatStayDayRange(dayIndexes: readonly number[]): string {
  if (dayIndexes.length === 0) return '';
  const first = dayIndexes[0]! + 1;
  const last = dayIndexes[dayIndexes.length - 1]! + 1;
  return first === last ? `Day ${first}` : `Day ${first}–${last}`;
}

export function suggestedStayForDay(
  stays: readonly SuggestedLodgingStay[],
  dayIndex: number,
): SuggestedLodgingStay | null {
  return (
    stays.find((stay) => stay.visitDayIndexes.includes(dayIndex)) ??
    stays.find((stay) => stay.nightDayIndexes.includes(dayIndex)) ??
    null
  );
}

export function stayAreaPlace(stay: SuggestedLodgingStay): PlaceRef {
  return {
    placeId: `area:${stay.areaLabel}`,
    label: stay.areaLabel,
    latitude: stay.centroid.latitude,
    longitude: stay.centroid.longitude,
  };
}

/**
 * Use suggested stay areas as overnight points for planning.
 * Existing hotel lodgingPlace is kept unless overwriteExisting is true.
 */
export function applySuggestedStayAreasToTrip(
  trip: Trip,
  stays: readonly SuggestedLodgingStay[],
  options?: { overwriteExisting?: boolean },
): Trip {
  const overwrite = options?.overwriteExisting === true;
  return {
    ...trip,
    days: trip.days.map((day, dayIndex) => {
      if (!overwrite && day.lodgingPlace) return day;
      const stay = stays.find((item) => item.nightDayIndexes.includes(dayIndex));
      if (!stay) return day;
      return { ...day, lodgingPlace: stayAreaPlace(stay) };
    }),
  };
}
