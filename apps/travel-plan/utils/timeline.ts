import type { PlaceRef } from '../types/place';
import type { LegTravelMode, RouteLegCache, Trip, TripDay } from '../types/trip';
import {
  dayItineraryPlaces,
  dayStartPlace,
  itineraryOptionsForDay,
} from './dayItinerary';
import { isTimeBlockStop, stopDisplayLabel } from './dayStop';
import { combineDateAndTime, formatDuration, formatDwell, formatHm, parseIsoDate } from './formatTime';
import { defaultLegTravelMode } from './legTravelMode';
import { isSameRoutePlace } from './refreshDayLegs';
import {
  ARRIVAL_AIRPORT_EXIT_MINUTES,
  hasRoundTripFlights,
} from './planningDayWindows';
import {
  isReturnDepartureDay,
  resolveReturnAirportPlace,
  resolveReturnCheckInAt,
} from './returnAirport';

export type TimelineStopRow = {
  kind: 'stop';
  stopId: string;
  label: string;
  place: PlaceRef | null;
  arrival: Date | null;
  departure: Date | null;
  dwellLabel: string;
  isLodging: boolean;
  /** Previous night's hotel used as today's departure origin. */
  isDayStart: boolean;
  /** Return-flight departure airport (last day). */
  isAirport: boolean;
  /** Soft time block (meal / shopping) without a fixed pin. */
  isTimeBlock: boolean;
  /** Suggested check-in time (hint only; arrival is still computed from the route). */
  suggestedCheckInAt: Date | null;
};

export type TimelineLegRow = {
  kind: 'leg';
  fromStopId: string;
  toStopId: string;
  /** Index into day.legs / day.legTravelModes; -1 when not a routed leg. */
  legIndex: number;
  durationLabel: string | null;
  durationSeconds: number | null;
  origin: PlaceRef | null;
  destination: PlaceRef | null;
  travelMode: LegTravelMode;
  /** 住宿→住宿且當日無景點：不顯示／不開 Routes。 */
  isLodgingBridge: boolean;
  /** Adjacent to a time_block — no map route. */
  isTimeBlockGap: boolean;
};

export type TimelineRow = TimelineStopRow | TimelineLegRow;

const LODGING_DWELL_MINUTES = 0;

function resolveDayStart(trip: Trip, day: TripDay, dayIndex: number): Date | null {
  const explicit = combineDateAndTime(day.date, day.startTime);
  if (explicit) return explicit;

  const pickupAt =
    dayIndex === 0 && trip.carRental.itineraryTravelMode === 'drive'
      ? parseIsoDate(trip.carRental.pickupAt)
      : null;

  if (dayIndex === 0 && hasRoundTripFlights(trip) && trip.flight.arrivalAt) {
    const arrival = parseIsoDate(trip.flight.arrivalAt);
    if (arrival) {
      const ready = new Date(
        arrival.getTime() + ARRIVAL_AIRPORT_EXIT_MINUTES * 60_000,
      );
      if (pickupAt && pickupAt.getTime() > ready.getTime()) return pickupAt;
      return ready;
    }
  }

  if (pickupAt) return pickupAt;

  return combineDateAndTime(day.date, '09:00');
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

type TimelineEntry = {
  id: string;
  place: PlaceRef | null;
  label: string;
  dwellMinutes: number;
  isLodging: boolean;
  isDayStart: boolean;
  isAirport: boolean;
  isTimeBlock: boolean;
  arrivalOverride: string | null;
  departureOverride: string | null;
  suggestedCheckInAt: string | null;
};

function buildTimelineEntries(trip: Trip, day: TripDay, dayIndex: number): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const startPlace = dayStartPlace(trip, dayIndex);

  if (startPlace) {
    entries.push({
      id: `start-${day.id}`,
      place: startPlace,
      label: startPlace.label,
      dwellMinutes: 0,
      isLodging: false,
      isDayStart: true,
      isAirport: false,
      isTimeBlock: false,
      arrivalOverride: null,
      departureOverride: null,
      suggestedCheckInAt: null,
    });
  }

  for (const stop of day.stops) {
    const timeBlock = isTimeBlockStop(stop);
    entries.push({
      id: stop.id,
      place: stop.place,
      label: stopDisplayLabel(stop),
      dwellMinutes: stop.dwellMinutes,
      isLodging: false,
      isDayStart: false,
      isAirport: false,
      isTimeBlock: timeBlock,
      arrivalOverride: stop.arrivalOverride,
      departureOverride: stop.departureOverride,
      suggestedCheckInAt: null,
    });
  }

  if (isReturnDepartureDay(trip, dayIndex)) {
    const airport = resolveReturnAirportPlace(trip);
    if (airport) {
      entries.push({
        id: `airport-${day.id}`,
        place: airport,
        label: airport.label,
        dwellMinutes: 0,
        isLodging: false,
        isDayStart: false,
        isAirport: true,
        isTimeBlock: false,
        arrivalOverride: null,
        departureOverride: null,
        suggestedCheckInAt: resolveReturnCheckInAt(trip.returnFlight),
      });
    }
    return entries;
  }

  if (day.lodgingPlace) {
    entries.push({
      id: `lodging-${day.id}`,
      place: day.lodgingPlace,
      label: day.lodgingPlace.label,
      dwellMinutes: LODGING_DWELL_MINUTES,
      isLodging: true,
      isDayStart: false,
      isAirport: false,
      isTimeBlock: false,
      arrivalOverride: null,
      departureOverride: null,
      suggestedCheckInAt: null,
    });
  }

  return entries;
}

