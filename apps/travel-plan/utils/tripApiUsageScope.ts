/** Soft scope: billable API helpers attribute usage to the open trip. */
let activeTripId: string | null = null;

export function setTripApiUsageScope(tripId: string | null): void {
  activeTripId = tripId && tripId.trim().length > 0 ? tripId.trim() : null;
}

export function getTripApiUsageScope(): string | null {
  return activeTripId;
}
