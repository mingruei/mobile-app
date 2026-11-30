import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { haversineKm } from './itineraryGeoAssign';
import type { PlaceDayAssignment } from './kmlItineraryPlan';

/** Max distance to treat KML ↔ trip stop as the same place (~80 m). */
export const KML_SCHEDULE_MATCH_KM = 0.08;

export type KmlCoords = {
  latitude: number;
  longitude: number;
  name?: string;
  placeId?: string;
};

export type KmlExistingSchedule = {
  /** Day indexes (0-based) where this place already appears as a stop. */
  dayIndexes: number[];
  /** True if the place is in trip.pendingPlaces. */
  inPending: boolean;
};

function hasUsableCoords(place: { latitude: number; longitude: number }): boolean {
  return (
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Match KML placemark to an existing PlaceRef by placeId, nearby coords, or label.
 */
export function placesLikelySame(a: KmlCoords, b: PlaceRef): boolean {
  const aId = a.placeId?.trim();
  const bId = b.placeId?.trim();
  if (aId && bId && aId === bId) {
    return true;
  }

  if (hasUsableCoords(a) && hasUsableCoords(b)) {
    // When both have coords, only distance counts (avoid same-name false hits).
    return haversineKm(a, b) <= KML_SCHEDULE_MATCH_KM;
  }

  const aName = normalizeLabel(a.name ?? '');
  const bName = normalizeLabel(b.label);
  if (aName.length >= 2 && aName === bName) {
    return true;
  }

  return false;
}

/** Find where a KML place already sits on the trip (stops + pending). */
export function findKmlPlaceExistingSchedule(
  trip: Trip,
  place: KmlCoords,
): KmlExistingSchedule {
  const dayIndexes: number[] = [];
  for (let dayIndex = 0; dayIndex < trip.days.length; dayIndex += 1) {
    const day = trip.days[dayIndex];
    if (!day) continue;
    const onDay = day.stops.some(
      (stop) => stop.place != null && placesLikelySame(place, stop.place),
    );
    if (onDay) {
      dayIndexes.push(dayIndex);
    }
  }

  const pending = trip.pendingPlaces ?? [];
  const inPending = pending.some((item) => placesLikelySame(place, item.place));

  return { dayIndexes, inPending };
}

export function formatExistingScheduleHint(
  schedule: KmlExistingSchedule,
): string | null {
  const parts: string[] = [];
  if (schedule.dayIndexes.length > 0) {
    parts.push(
      `已排 ${schedule.dayIndexes.map((i) => `Day ${i + 1}`).join('、')}`,
    );
  }
  if (schedule.inPending) {
    parts.push('目前在備用地點');
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Initial KML assign chip: already-on-a-day → that day; else pending (「？」).
 * If on multiple days, use the earliest day index.
 */
export function defaultAssignmentFromExistingSchedule(
  schedule: KmlExistingSchedule,
): PlaceDayAssignment {
  const firstDay = schedule.dayIndexes[0];
  if (firstDay != null && Number.isInteger(firstDay) && firstDay >= 0) {
    return firstDay;
  }
  return 'pending';
}
