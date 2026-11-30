import type { PlaceRef } from '../types/place';
import type {
  CarRental,
  DayStop,
  FlightInfo,
  PendingPlaceItem,
  RouteLegCache,
  ShoppingListItem,
  TransferToAirport,
  Trip,
  TripDay,
  TripSyncMeta,
} from '../types/trip';
import { createId } from './id';
import { itineraryOptionsForDay } from './dayItinerary';
import { defaultLegTravelMode } from './legTravelMode';
import {
  annotateChecklistMedicineForTripDays,
  normalizePreTripChecklist,
} from './preTripChecklistStorage';
import {
  createTrip,
  emptyFlight,
  emptyRental,
  emptyTransfer,
  ensureDayLegs,
} from './tripFactory';
import { inferTripDateRangeFromDays, normalizeTripDateRange } from './tripDates';
import { parseTransferMode } from './transferMode';

export const TRIPS_STORAGE_KEY = 'travel-plan.trips';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parsePlace(value: unknown): PlaceRef | null {
  const record = asRecord(value);
  if (!record || typeof record.placeId !== 'string' || record.placeId.length === 0) {
    return null;
  }
  const latitude = record.latitude;
  const longitude = record.longitude;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null;
  }
  return {
    placeId: record.placeId,
    label: asString(record.label, record.placeId),
    formattedAddress:
      typeof record.formattedAddress === 'string' || record.formattedAddress === null
        ? (record.formattedAddress as string | null)
        : null,
    latitude,
    longitude,
  };
}

function parseTransfer(value: unknown): TransferToAirport {
  const record = asRecord(value);
  if (!record) return emptyTransfer();
  return {
    mode: parseTransferMode(record.mode),
    scheduledAt: asNullableString(record.scheduledAt),
    pickup: parsePlace(record.pickup),
    dropoff: parsePlace(record.dropoff),
    notes: asString(record.notes),
    company: asString(record.company),
    phoneOrUrl: asString(record.phoneOrUrl),
    contactOrOrderId: asString(record.contactOrOrderId),
    parkingPlace: parsePlace(record.parkingPlace),
    parkingReservation: asString(record.parkingReservation),
    friendName: asString(record.friendName),
    friendPhone: asString(record.friendPhone),
  };
}

function parseFlight(value: unknown): FlightInfo {
  const record = asRecord(value);
  if (!record) return emptyFlight();
  return {
    flightNumber: asString(record.flightNumber),
    departureAirportCode: asString(record.departureAirportCode),
    departureAirportLabel: asString(record.departureAirportLabel),
    arrivalAirportCode: asString(record.arrivalAirportCode),
    arrivalAirportLabel: asString(record.arrivalAirportLabel),
    departureTimeZone: asString(record.departureTimeZone),
    arrivalTimeZone: asString(record.arrivalTimeZone),
    departureAt: asNullableString(record.departureAt),
    arrivalAt: asNullableString(record.arrivalAt),
    checkInAt: asNullableString(record.checkInAt),
    remindDepartAt: asNullableString(record.remindDepartAt),
    reminderEnabled: record.reminderEnabled !== false,
  };
}

function parseRental(value: unknown): CarRental {
  const record = asRecord(value);
  if (!record) return emptyRental();
  const draft: CarRental = {
    itineraryTravelMode: 'transit',
    company: asString(record.company),
    branch: asString(record.branch),
    url: asString(record.url),
    orderNumber: asString(record.orderNumber),
    orderName: asString(record.orderName),
    orderPhone: asString(record.orderPhone),
    pickupAt: asNullableString(record.pickupAt),
    pickupPlace: parsePlace(record.pickupPlace),
    returnBranch: asString(record.returnBranch),
    returnAt: asNullableString(record.returnAt),
    notes: asString(record.notes),
  };
  const explicit =
    record.itineraryTravelMode === 'drive' || record.itineraryTravelMode === 'transit'
      ? record.itineraryTravelMode
      : null;
  draft.itineraryTravelMode =
    explicit ??
    (draft.company.trim() ||
    draft.pickupAt ||
    draft.pickupPlace ||
    draft.branch.trim() ||
    draft.orderNumber.trim()
      ? 'drive'
      : 'transit');
  return draft;
}

function parseLeg(value: unknown): RouteLegCache | null {
  const record = asRecord(value);
  if (!record) return null;
  const durationSeconds = record.durationSeconds;
  const distanceMeters = record.distanceMeters;
  const fetchedAt = record.fetchedAt;
  if (
    typeof durationSeconds !== 'number' ||
    typeof distanceMeters !== 'number' ||
    typeof fetchedAt !== 'string'
  ) {
    return null;
  }
  const travelMode =
    record.travelMode === 'drive' ||
    record.travelMode === 'transit' ||
    record.travelMode === 'walk'
      ? record.travelMode
      : undefined;
  return {
    durationSeconds,
    distanceMeters,
    fetchedAt,
    ...(record.avoidTolls === true ? { avoidTolls: true } : {}),
    ...(travelMode ? { travelMode } : {}),
  };
}

function parseStop(value: unknown): DayStop | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string') return null;
  const kind = record.kind === 'time_block' ? 'time_block' : 'place';
  const title = asString(record.title).trim();
  const areaLabel = asString(record.areaLabel).trim();
  const place = parsePlace(record.place);

  if (kind === 'time_block') {
    if (!title && !areaLabel) return null;
    return {
      id: record.id,
      kind: 'time_block',
      place: null,
      title: title || '時段',
      areaLabel,
      dwellMinutes: Math.max(0, asNumber(record.dwellMinutes, 60)),
      isLodging: false,
      arrivalOverride: asNullableString(record.arrivalOverride),
      departureOverride: asNullableString(record.departureOverride),
      notes: asString(record.notes),
    };
  }

  if (!place) return null;
  return {
    id: record.id,
    kind: 'place',
    place,
    title,
    areaLabel,
    dwellMinutes: Math.max(0, asNumber(record.dwellMinutes, 60)),
    isLodging: record.isLodging === true,
    arrivalOverride: asNullableString(record.arrivalOverride),
    departureOverride: asNullableString(record.departureOverride),
    notes: asString(record.notes),
  };
}

