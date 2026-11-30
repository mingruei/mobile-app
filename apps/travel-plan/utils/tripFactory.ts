import type {
  CarRental,
  DayStop,
  FlightInfo,
  LegTravelMode,
  PendingPlaceItem,
  TransferToAirport,
  Trip,
  TripDay,
} from '../types/trip';
import type { PlaceRef } from '../types/place';
import { expectedDayLegCount, type DayItineraryOptions } from './dayItinerary';
import { createId } from './id';
import type { PreTripChecklist } from '../types/preTripChecklist';
import {
  clonePreTripChecklistForTrip,
  createDefaultPreTripChecklist,
} from './preTripChecklistStorage';

export function emptyTransfer(): TransferToAirport {
  return {
    mode: 'rideshare',
    scheduledAt: null,
    pickup: null,
    dropoff: null,
    notes: '',
    company: '',
    phoneOrUrl: '',
    contactOrOrderId: '',
    parkingPlace: null,
    parkingReservation: '',
    friendName: '',
    friendPhone: '',
  };
}

export function emptyFlight(): FlightInfo {
  return {
    flightNumber: '',
    departureAirportCode: '',
    departureAirportLabel: '',
    arrivalAirportCode: '',
    arrivalAirportLabel: '',
    departureTimeZone: '',
    arrivalTimeZone: '',
    departureAt: null,
    arrivalAt: null,
    checkInAt: null,
    remindDepartAt: null,
    reminderEnabled: true,
  };
}

export function emptyRental(): CarRental {
  return {
    itineraryTravelMode: 'drive',
    company: '',
    branch: '',
    url: '',
    orderNumber: '',
    orderName: '',
    orderPhone: '',
    pickupAt: null,
    pickupPlace: null,
    returnBranch: '',
    returnAt: null,
    notes: '',
  };
}

export function createDayStop(place: PlaceRef, options?: Partial<DayStop>): DayStop {
  return {
    id: options?.id ?? createId('stop'),
    kind: 'place',
    place,
    title: options?.title ?? '',
    areaLabel: options?.areaLabel ?? '',
    dwellMinutes: options?.dwellMinutes ?? 60,
    isLodging: false,
    arrivalOverride: options?.arrivalOverride ?? null,
    departureOverride: options?.departureOverride ?? null,
    notes: options?.notes ?? '',
  };
}

/** Timed activity without a fixed map pin (用餐、購物等區域時段). */
export function createTimeBlockStop(options: {
  title: string;
  dwellMinutes?: number;
  areaLabel?: string;
  notes?: string;
  id?: string;
}): DayStop {
  return {
    id: options.id ?? createId('block'),
    kind: 'time_block',
    place: null,
    title: options.title.trim() || '時段',
    areaLabel: options.areaLabel?.trim() ?? '',
    dwellMinutes: options.dwellMinutes ?? 60,
    isLodging: false,
    arrivalOverride: null,
    departureOverride: null,
    notes: options.notes ?? '',
  };
}

export function createPendingPlaceItem(
  place: PlaceRef,
  options?: Partial<Pick<PendingPlaceItem, 'dwellMinutes' | 'notes' | 'id'>>,
): PendingPlaceItem {
  return {
    id: options?.id ?? createId('pending'),
    place,
    dwellMinutes: options?.dwellMinutes ?? 60,
    notes: options?.notes ?? '',
  };
}

export function createTripDay(date: string, options?: Partial<TripDay>): TripDay {
  return {
    id: createId('day'),
    date,
    startTime: options?.startTime ?? null,
    avoidTolls: options?.avoidTolls ?? false,
    stops: options?.stops ?? [],
    lodgingPlace: options?.lodgingPlace ?? null,
    legs: options?.legs ?? [],
    legTravelModes: options?.legTravelModes ?? [],
  };
}

export const DEFAULT_TRIP_TITLE = '新行程';

export function createTrip(
  title = DEFAULT_TRIP_TITLE,
  options?: { preTripChecklist?: PreTripChecklist },
): Trip {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const checklistSource = options?.preTripChecklist ?? createDefaultPreTripChecklist();
  const days = [createTripDay(today)];
  return {
    id: createId('trip'),
    title,
    mode: 'overseas_self_drive',
    createdAt: now,
    updatedAt: now,
    startDate: today,
    endDate: today,
    transferToAirport: emptyTransfer(),
    flight: emptyFlight(),
    carRental: emptyRental(),
    days,
    pendingPlaces: [],
    shoppingList: [],
    returnFlight: emptyFlight(),
    transferFromAirport: emptyTransfer(),
    preTripChecklist: clonePreTripChecklistForTrip(checklistSource, days.length),
    journeyActive: false,
    syncMeta: {
      updatedAt: now,
      remoteId: null,
    },
  };
}

export function ensureDayLegs(
  day: TripDay,
  options?: DayItineraryOptions,
  defaults?: { travelMode?: LegTravelMode },
): TripDay {
  const expected = expectedDayLegCount(day, options);
  const defaultMode = defaults?.travelMode ?? 'drive';
  const legs = day.legs.slice(0, expected);
  while (legs.length < expected) {
    legs.push(null);
  }
  const legTravelModes = (day.legTravelModes ?? []).slice(0, expected);
  while (legTravelModes.length < expected) {
    legTravelModes.push(defaultMode);
  }
  return { ...day, legs, legTravelModes };
}
