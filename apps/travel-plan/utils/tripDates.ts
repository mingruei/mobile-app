import type { FlightInfo, Trip, TripDay } from '../types/trip';
import {
  parseDateOnlyString,
  parseIsoDate,
  toDateOnlyString,
} from './formatTime';
import { annotateChecklistMedicineForTripDays } from './preTripChecklistStorage';
import { createTripDay } from './tripFactory';

/**
 * Calendar date (YYYY-MM-DD) from an ISO instant.
 * When `timeZone` is an IANA zone (airport local), that zone's civil date is used
 * so a Taipei phone does not shift a US evening / Japan midnight departure by a day.
 */
export function dateOnlyFromIso(
  iso: string | null | undefined,
  timeZone?: string | null,
): string | null {
  const date = parseIsoDate(iso);
  if (!date) {
    return null;
  }
  const zone = timeZone?.trim();
  if (zone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const year = parts.find((part) => part.type === 'year')?.value;
      const month = parts.find((part) => part.type === 'month')?.value;
      const day = parts.find((part) => part.type === 'day')?.value;
      if (year && month && day) {
        return `${year}-${month}-${day}`;
      }
    } catch {
      // Invalid IANA zone — fall back to the device calendar date.
    }
  }
  return toDateOnlyString(date);
}

export function normalizeTripDateRange(
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string } {
  const start = parseDateOnlyString(startDate);
  const end = parseDateOnlyString(endDate);
  if (!start && !end) {
    const today = toDateOnlyString(new Date());
    return { startDate: today, endDate: today };
  }
  if (start && !end) {
    return { startDate: toDateOnlyString(start), endDate: toDateOnlyString(start) };
  }
  if (!start && end) {
    return { startDate: toDateOnlyString(end!), endDate: toDateOnlyString(end!) };
  }
  if (start!.getTime() <= end!.getTime()) {
    return { startDate: toDateOnlyString(start!), endDate: toDateOnlyString(end!) };
  }
  return { startDate: toDateOnlyString(end!), endDate: toDateOnlyString(start!) };
}

/** Inclusive local dates from start through end. */
export function enumerateInclusiveDates(startDate: string, endDate: string): string[] {
  const { startDate: from, endDate: to } = normalizeTripDateRange(startDate, endDate);
  const start = parseDateOnlyString(from);
  const end = parseDateOnlyString(to);
  if (!start || !end) {
    return [from];
  }
  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(toDateOnlyString(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

/** Keep day content keyed by date; create empty days for gaps in the range. */
export function syncDaysToDateRange(
  existing: readonly TripDay[],
  startDate: string,
  endDate: string,
): TripDay[] {
  const byDate = new Map<string, TripDay>();
  for (const day of existing) {
    if (!byDate.has(day.date)) {
      byDate.set(day.date, day);
    }
  }
  return enumerateInclusiveDates(startDate, endDate).map(
    (date) => byDate.get(date) ?? createTripDay(date),
  );
}

export function applyTripDateRange(trip: Trip, startDate: string, endDate: string): Trip {
  const range = normalizeTripDateRange(startDate, endDate);
  const days = syncDaysToDateRange(trip.days, range.startDate, range.endDate);
  return {
    ...trip,
    startDate: range.startDate,
    endDate: range.endDate,
    days,
    preTripChecklist: annotateChecklistMedicineForTripDays(trip.preTripChecklist, days.length),
  };
}

/**
 * Outbound flight departure day becomes trip start (default).
 * Extends endDate when needed so the range stays valid.
 */
export function applyOutboundFlightDates(trip: Trip, flight: FlightInfo): Trip {
  const start = dateOnlyFromIso(flight.departureAt, flight.departureTimeZone);
  if (!start) {
    return { ...trip, flight };
  }
  const end = trip.endDate && trip.endDate >= start ? trip.endDate : start;
  return applyTripDateRange({ ...trip, flight }, start, end);
}

/**
 * Return flight departure day becomes trip end (default).
 * Pulls startDate earlier when needed.
 */
export function applyReturnFlightDates(trip: Trip, returnFlight: FlightInfo): Trip {
  const end = dateOnlyFromIso(returnFlight.departureAt, returnFlight.departureTimeZone);
  if (!end) {
    return { ...trip, returnFlight };
  }
  const start = trip.startDate && trip.startDate <= end ? trip.startDate : end;
  return applyTripDateRange({ ...trip, returnFlight }, start, end);
}

/** Infer start/end from days when migrating older backups. */
export function inferTripDateRangeFromDays(
  days: readonly TripDay[],
  fallback = toDateOnlyString(new Date()),
): { startDate: string; endDate: string } {
  const dates = days.map((day) => day.date).filter((date) => parseDateOnlyString(date) != null);
  if (dates.length === 0) {
    return { startDate: fallback, endDate: fallback };
  }
  dates.sort();
  return { startDate: dates[0]!, endDate: dates[dates.length - 1]! };
}
