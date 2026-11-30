import type { DayStop, Trip } from '../types/trip';
import { itineraryOptionsForDay } from './dayItinerary';
import { defaultLegTravelMode } from './legTravelMode';
import { rebuildDayLegsPreservingModes } from './preserveDayLegModes';
import { createDayStop, createTimeBlockStop } from './tripFactory';

export type StopTransferMode = 'move' | 'copy';

/**
 * Move or copy a sightseeing stop to another day (same trip).
 * Returns null when the transfer is a no-op or the stop/day is missing.
 */
export function transferStopBetweenDays(
  trip: Trip,
  fromDayId: string,
  toDayId: string,
  stopId: string,
  mode: StopTransferMode,
): Trip | null {
  if (fromDayId === toDayId) return null;

  const fromIndex = trip.days.findIndex((day) => day.id === fromDayId);
  const toIndex = trip.days.findIndex((day) => day.id === toDayId);
  if (fromIndex < 0 || toIndex < 0) return null;

  const fromDay = trip.days[fromIndex]!;
  const toDay = trip.days[toIndex]!;
  const stop = fromDay.stops.find((item) => item.id === stopId);
  if (!stop) return null;

  const transferred: DayStop =
    mode === 'copy'
      ? stop.kind === 'time_block' || !stop.place
        ? createTimeBlockStop({
            title: stop.title,
            areaLabel: stop.areaLabel,
            dwellMinutes: stop.dwellMinutes,
            notes: stop.notes,
          })
        : createDayStop(stop.place, {
            dwellMinutes: stop.dwellMinutes,
            notes: stop.notes,
            arrivalOverride: stop.arrivalOverride,
            departureOverride: stop.departureOverride,
          })
      : stop;

  const nextFromStops =
    mode === 'move' ? fromDay.stops.filter((item) => item.id !== stopId) : fromDay.stops;
  if (mode === 'move' && nextFromStops.length === fromDay.stops.length) {
    return null;
  }

  const nextToStops = [...toDay.stops, transferred];
  const travelMode = defaultLegTravelMode(trip);

  const days = trip.days.map((day, index) => {
    if (index === fromIndex) {
      const options = itineraryOptionsForDay(trip, index);
      return rebuildDayLegsPreservingModes(
        fromDay,
        options,
        { ...fromDay, stops: nextFromStops },
        options,
        travelMode,
      );
    }
    if (index === toIndex) {
      const options = itineraryOptionsForDay(trip, index);
      return rebuildDayLegsPreservingModes(
        toDay,
        options,
        { ...toDay, stops: nextToStops },
        options,
        travelMode,
      );
    }
    return day;
  });

  return { ...trip, days };
}
