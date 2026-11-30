import type { PlaceRef } from '../types/place';
import type { LegTravelMode, RouteLegCache, TripDay } from '../types/trip';
import { dayItineraryPlaces } from './dayItinerary';
import { fetchRouteLegFromPlaces, GoogleRoutesError } from './googleRoutes';
import { ensureDayLegs } from './tripFactory';

export type RefreshDayLegsResult = {
  day: TripDay;
  errors: string[];
};

function departureTimeForDay(day: TripDay): string {
  const time = day.startTime && /^\d{2}:\d{2}$/.test(day.startTime) ? day.startTime : '09:00';
  const local = new Date(`${day.date}T${time}:00`);
  if (Number.isNaN(local.getTime())) {
    return new Date().toISOString();
  }
  return local.toISOString();
}

function cachedMatches(
  cached: NonNullable<TripDay['legs'][number]>,
  travelMode: LegTravelMode,
  avoidTolls: boolean,
): boolean {
  const cachedMode = cached.travelMode ?? 'drive';
  if (cachedMode !== travelMode) return false;
  if (travelMode === 'drive') {
    return (cached.avoidTolls === true) === avoidTolls;
  }
  return true;
}

/** Same placeId, or essentially the same coordinates — no route to fetch. */
export function isSameRoutePlace(origin: PlaceRef, destination: PlaceRef): boolean {
  const originId = origin.placeId?.trim();
  const destinationId = destination.placeId?.trim();
  if (originId && destinationId && originId === destinationId) {
    return true;
  }
  if (
    !Number.isFinite(origin.latitude) ||
    !Number.isFinite(origin.longitude) ||
    !Number.isFinite(destination.latitude) ||
    !Number.isFinite(destination.longitude)
  ) {
    return false;
  }
  const latDiff = Math.abs(origin.latitude - destination.latitude);
  const lngDiff = Math.abs(origin.longitude - destination.longitude);
  return latDiff < 1e-5 && lngDiff < 1e-5;
}

function zeroDurationLeg(travelMode: LegTravelMode, avoidTolls: boolean): RouteLegCache {
  return {
    durationSeconds: 0,
    distanceMeters: 0,
    fetchedAt: new Date().toISOString(),
    travelMode,
    ...(travelMode === 'drive' && avoidTolls ? { avoidTolls: true } : {}),
  };
}

export async function refreshDayLegs(
  day: TripDay,
  options?: {
    force?: boolean;
    startPlace?: PlaceRef | null;
    endPlace?: PlaceRef | null;
    defaultTravelMode?: LegTravelMode;
  },
): Promise<RefreshDayLegsResult> {
  const startPlace = options?.startPlace ?? null;
  const endPlace =
    options != null && 'endPlace' in options ? options.endPlace ?? null : day.lodgingPlace;
  const itinerary = { startPlace, endPlace };
  const next = ensureDayLegs(
    {
      ...day,
      stops: [...day.stops],
      lodgingPlace: day.lodgingPlace,
      legs: [...day.legs],
      legTravelModes: [...(day.legTravelModes ?? [])],
    },
    itinerary,
    { travelMode: options?.defaultTravelMode ?? 'drive' },
  );
  const places = dayItineraryPlaces(next, itinerary);
  const errors: string[] = [];
  const avoidTolls = next.avoidTolls === true;
  const departureTime = departureTimeForDay(next);

  // 同飯店續住（當日沒有景點、起點＝終點住宿）才跳過 Routes。
  // Day1 取車點／前一晚不同飯店 → 本日住宿仍要算路程。
  const endsAtLodging =
    endPlace != null &&
    day.lodgingPlace != null &&
    endPlace.placeId === day.lodgingPlace.placeId;
  if (
    next.stops.length === 0 &&
    endsAtLodging &&
    startPlace != null &&
    isSameRoutePlace(startPlace, endPlace)
  ) {
    for (let index = 0; index < next.legs.length; index += 1) {
      next.legs[index] = null;
    }
    return { day: next, errors };
  }

  for (let index = 0; index < places.length - 1; index += 1) {
    const travelMode = next.legTravelModes[index] ?? options?.defaultTravelMode ?? 'drive';
    const cached = next.legs[index];
    if (!options?.force && cached && cachedMatches(cached, travelMode, avoidTolls)) {
      continue;
    }
    const origin = places[index]!;
    const destination = places[index + 1]!;
    if (isSameRoutePlace(origin, destination)) {
      next.legs[index] = zeroDurationLeg(travelMode, avoidTolls);
      continue;
    }
    if (
      !Number.isFinite(origin.latitude) ||
      !Number.isFinite(origin.longitude) ||
      !Number.isFinite(destination.latitude) ||
      !Number.isFinite(destination.longitude) ||
      (origin.latitude === 0 && origin.longitude === 0) ||
      (destination.latitude === 0 && destination.longitude === 0)
    ) {
      next.legs[index] = null;
      errors.push(`${origin.label} → ${destination.label}: 航站座標不足，請改用地圖確認`);
      continue;
    }
    try {
      next.legs[index] = await fetchRouteLegFromPlaces(origin, destination, {
        travelMode,
        avoidTolls,
        departureTime: travelMode === 'transit' ? departureTime : null,
      });
    } catch (error) {
      next.legs[index] = null;
      const message =
        error instanceof GoogleRoutesError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Routes failed';
      errors.push(`${origin.label} → ${destination.label}: ${message}`);
    }
  }

  return { day: next, errors };
}