function parsePendingPlace(value: unknown): PendingPlaceItem | null {
  const record = asRecord(value);
  if (!record) return null;
  const place = parsePlace(record.place);
  if (!place) return null;
  const id =
    typeof record.id === 'string' && record.id.length > 0
      ? record.id
      : createId('pending');
  return {
    id,
    place,
    dwellMinutes: Math.max(0, asNumber(record.dwellMinutes, 60)),
    notes: asString(record.notes),
  };
}

function parseMoneyAmount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim().replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function parseShoppingListItem(value: unknown): ShoppingListItem | null {
  const record = asRecord(value);
  if (!record) return null;
  const name = asString(record.name).trim();
  if (!name) return null;
  const id =
    typeof record.id === 'string' && record.id.length > 0
      ? record.id
      : createId('shop');
  return {
    id,
    name,
    estimatedAmount: parseMoneyAmount(record.estimatedAmount),
    actualAmount: parseMoneyAmount(record.actualAmount),
    done: record.done === true,
    notes: asString(record.notes),
    place: parsePlace(record.place),
  };
}

function parseDay(value: unknown): TripDay | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string' || typeof record.date !== 'string') {
    return null;
  }
  let stops = Array.isArray(record.stops)
    ? record.stops.map(parseStop).filter((stop): stop is DayStop => stop != null)
    : [];
  let lodgingPlace = parsePlace(record.lodgingPlace);

  // Legacy: last stop marked isLodging → promote to fixed lodgingPlace.
  if (!lodgingPlace) {
    const lodgingIndex = stops.findIndex((stop) => stop.isLodging);
    if (lodgingIndex >= 0) {
      lodgingPlace = stops[lodgingIndex]!.place;
      stops = stops.filter((_, index) => index !== lodgingIndex);
    }
  }

  stops = stops.map((stop) => ({ ...stop, isLodging: false }));
  const legs = Array.isArray(record.legs) ? record.legs.map(parseLeg) : [];
  const legTravelModes = Array.isArray(record.legTravelModes)
    ? record.legTravelModes.map((mode) =>
        mode === 'transit' || mode === 'walk' || mode === 'drive' ? mode : 'drive',
      )
    : [];
  return ensureDayLegs({
    id: record.id,
    date: record.date,
    startTime: asNullableString(record.startTime),
    avoidTolls: record.avoidTolls === true,
    stops,
    lodgingPlace,
    legs,
    legTravelModes,
  });
}

function parseSyncMeta(value: unknown, fallbackUpdatedAt: string): TripSyncMeta {
  const record = asRecord(value);
  return {
    updatedAt: asString(record?.updatedAt, fallbackUpdatedAt),
    remoteId: asNullableString(record?.remoteId),
  };
}

export function parseTrip(value: unknown): Trip | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string' || record.id.length === 0) {
    return null;
  }
  const now = new Date().toISOString();
  const days = Array.isArray(record.days)
    ? record.days.map(parseDay).filter((day): day is TripDay => day != null)
    : [];
  const baseDays = days.length > 0 ? days : createTrip().days;
  const inferred = inferTripDateRangeFromDays(baseDays);
  const startRaw =
    typeof record.startDate === 'string' && record.startDate.length > 0
      ? record.startDate
      : inferred.startDate;
  const endRaw =
    typeof record.endDate === 'string' && record.endDate.length > 0
      ? record.endDate
      : inferred.endDate;
  const range = normalizeTripDateRange(startRaw, endRaw);
  const draft: Trip = {
    id: record.id,
    title: asString(record.title, '未命名行程'),
    mode: 'overseas_self_drive',
    createdAt: asString(record.createdAt, now),
    updatedAt: asString(record.updatedAt, now),
    startDate: range.startDate,
    endDate: range.endDate,
    transferToAirport: parseTransfer(record.transferToAirport),
    flight: parseFlight(record.flight),
    carRental: parseRental(record.carRental),
    days: baseDays,
    pendingPlaces: Array.isArray(record.pendingPlaces)
      ? record.pendingPlaces
          .map(parsePendingPlace)
          .filter((item): item is PendingPlaceItem => item != null)
      : [],
    shoppingList: Array.isArray(record.shoppingList)
      ? record.shoppingList
          .map(parseShoppingListItem)
          .filter((item): item is ShoppingListItem => item != null)
      : [],
    returnFlight: parseFlight(record.returnFlight),
    transferFromAirport: parseTransfer(record.transferFromAirport),
    preTripChecklist: annotateChecklistMedicineForTripDays(
      normalizePreTripChecklist(record.preTripChecklist),
      baseDays.length,
    ),
    journeyActive: record.journeyActive === true,
    syncMeta: parseSyncMeta(record.syncMeta, asString(record.updatedAt, now)),
  };
  const travelMode = defaultLegTravelMode(draft);
  return {
    ...draft,
    days: draft.days.map((day, index) =>
      ensureDayLegs(day, itineraryOptionsForDay(draft, index), { travelMode }),
    ),
  };
}

export function parseTrips(raw: string | null): Trip[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseTrip).filter((trip): trip is Trip => trip != null);
  } catch {
    return [];
  }
}

export function serializeTrips(trips: Trip[]): string {
  return JSON.stringify(trips);
}
