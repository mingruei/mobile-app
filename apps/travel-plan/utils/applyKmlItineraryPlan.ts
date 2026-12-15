import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { itineraryOptionsForDay } from './dayItinerary';
import type {
  MultiDayItineraryPlan,
  PlaceDayAssignment,
} from './kmlItineraryPlan';
import { placesLikelySame } from './kmlScheduledMatch';
import { defaultLegTravelMode } from './legTravelMode';
import { rebuildDayLegsPreservingModes } from './preserveDayLegModes';
import {
  createDayStop,
  createPendingPlaceItem,
} from './tripFactory';

/**
 * Overwrite sightseeing stops from a multi-day plan.
 * Keeps lodging / day meta; clears legs for refresh.
 * Does not touch pendingPlaces unless `pendingPlaces` is passed.
 */
export function applyKmlItineraryPlan(
  trip: Trip,
  places: readonly PlaceRef[],
  plan: MultiDayItineraryPlan,
  options?: { pendingPlaces?: Trip['pendingPlaces'] },
): Trip {
  const travelMode = defaultLegTravelMode(trip);
  const days = trip.days.map((day, dayIndex) => {
    const planDay = plan.days.find((entry) => entry.dayIndex === dayIndex);
    const stops = (planDay?.stops ?? [])
      .map((stop) => {
        const place = places[stop.placeIndex];
        if (!place) return null;
        return createDayStop(place, {
          dwellMinutes: stop.dwellMinutes,
          notes: stop.notes,
        });
      })
      .filter((stop): stop is NonNullable<typeof stop> => stop != null);

    const options = itineraryOptionsForDay(trip, dayIndex);
    return rebuildDayLegsPreservingModes(
      day,
      options,
      { ...day, stops },
      options,
      travelMode,
    );
  });

  return {
    ...trip,
    days,
    ...(options?.pendingPlaces != null
      ? { pendingPlaces: options.pendingPlaces }
      : {}),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Apply KML day / pending / discard assignments by appending.
 * Keeps existing day stops and pendingPlaces; skips duplicates already on that day / pending.
 */
export function applyKmlPlaceAssignments(
  trip: Trip,
  places: readonly PlaceRef[],
  assignments: readonly PlaceDayAssignment[],
  options?: {
    dwellMinutes?: number;
    /** Per-place dwell override (e.g. from time-budget auto assign). */
    dwellMinutesByIndex?: ReadonlyMap<number, number>;
  },
): Trip {
  const defaultDwell = options?.dwellMinutes ?? 60;
  const dwellOf = (placeIndex: number, label: string) =>
    options?.dwellMinutesByIndex?.get(placeIndex) ?? defaultDwell;
  const travelMode = defaultLegTravelMode(trip);

  const days = trip.days.map((day, dayIndex) => {
    const newStops = assignments
      .map((assignment, placeIndex) => {
        if (assignment !== dayIndex) return null;
        const place = places[placeIndex];
        if (!place) return null;
        if (
          day.stops.some(
            (stop) => stop.place != null && placesLikelySame(place, stop.place),
          )
        ) {
          return null;
        }
        return createDayStop(place, {
          dwellMinutes: dwellOf(placeIndex, place.label),
        });
      })
      .filter((stop): stop is NonNullable<typeof stop> => stop != null);

    if (newStops.length === 0) {
      return day;
    }

    const options = itineraryOptionsForDay(trip, dayIndex);
    return rebuildDayLegsPreservingModes(
      day,
      options,
      { ...day, stops: [...day.stops, ...newStops] },
      options,
      travelMode,
    );
  });

  const existingPending = trip.pendingPlaces ?? [];
  const addedPending = assignments
    .map((assignment, placeIndex) => {
      if (assignment !== 'pending') return null;
      const place = places[placeIndex];
      if (!place) return null;
      if (existingPending.some((item) => placesLikelySame(place, item.place))) {
        return null;
      }
      return createPendingPlaceItem(place, {
        dwellMinutes: dwellOf(placeIndex, place.label),
      });
    })
    .filter((item): item is NonNullable<typeof item> => item != null);

  return {
    ...trip,
    days,
    pendingPlaces: [...existingPending, ...addedPending],
    updatedAt: new Date().toISOString(),
  };
}
