import type { PendingPlaceItem, Trip } from '../types/trip';
import { itineraryOptionsForDay } from './dayItinerary';
import { defaultLegTravelMode } from './legTravelMode';
import { rebuildDayLegsPreservingModes } from './preserveDayLegModes';
import type { StopTransferMode } from './transferStopBetweenDays';
import { createDayStop, createPendingPlaceItem } from './tripFactory';

export function removePendingPlace(trip: Trip, pendingId: string): Trip {
  const pendingPlaces = trip.pendingPlaces ?? [];
  if (!pendingPlaces.some((item) => item.id === pendingId)) {
    return trip;
  }
  return {
    ...trip,
    pendingPlaces: pendingPlaces.filter((item) => item.id !== pendingId),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Move a pending place onto a day and drop from pending.
 * `insertIndex` is the 0-based stop position; omit to append.
 */
export function movePendingPlaceToDay(
  trip: Trip,
  pendingId: string,
  toDayId: string,
  insertIndex?: number,
): Trip | null {
  const pendingPlaces = trip.pendingPlaces ?? [];
  const pending = pendingPlaces.find((item) => item.id === pendingId);
  if (!pending) return null;
  const dayIndex = trip.days.findIndex((day) => day.id === toDayId);
  if (dayIndex < 0) return null;

  const travelMode = defaultLegTravelMode(trip);
  const stop = createDayStop(pending.place, {
    dwellMinutes: pending.dwellMinutes,
    notes: pending.notes,
  });

  const days = trip.days.map((day, index) => {
    if (day.id !== toDayId) return day;
    const options = itineraryOptionsForDay(trip, index);
    const nextStops = [...day.stops];
    const at =
      insertIndex == null
        ? nextStops.length
        : Math.max(0, Math.min(nextStops.length, Math.floor(insertIndex)));
    nextStops.splice(at, 0, stop);
    return rebuildDayLegsPreservingModes(
      day,
      options,
      { ...day, stops: nextStops },
      options,
      travelMode,
    );
  });

  return {
    ...trip,
    days,
    pendingPlaces: pendingPlaces.filter((item) => item.id !== pendingId),
    updatedAt: new Date().toISOString(),
  };
}

export function pendingPlaceLabel(item: PendingPlaceItem): string {
  return item.place.label || '未命名景點';
}

/**
 * Move or copy a sightseeing stop from a day into trip.pendingPlaces（備用地點）.
 */
export function transferStopToPending(
  trip: Trip,
  fromDayId: string,
  stopId: string,
  mode: StopTransferMode,
): Trip | null {
  const fromIndex = trip.days.findIndex((day) => day.id === fromDayId);
  if (fromIndex < 0) return null;

  const fromDay = trip.days[fromIndex]!;
  const stop = fromDay.stops.find((item) => item.id === stopId);
  if (!stop?.place) return null;

  const pending = createPendingPlaceItem(stop.place, {
    dwellMinutes: stop.dwellMinutes,
    notes: stop.notes,
  });

  const nextFromStops =
    mode === 'move' ? fromDay.stops.filter((item) => item.id !== stopId) : fromDay.stops;
  if (mode === 'move' && nextFromStops.length === fromDay.stops.length) {
    return null;
  }

  const travelMode = defaultLegTravelMode(trip);
  const days =
    mode === 'move'
      ? trip.days.map((day, index) => {
          if (index !== fromIndex) return day;
          const options = itineraryOptionsForDay(trip, index);
          return rebuildDayLegsPreservingModes(
            day,
            options,
            { ...day, stops: nextFromStops },
            options,
            travelMode,
          );
        })
      : trip.days;

  return {
    ...trip,
    days,
    pendingPlaces: [...(trip.pendingPlaces ?? []), pending],
    updatedAt: new Date().toISOString(),
  };
}
