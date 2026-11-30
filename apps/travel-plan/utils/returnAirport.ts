import type { PlaceRef } from '../types/place';
import type { FlightInfo, Trip } from '../types/trip';
import { parseIsoDate } from './formatTime';

/** Approximate terminal coordinates for routing (IATA). */
const AIRPORT_COORDS: Record<string, { latitude: number; longitude: number }> = {
  TPE: { latitude: 25.0797, longitude: 121.2342 },
  TSA: { latitude: 25.0697, longitude: 121.5525 },
  KHH: { latitude: 22.5771, longitude: 120.35 },
  RMQ: { latitude: 24.2647, longitude: 120.621 },
  HUN: { latitude: 24.0231, longitude: 121.618 },
  CTS: { latitude: 42.7752, longitude: 141.6925 },
  NRT: { latitude: 35.7647, longitude: 140.3864 },
  HND: { latitude: 35.5494, longitude: 139.7798 },
  KIX: { latitude: 34.4347, longitude: 135.244 },
  ITM: { latitude: 34.7855, longitude: 135.4382 },
  UKB: { latitude: 34.6328, longitude: 135.2239 },
  NGO: { latitude: 34.8584, longitude: 136.8054 },
  FUK: { latitude: 33.5859, longitude: 130.451 },
  HSG: { latitude: 33.1497, longitude: 130.302 },
  OIT: { latitude: 33.4794, longitude: 131.7372 },
  OKA: { latitude: 26.1958, longitude: 127.6458 },
  KMJ: { latitude: 32.8373, longitude: 130.8551 },
  KOJ: { latitude: 31.8034, longitude: 130.7194 },
  NGS: { latitude: 32.9169, longitude: 129.9136 },
  KMI: { latitude: 31.8772, longitude: 131.4486 },
  HIJ: { latitude: 34.4361, longitude: 132.9194 },
  UBJ: { latitude: 33.93, longitude: 131.2786 },
  OKJ: { latitude: 34.7569, longitude: 133.8553 },
  TKS: { latitude: 34.1328, longitude: 134.6067 },
  SDJ: { latitude: 38.1397, longitude: 140.9169 },
  FSZ: { latitude: 34.7961, longitude: 138.1878 },
  TAK: { latitude: 34.2142, longitude: 134.0156 },
  MYJ: { latitude: 33.8272, longitude: 132.6997 },
  KCZ: { latitude: 33.5461, longitude: 133.6694 },
  KKJ: { latitude: 33.8456, longitude: 131.035 },
  TOY: { latitude: 36.6483, longitude: 137.1875 },
  KMQ: { latitude: 36.3946, longitude: 136.4066 },
  AOJ: { latitude: 40.7347, longitude: 140.6908 },
  AXT: { latitude: 39.6156, longitude: 140.2186 },
  SYO: { latitude: 38.8122, longitude: 139.7872 },
  SHB: { latitude: 43.5775, longitude: 144.96 },
  MMB: { latitude: 43.8806, longitude: 144.1642 },
  AKJ: { latitude: 43.6708, longitude: 142.4475 },
  OBO: { latitude: 42.7333, longitude: 143.217 },
  KUH: { latitude: 43.041, longitude: 144.193 },
  WKJ: { latitude: 45.4042, longitude: 141.8008 },
  ICN: { latitude: 37.4602, longitude: 126.4407 },
  GMP: { latitude: 37.5583, longitude: 126.7906 },
  HKG: { latitude: 22.308, longitude: 113.9185 },
  MFM: { latitude: 22.1496, longitude: 113.591 },
  SIN: { latitude: 1.3644, longitude: 103.9915 },
  BKK: { latitude: 13.69, longitude: 100.7501 },
  DMK: { latitude: 13.9126, longitude: 100.6068 },
};

function airportPlace(
  code: string,
  label: string,
  coords: { latitude: number; longitude: number },
): PlaceRef {
  return {
    placeId: `airport:${code}`,
    label: label || code,
    latitude: coords.latitude,
    longitude: coords.longitude,
  };
}

/** Name-only place so Maps resolves by airport name (never reuse another airport's coords). */
function airportNamePlace(code: string, label: string): PlaceRef {
  return {
    placeId: `airport:${code || label}`,
    label: label || code,
    latitude: 0,
    longitude: 0,
  };
}

export function hasConfiguredReturnFlight(trip: Trip): boolean {
  const flight = trip.returnFlight;
  return Boolean(
    flight.flightNumber.trim() ||
      flight.departureAt ||
      flight.checkInAt ||
      flight.departureAirportCode.trim() ||
      flight.departureAirportLabel.trim(),
  );
}

export function hasConfiguredOutboundFlight(trip: Trip): boolean {
  const flight = trip.flight;
  return Boolean(
    flight.flightNumber.trim() ||
      flight.departureAt ||
      flight.arrivalAt ||
      flight.arrivalAirportCode.trim() ||
      flight.arrivalAirportLabel.trim(),
  );
}

/** Arrival airport of the outbound flight (Day 1 geographic start when no rental pickup). */
export function resolveOutboundArrivalAirportPlace(trip: Trip): PlaceRef | null {
  const code = trip.flight.arrivalAirportCode.trim().toUpperCase();
  const label = trip.flight.arrivalAirportLabel.trim() || (code ? code : '');

  if (code) {
    const coords = AIRPORT_COORDS[code];
    if (coords) {
      return airportPlace(code, label, coords);
    }
    return airportNamePlace(code, label);
  }

  if (label) {
    return airportNamePlace('', label);
  }

  return null;
}

export function isReturnDepartureDay(trip: Trip, dayIndex: number): boolean {
  return dayIndex >= 0 && dayIndex === trip.days.length - 1 && hasConfiguredReturnFlight(trip);
}

/** Prefer explicit check-in; otherwise 2 hours before departure. */
export function resolveReturnCheckInAt(flight: FlightInfo): string | null {
  if (flight.checkInAt) return flight.checkInAt;
  const departure = parseIsoDate(flight.departureAt);
  if (!departure) return null;
  return new Date(departure.getTime() - 2 * 60 * 60 * 1000).toISOString();
}

export function resolveReturnAirportPlace(trip: Trip): PlaceRef | null {
  const code = trip.returnFlight.departureAirportCode.trim().toUpperCase();
  const label =
    trip.returnFlight.departureAirportLabel.trim() || (code ? code : '');

  if (code) {
    const coords = AIRPORT_COORDS[code];
    if (coords) {
      return airportPlace(code, label, coords);
    }
    // Known IATA but missing coords: navigate by name — do NOT reuse rental pickup
    // (pickup is often the outbound arrival airport, e.g. 佐賀 vs 回程 大分).
    return airportNamePlace(code, label);
  }

  if (label) {
    return airportNamePlace('', label);
  }

  // No return airport identity at all — only then fall back to rental pickup.
  if (trip.carRental.pickupPlace) {
    return trip.carRental.pickupPlace;
  }

  return null;
}
