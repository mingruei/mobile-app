import type {
  CarRental,
  ItineraryTravelMode,
  LegTravelMode,
  Trip,
} from '../types/trip';

export const LEG_TRAVEL_MODES: ReadonlyArray<{
  id: LegTravelMode;
  label: string;
}> = [
  { id: 'drive', label: '租車' },
  { id: 'transit', label: '大眾交通' },
  { id: 'walk', label: '走路' },
];

export const ITINERARY_TRAVEL_MODES: ReadonlyArray<{
  id: ItineraryTravelMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'drive',
    label: '租車',
    hint: '全程以開車規劃；可填取車時間／地點作為 Day 1 起點',
  },
  {
    id: 'transit',
    label: '大眾交通',
    hint: '全程以大眾交通規劃；不必填出發時間／地點',
  },
];

export function legTravelModeLabel(mode: LegTravelMode): string {
  return LEG_TRAVEL_MODES.find((item) => item.id === mode)?.label ?? '租車';
}

export function itineraryTravelModeLabel(mode: ItineraryTravelMode): string {
  return ITINERARY_TRAVEL_MODES.find((item) => item.id === mode)?.label ?? '租車';
}

export function parseLegTravelMode(value: unknown): LegTravelMode {
  if (value === 'drive' || value === 'transit' || value === 'walk') {
    return value;
  }
  return 'drive';
}

export function parseItineraryTravelMode(value: unknown): ItineraryTravelMode | null {
  if (value === 'drive' || value === 'transit') return value;
  return null;
}

export function hasCarRental(rental: CarRental): boolean {
  return Boolean(
    rental.company.trim() ||
      rental.pickupAt ||
      rental.pickupPlace ||
      rental.branch.trim() ||
      rental.orderNumber.trim(),
  );
}

/**
 * Default leg mode from the rental-section choice.
 * Legacy trips without itineraryTravelMode: drive if rental filled, else transit.
 */
export function defaultLegTravelMode(trip: Pick<Trip, 'carRental'>): LegTravelMode {
  const explicit = parseItineraryTravelMode(trip.carRental.itineraryTravelMode);
  if (explicit) return explicit;
  return hasCarRental(trip.carRental) ? 'drive' : 'transit';
}

export function toGoogleRoutesTravelMode(
  mode: LegTravelMode,
): 'DRIVE' | 'TRANSIT' | 'WALK' {
  switch (mode) {
    case 'transit':
      return 'TRANSIT';
    case 'walk':
      return 'WALK';
    case 'drive':
    default:
      return 'DRIVE';
  }
}

export function toMapsTravelMode(mode: LegTravelMode): 'driving' | 'transit' | 'walking' {
  switch (mode) {
    case 'transit':
      return 'transit';
    case 'walk':
      return 'walking';
    case 'drive':
    default:
      return 'driving';
  }
}