export function buildDayTimeline(trip: Trip, dayId: string): TimelineRow[] {
  const dayIndex = trip.days.findIndex((day) => day.id === dayId);
  if (dayIndex < 0) return [];
  const day = trip.days[dayIndex]!;
  const options = itineraryOptionsForDay(trip, dayIndex);
  const places = dayItineraryPlaces(day, options);
  const entries = buildTimelineEntries(trip, day, dayIndex);
  // Allow timeline when only time blocks exist (no routed places yet).
  if (places.length === 0 && entries.length === 0) return [];

  const rows: TimelineRow[] = [];
  let cursor = resolveDayStart(trip, day, dayIndex);
  const fallbackMode = defaultLegTravelMode(trip);
  let routeLegIndex = 0;

  entries.forEach((entry, index) => {
    const arrivalOverride = parseIsoDate(entry.arrivalOverride);
    const arrival = arrivalOverride ?? cursor;

    let departure: Date | null = parseIsoDate(entry.departureOverride);
    if (!departure && arrival && !entry.isAirport && !entry.isLodging) {
      departure = addMinutes(arrival, entry.dwellMinutes);
    }
    if (!departure && arrival && entry.isDayStart) {
      departure = addMinutes(arrival, entry.dwellMinutes);
    }

    rows.push({
      kind: 'stop',
      stopId: entry.id,
      label: entry.label,
      place: entry.place,
      arrival,
      departure: entry.isLodging || entry.isAirport ? null : departure,
      dwellLabel: entry.isDayStart
        ? '出發'
        : entry.isAirport
          ? '航站'
          : entry.isLodging
            ? '住宿'
            : entry.isTimeBlock
              ? `時段 ${formatDwell(entry.dwellMinutes)}`
              : formatDwell(entry.dwellMinutes),
      isLodging: entry.isLodging,
      isDayStart: entry.isDayStart,
      isAirport: entry.isAirport,
      isTimeBlock: entry.isTimeBlock,
      suggestedCheckInAt: parseIsoDate(entry.suggestedCheckInAt),
    });

    if (index >= entries.length - 1) {
      return;
    }

    const next = entries[index + 1]!;
    const touchesTimeBlock = entry.isTimeBlock || next.isTimeBlock;

    if (touchesTimeBlock) {
      rows.push({
        kind: 'leg',
        fromStopId: entry.id,
        toStopId: next.id,
        legIndex: -1,
        durationLabel: '時段銜接',
        durationSeconds: 0,
        origin: entry.place,
        destination: next.place,
        travelMode: fallbackMode,
        isLodgingBridge: false,
        isTimeBlockGap: true,
      });
      cursor = departure;
      return;
    }

    // Only same-hotel continue (start place === lodging) is a no-travel bridge.
    const isLodgingBridge =
      entry.isDayStart &&
      next.isLodging &&
      entry.place != null &&
      next.place != null &&
      isSameRoutePlace(entry.place, next.place);
    const leg: RouteLegCache | null = isLodgingBridge
      ? null
      : (day.legs[routeLegIndex] ?? null);
    const travelMode =
      day.legTravelModes?.[routeLegIndex] ?? leg?.travelMode ?? fallbackMode;
    rows.push({
      kind: 'leg',
      fromStopId: entry.id,
      toStopId: next.id,
      legIndex: routeLegIndex,
      durationLabel: isLodgingBridge
        ? '無需移動'
        : leg
          ? leg.durationSeconds <= 0
            ? '無需移動'
            : formatDuration(leg.durationSeconds)
          : null,
      durationSeconds: isLodgingBridge ? 0 : (leg?.durationSeconds ?? null),
      origin: entry.place,
      destination: next.place,
      travelMode,
      isLodgingBridge,
      isTimeBlockGap: false,
    });

    if (!isLodgingBridge) {
      routeLegIndex += 1;
    }

    if (isLodgingBridge) {
      cursor = departure;
    } else if (departure && leg) {
      cursor = addSeconds(departure, leg.durationSeconds);
    } else if (departure) {
      cursor = departure;
    } else {
      cursor = null;
    }
  });

  return rows;
}

export function formatStopTimeLabel(row: TimelineStopRow): string {
  if (row.arrival) {
    return formatHm(row.arrival);
  }
  return '--:--';
}

export function formatStopDepartureLabel(row: TimelineStopRow): string | null {
  if (!row.departure) return null;
  return formatHm(row.departure);
}
