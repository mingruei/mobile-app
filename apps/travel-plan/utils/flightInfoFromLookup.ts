import type { FlightInfo } from '../types/trip';
import type { FlightLookupResult } from './aeroDataBoxFlights';
import { parseIsoDate } from './formatTime';

export function suggestRemindDepartAt(departureAt: string | null): string | null {
  const departure = parseIsoDate(departureAt);
  if (!departure) return null;
  const remind = new Date(departure.getTime() - 3 * 60 * 60 * 1000);
  return remind.toISOString();
}

/** Merge AeroDataBox lookup into an existing FlightInfo draft. */
export function applyFlightLookupToInfo(
  current: FlightInfo,
  result: FlightLookupResult,
): FlightInfo {
  return {
    ...current,
    flightNumber: result.flightNumber || current.flightNumber,
    departureAirportCode: result.departureAirportCode,
    departureAirportLabel: result.departureAirportLabel,
    arrivalAirportCode: result.arrivalAirportCode,
    arrivalAirportLabel: result.arrivalAirportLabel,
    departureTimeZone: result.departureTimeZone,
    arrivalTimeZone: result.arrivalTimeZone,
    departureAt: result.departureAt,
    arrivalAt: result.arrivalAt,
    remindDepartAt:
      current.remindDepartAt || suggestRemindDepartAt(result.departureAt) || current.remindDepartAt,
  };
}
