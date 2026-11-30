import type { PlaceRef } from '../types/place';
import type { Trip, TripDay } from '../types/trip';
import { isPlaceStop } from './dayStop';
import {
  isReturnDepartureDay,
  resolveReturnAirportPlace,
} from './returnAirport';

export type DayItineraryOptions = {
  /** Previous night's lodging — day 2+ departure origin. */
  startPlace?: PlaceRef | null;
  /**
   * Day end place. When omitted, uses day.lodgingPlace.
   * Pass airport place on return-flight last day (instead of lodging).
   */
  endPlace?: PlaceRef | null;
};

/**
 * Ordered places for routing:
 * [previous lodging?] → sightseeing stops → [tonight lodging | return airport?]
 */
export function dayItineraryPlaces(
  day: TripDay,
  options?: DayItineraryOptions,
): PlaceRef[] {
  const places: PlaceRef[] = [];
  const startPlace = options?.startPlace ?? null;
  if (startPlace) {
    places.push(startPlace);
  }
  for (const stop of day.stops) {
    // time_block has no pin — skip for Routes legs.
    if (!isPlaceStop(stop) || !stop.place) continue;
    places.push(stop.place);
  }
  const endPlace =
    options != null && 'endPlace' in options ? options.endPlace ?? null : day.lodgingPlace;
  if (endPlace) {
    places.push(endPlace);
  }
  return places;
}

export function expectedDayLegCount(day: TripDay, options?: DayItineraryOptions): number {
  return Math.max(0, dayItineraryPlaces(day, options).length - 1);
}

/**
 * Day departure origin:
 * - Day 1: car-rental pickup (departure time only, no dwell)
 * - Day 2+: previous night's lodging
 */
export function dayStartPlace(trip: Trip, dayIndex: number): PlaceRef | null {
  if (dayIndex <= 0) {
    // Transit trips do not use a rental pickup as Day 1 origin.
    if (trip.carRental.itineraryTravelMode === 'transit') return null;
    return trip.carRental.pickupPlace ?? null;
  }
  return trip.days[dayIndex - 1]?.lodgingPlace ?? null;
}

/** Last place of the day: return airport on last day with return flight, else lodging. */
export function dayEndPlace(trip: Trip, dayIndex: number): PlaceRef | null {
  if (isReturnDepartureDay(trip, dayIndex)) {
    return resolveReturnAirportPlace(trip);
  }
  return trip.days[dayIndex]?.lodgingPlace ?? null;
}

export function itineraryOptionsForDay(trip: Trip, dayIndex: number): DayItineraryOptions {
  return {
    startPlace: dayStartPlace(trip, dayIndex),
    endPlace: dayEndPlace(trip, dayIndex),
  };
}
