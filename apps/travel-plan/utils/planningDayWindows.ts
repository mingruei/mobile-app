import type { Trip } from '../types/trip';
import { DEFAULT_DAY_BUDGET_MINUTES } from './dayLoadSummary';
import { parseIsoDate } from './formatTime';
import {
  hasConfiguredOutboundFlight,
  hasConfiguredReturnFlight,
  isReturnDepartureDay,
  resolveReturnCheckInAt,
} from './returnAirport';

/** Default sightseeing clock when no flight constraint applies. */
export const DEFAULT_DAY_START_MINUTES = 9 * 60;
export const DEFAULT_DAY_END_MINUTES = 19 * 60;
/** Immigration, bags, and leaving the arrival terminal. */
export const ARRIVAL_AIRPORT_EXIT_MINUTES = 90;
/** Below this, the day is treated as transfer-only. */
export const MIN_SIGHTSEEING_MINUTES = 60;

export type PlanningDayWindow = {
  dayIndex: number;
  startMinutes: number;
  endMinutes: number;
  budgetMinutes: number;
  constrainedBy: 'none' | 'arrival' | 'return' | 'arrival-and-return';
};

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

export function formatMinutesHm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60) % 24;
  const minutes = safe % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/** Clock minutes from local midnight in the given IANA zone, else device local. */
export function minutesOfDay(
  iso: string | null | undefined,
  timeZone?: string | null,
): number | null {
  const date = parseIsoDate(iso);
  if (!date) return null;
  const zone = timeZone?.trim();
  if (zone) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(date);
      let hour = Number(parts.find((part) => part.type === 'hour')?.value);
      const minute = Number(parts.find((part) => part.type === 'minute')?.value);
      if (hour === 24) hour = 0;
      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        return hour * 60 + minute;
      }
    } catch {
      // Fall through to device local clock.
    }
  }
  return date.getHours() * 60 + date.getMinutes();
}

export function hasRoundTripFlights(trip: Trip): boolean {
  return hasConfiguredOutboundFlight(trip) && hasConfiguredReturnFlight(trip);
}

function pickupMinutes(trip: Trip): number | null {
  return minutesOfDay(trip.carRental.pickupAt, trip.flight.arrivalTimeZone);
}

/**
 * Earliest Day-1 clock when sightseeing can start:
 * arrival + airport exit, and rental pickup when that is later.
 */
export function resolveDay1ReadyMinutes(trip: Trip): number | null {
  if (!hasConfiguredOutboundFlight(trip) || !trip.flight.arrivalAt) {
    return pickupMinutes(trip);
  }
  const arrival = minutesOfDay(trip.flight.arrivalAt, trip.flight.arrivalTimeZone);
  if (arrival == null) return pickupMinutes(trip);
  let ready = arrival + ARRIVAL_AIRPORT_EXIT_MINUTES;
  const pickup = pickupMinutes(trip);
  if (pickup != null) ready = Math.max(ready, pickup);
  return ready;
}

export function resolveReturnAirportDeadlineMinutes(trip: Trip): number | null {
  if (!hasConfiguredReturnFlight(trip)) return null;
  const checkIn = resolveReturnCheckInAt(trip.returnFlight);
  return minutesOfDay(
    checkIn,
    trip.returnFlight.departureTimeZone || trip.flight.arrivalTimeZone,
  );
}

export function planningDayWindow(
  trip: Trip,
  dayIndex: number,
  defaultBudgetMinutes = DEFAULT_DAY_BUDGET_MINUTES,
): PlanningDayWindow {
  const defaultStart = DEFAULT_DAY_START_MINUTES;
  const defaultEnd = defaultStart + defaultBudgetMinutes;
  let startMinutes = defaultStart;
  let endMinutes = defaultEnd;
  let constrainedBy: PlanningDayWindow['constrainedBy'] = 'none';

  const applyArrival = dayIndex === 0 && hasRoundTripFlights(trip);
  const applyReturn =
    isReturnDepartureDay(trip, dayIndex) && hasRoundTripFlights(trip);

  if (applyArrival) {
    const ready = resolveDay1ReadyMinutes(trip);
    if (ready != null) {
      startMinutes = Math.max(startMinutes, ready);
      constrainedBy = 'arrival';
    }
  }

  if (applyReturn) {
    const deadline = resolveReturnAirportDeadlineMinutes(trip);
    if (deadline != null) {
      endMinutes = Math.min(endMinutes, deadline);
      constrainedBy = constrainedBy === 'arrival' ? 'arrival-and-return' : 'return';
    }
  }

  const budgetMinutes = Math.max(0, endMinutes - startMinutes);
  return {
    dayIndex,
    startMinutes,
    endMinutes,
    budgetMinutes,
    constrainedBy,
  };
}

export function planningDayWindows(
  trip: Trip,
  defaultBudgetMinutes = DEFAULT_DAY_BUDGET_MINUTES,
): PlanningDayWindow[] {
  return trip.days.map((_, dayIndex) =>
    planningDayWindow(trip, dayIndex, defaultBudgetMinutes),
  );
}

export function sightseeingBudgetMinutes(
  trip: Trip,
  dayIndex: number,
  defaultBudgetMinutes = DEFAULT_DAY_BUDGET_MINUTES,
): number {
  const window = planningDayWindow(trip, dayIndex, defaultBudgetMinutes);
  if (window.constrainedBy === 'none') return defaultBudgetMinutes;
  return window.budgetMinutes;
}

export function maxStopsForBudget(budgetMinutes: number, hardMax: number): number {
  if (budgetMinutes < MIN_SIGHTSEEING_MINUTES) return 0;
  return Math.min(hardMax, Math.max(1, Math.floor(budgetMinutes / 120)));
}
