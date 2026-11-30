import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { toDateOnlyString } from './formatTime';
import { haversineKm } from './itineraryGeoAssign';

export type TripJourneyPhase = 'prep' | 'on_trip' | 'after';

export type JourneyPlaceTarget = {
  key: string;
  dayIndex: number;
  dayId: string;
  kind: 'stop' | 'lodging';
  stopId: string | null;
  place: PlaceRef;
  label: string;
};

export type JourneyPlaceMatch = {
  target: JourneyPlaceTarget;
  distanceKm: number;
};

/** Max distance to treat GPS as "at" an itinerary place (~250 m). */
export const JOURNEY_PLACE_MATCH_KM = 0.25;

function hasUsableCoords(place: {
  latitude: number;
  longitude: number;
}): boolean {
  return (
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

/**
 * prep: today on/before start (checklist focus)
 * on_trip: start..end inclusive (GPS guidance)
 * after: past end date
 */
export function resolveTripJourneyPhase(
  trip: Pick<Trip, 'startDate' | 'endDate'>,
  today: string = toDateOnlyString(new Date()),
): TripJourneyPhase {
  const start = trip.startDate?.trim() || '';
  const end = trip.endDate?.trim() || start;
  if (!start) return 'prep';
  if (today < start) return 'prep';
  if (today > end) return 'after';
  // start..end inclusive — still prep-eligible on start day for checklist,
  // and on_trip for GPS (callers use both helpers below).
  return 'on_trip';
}

/** Auto-scroll to pre-trip checklist while journey is active. */
export function shouldFocusPreTripChecklist(
  trip: Pick<Trip, 'startDate' | 'endDate' | 'journeyActive'>,
  today: string = toDateOnlyString(new Date()),
): boolean {
  if (!trip.journeyActive) return false;
  const start = trip.startDate?.trim() || '';
  if (!start) return true;
  return today <= start;
}

/** Watch GPS and jump to nearest itinerary place. */
export function shouldTrackJourneyGps(
  trip: Pick<Trip, 'startDate' | 'endDate' | 'journeyActive'>,
  today: string = toDateOnlyString(new Date()),
): boolean {
  if (!trip.journeyActive) return false;
  const start = trip.startDate?.trim() || '';
  const end = trip.endDate?.trim() || start;
  if (!start) return false;
  return today >= start && today <= end;
}

export function collectJourneyPlaces(trip: Trip): JourneyPlaceTarget[] {
  const out: JourneyPlaceTarget[] = [];
  trip.days.forEach((day, dayIndex) => {
    for (const stop of day.stops) {
      if (!stop.place || !hasUsableCoords(stop.place)) continue;
      out.push({
        key: `stop:${day.id}:${stop.id}`,
        dayIndex,
        dayId: day.id,
        kind: 'stop',
        stopId: stop.id,
        place: stop.place,
        label: stop.place.label,
      });
    }
    if (day.lodgingPlace && hasUsableCoords(day.lodgingPlace)) {
      out.push({
        key: `lodging:${day.id}`,
        dayIndex,
        dayId: day.id,
        kind: 'lodging',
        stopId: null,
        place: day.lodgingPlace,
        label: day.lodgingPlace.label,
      });
    }
  });
  return out;
}

export function dayIndexForDate(
  trip: Pick<Trip, 'days'>,
  today: string = toDateOnlyString(new Date()),
): number | null {
  const index = trip.days.findIndex((day) => day.date === today);
  return index >= 0 ? index : null;
}

/**
 * Nearest itinerary place within maxKm.
 * Prefer places on preferDayIndex when within 1.5× of the global nearest.
 */
export function matchNearestJourneyPlace(
  places: readonly JourneyPlaceTarget[],
  coords: { latitude: number; longitude: number },
  options?: { maxKm?: number; preferDayIndex?: number | null },
): JourneyPlaceMatch | null {
  if (!hasUsableCoords(coords) || places.length === 0) return null;
  const maxKm = options?.maxKm ?? JOURNEY_PLACE_MATCH_KM;
  const preferDayIndex = options?.preferDayIndex;

  let best: JourneyPlaceMatch | null = null;
  let bestPreferred: JourneyPlaceMatch | null = null;

  for (const target of places) {
    const distanceKm = haversineKm(coords, target.place);
    if (distanceKm > maxKm) continue;
    if (!best || distanceKm < best.distanceKm) {
      best = { target, distanceKm };
    }
    if (
      preferDayIndex != null &&
      target.dayIndex === preferDayIndex &&
      (!bestPreferred || distanceKm < bestPreferred.distanceKm)
    ) {
      bestPreferred = { target, distanceKm };
    }
  }

  if (bestPreferred && best) {
    if (bestPreferred.distanceKm <= best.distanceKm * 1.5) {
      return bestPreferred;
    }
  }
  return bestPreferred ?? best;
}

export function formatJourneyDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.max(1, Math.round(distanceKm * 1000))} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function journeyPhaseHint(
  trip: Pick<Trip, 'startDate' | 'endDate' | 'journeyActive'>,
  today: string = toDateOnlyString(new Date()),
): string {
  if (!trip.journeyActive) {
    return '開啟後，出發當天及之前會帶到行前檢查表；旅途中依定位對應目前景點。';
  }
  if (shouldFocusPreTripChecklist(trip, today) && !shouldTrackJourneyGps(trip, today)) {
    return '目前為行前準備：已帶到行前待辦檢查表。';
  }
  if (shouldTrackJourneyGps(trip, today)) {
    if (shouldFocusPreTripChecklist(trip, today)) {
      return '出發當天：可先完成行前檢查；定位開啟後會對應今日行程景點。';
    }
    return '旅途中：正在依定位對應行程景點。';
  }
  return '旅程日期已過，可關閉「開始行程」。';
}
