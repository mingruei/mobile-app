/** Shared shape for applying KML places onto trip days (manual or AI). */

export type ItineraryPlanStop = {
  placeIndex: number;
  dwellMinutes: number;
  notes: string;
};

export type ItineraryPlanDay = {
  dayIndex: number;
  stops: ItineraryPlanStop[];
};

export type MultiDayItineraryPlan = {
  days: ItineraryPlanDay[];
};

/**
 * dayIndex = assign to that day;
 * null = discard / skip;
 * 'pending' = 備用地點（寫入 trip.pendingPlaces，不進各日）.
 */
export type PlaceDayAssignment = number | null | 'pending';

export function isAssignedDayIndex(
  value: PlaceDayAssignment | undefined,
): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Build an apply plan from manual per-place day picks.
 * null and 'pending' are skipped here (pending handled separately).
 * Order within a day follows placeIndex order.
 */
export function planFromPlaceDayAssignments(
  dayCount: number,
  placeCount: number,
  assignments: readonly PlaceDayAssignment[],
  options?: { dwellMinutes?: number },
): MultiDayItineraryPlan {
  const dwellMinutes = options?.dwellMinutes ?? 60;
  const byDay = new Map<number, ItineraryPlanStop[]>();
  for (let i = 0; i < dayCount; i += 1) {
    byDay.set(i, []);
  }

  for (let placeIndex = 0; placeIndex < placeCount; placeIndex += 1) {
    const dayIndex = assignments[placeIndex];
    if (!isAssignedDayIndex(dayIndex)) continue;
    if (dayIndex >= dayCount) continue;
    byDay.get(dayIndex)!.push({
      placeIndex,
      dwellMinutes,
      notes: '',
    });
  }

  return {
    days: Array.from({ length: dayCount }, (_, dayIndex) => ({
      dayIndex,
      stops: byDay.get(dayIndex) ?? [],
    })),
  };
}
