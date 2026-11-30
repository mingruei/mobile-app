import type { PlaceRef } from '../types/place';
import type { LegTravelMode, RouteLegCache, TripDay } from '../types/trip';
import {
  dayItineraryPlaces,
  type DayItineraryOptions,
} from './dayItinerary';
import { ensureDayLegs } from './tripFactory';

/** Stable key for matching the same route endpoint across stop edits. */
export function placeRouteKey(place: PlaceRef): string {
  const id = place.placeId?.trim();
  if (id) return `id:${id}`;
  return `ll:${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
}

function legPairKey(origin: PlaceRef, destination: PlaceRef): string {
  return `${placeRouteKey(origin)}→${placeRouteKey(destination)}`;
}

/**
 * Rebuild legs after stop/lodging changes: keep travel mode (and cached
 * duration) for unchanged place→place pairs; new connections use defaultMode.
 */
export function rebuildDayLegsPreservingModes(
  previous: TripDay,
  previousOptions: DayItineraryOptions | undefined,
  nextDraft: TripDay,
  nextOptions: DayItineraryOptions | undefined,
  defaultMode: LegTravelMode,
): TripDay {
  const prevPlaces = dayItineraryPlaces(previous, previousOptions);
  const modeByPair = new Map<string, LegTravelMode>();
  const cacheByPair = new Map<string, RouteLegCache | null>();

  for (let index = 0; index < prevPlaces.length - 1; index += 1) {
    const origin = prevPlaces[index]!;
    const destination = prevPlaces[index + 1]!;
    const key = legPairKey(origin, destination);
    const mode = previous.legTravelModes?.[index] ?? defaultMode;
    modeByPair.set(key, mode);
    cacheByPair.set(key, previous.legs[index] ?? null);
  }

  const nextPlaces = dayItineraryPlaces(nextDraft, nextOptions);
  const expected = Math.max(0, nextPlaces.length - 1);
  const legTravelModes: LegTravelMode[] = [];
  const legs: Array<RouteLegCache | null> = [];

  for (let index = 0; index < expected; index += 1) {
    const origin = nextPlaces[index]!;
    const destination = nextPlaces[index + 1]!;
    const key = legPairKey(origin, destination);
    const preservedMode = modeByPair.get(key);
    const mode = preservedMode ?? defaultMode;
    legTravelModes.push(mode);

    if (preservedMode == null) {
      legs.push(null);
      continue;
    }
    const cached = cacheByPair.get(key);
    if (cached == null) {
      legs.push(null);
      continue;
    }
    const cachedMode = cached.travelMode ?? 'drive';
    legs.push(cachedMode === mode ? cached : null);
  }

  return ensureDayLegs(
    {
      ...nextDraft,
      legs,
      legTravelModes,
    },
    nextOptions,
    { travelMode: defaultMode },
  );
}
