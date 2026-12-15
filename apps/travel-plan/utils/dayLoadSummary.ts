import type { Trip, TripDay } from '../types/trip';
import { itineraryOptionsForDay } from './dayItinerary';
import { applyDriveBufferMinutes } from './dayLoadEstimate';
import { isPlaceStop } from './dayStop';
import { dayItineraryPlaces } from './dayItinerary';

export type DayLoadSummary = {
  dayIndex: number;
  driveMinutesRaw: number;
  driveMinutesBuffered: number;
  dwellMinutes: number;
  dayLoadMinutes: number;
  dayBudgetMinutes: number;
  overBudget: boolean;
  /** True when at least one routed leg has a cached duration. */
  hasRouteTimes: boolean;
};

export const DEFAULT_DAY_BUDGET_MINUTES = 600;
export const DEFAULT_DRIVE_BUFFER_RATIO = 0.1;

/**
 * Summarize a day's load from cached Routes legs + stop dwells.
 * Missing leg times count as 0 (refresh legs first for accuracy).
 */
export function summarizeDayLoad(
  trip: Trip,
  dayIndex: number,
  options?: {
    dayBudgetMinutes?: number;
    driveBufferRatio?: number;
  },
): DayLoadSummary {
  const dayBudgetMinutes = options?.dayBudgetMinutes ?? DEFAULT_DAY_BUDGET_MINUTES;
  const driveBufferRatio = options?.driveBufferRatio ?? DEFAULT_DRIVE_BUFFER_RATIO;
  const day = trip.days[dayIndex];
  if (!day) {
    return {
      dayIndex,
      driveMinutesRaw: 0,
      driveMinutesBuffered: 0,
      dwellMinutes: 0,
      dayLoadMinutes: 0,
      dayBudgetMinutes,
      overBudget: false,
      hasRouteTimes: false,
    };
  }

  const dwellMinutes = day.stops
    .filter((stop) => isPlaceStop(stop))
    .reduce((sum, stop) => sum + Math.max(0, stop.dwellMinutes), 0);

  const itinerary = dayItineraryPlaces(day, itineraryOptionsForDay(trip, dayIndex));
  const expectedLegs = Math.max(0, itinerary.length - 1);
  let driveSeconds = 0;
  let hasRouteTimes = false;
  for (let i = 0; i < expectedLegs; i += 1) {
    const leg = day.legs[i];
    if (leg && typeof leg.durationSeconds === 'number') {
      driveSeconds += leg.durationSeconds;
      hasRouteTimes = true;
    }
  }

  const driveMinutesRaw = Math.round(driveSeconds / 60);
  const driveMinutesBuffered = Math.round(
    applyDriveBufferMinutes(driveMinutesRaw, driveBufferRatio),
  );
  const dayLoadMinutes = driveMinutesBuffered + dwellMinutes;

  return {
    dayIndex,
    driveMinutesRaw,
    driveMinutesBuffered,
    dwellMinutes,
    dayLoadMinutes,
    dayBudgetMinutes,
    overBudget: dayLoadMinutes > dayBudgetMinutes,
    hasRouteTimes,
  };
}

export function formatDayLoadHint(summary: DayLoadSummary): string {
  const loadH = Math.floor(summary.dayLoadMinutes / 60);
  const loadM = summary.dayLoadMinutes % 60;
  const loadLabel =
    loadH <= 0 ? `${loadM} 分` : loadM === 0 ? `${loadH} 小時` : `${loadH} 小時 ${loadM} 分`;
  const budgetH = Math.round(summary.dayBudgetMinutes / 60);
  const routeNote = summary.hasRouteTimes ? '' : '（路段未全數取得，僅含已快取時間）';
  const flag = summary.overBudget ? ' · ⚠ 過長' : '';
  return `當日負載約 ${loadLabel}／預算 ${budgetH} 小時（移動含 +10% buffer）${routeNote}${flag}`;
}

/** @internal exported for tests */
export function _dayHasPlaceStops(day: TripDay): boolean {
  return day.stops.some((stop) => isPlaceStop(stop));
}
