import {
  AERODATABOX_RAPIDAPI_HOST,
  getAeroDataBoxApiKey,
} from './aeroDataBoxConfig';
import { formatAirportLabel } from './airportLabels';
import { toDateOnlyString } from './formatTime';
import { trackTripApiUsage } from './tripApiUsageStorage';

export type FlightLookupResult = {
  flightNumber: string;
  departureAt: string;
  arrivalAt: string;
  departureAirportCode: string;
  departureAirportLabel: string;
  arrivalAirportCode: string;
  arrivalAirportLabel: string;
  departureTimeZone: string;
  arrivalTimeZone: string;
  status: string | null;
};

type AeroAirport = {
  iata?: string | null;
  icao?: string | null;
  name?: string | null;
  shortName?: string | null;
  timeZone?: string | null;
};

type AeroTimePair = {
  utc?: string | null;
  local?: string | null;
};

type AeroLocalTimes = {
  /** Current AeroDataBox shape */
  scheduledTime?: AeroTimePair | null;
  revisedTime?: AeroTimePair | null;
  predictedTime?: AeroTimePair | null;
  /** Older / alternate flat fields */
  scheduledTimeLocal?: string | null;
  scheduledTimeUtc?: string | null;
  revisedTimeLocal?: string | null;
  revisedTimeUtc?: string | null;
  airport?: AeroAirport | null;
};

type AeroFlightLeg = {
  number?: string | null;
  status?: string | null;
  departure?: AeroLocalTimes | null;
  arrival?: AeroLocalTimes | null;
};

export class AeroDataBoxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AeroDataBoxError';
  }
}

export function normalizeFlightNumber(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

function airportCode(airport: AeroAirport | null | undefined): string {
  return (airport?.iata || airport?.icao || '').trim().toUpperCase();
}

function airportLabel(airport: AeroAirport | null | undefined): string {
  return formatAirportLabel({
    iata: airport?.iata,
    icao: airport?.icao,
    englishName: airport?.name,
    shortName: airport?.shortName,
  });
}

function airportTimeZone(airport: AeroAirport | null | undefined): string {
  return (airport?.timeZone || '').trim();
}

function parseAeroDateTime(raw: string | null | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  // "2026-11-20 08:00+08:00" or "2026-11-21 08:25Z"
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function extractSideDateTime(side: AeroLocalTimes | null | undefined): string | null {
  if (!side) return null;
  const candidates = [
    side.revisedTime?.local,
    side.revisedTime?.utc,
    side.predictedTime?.local,
    side.predictedTime?.utc,
    side.scheduledTime?.local,
    side.scheduledTime?.utc,
    side.revisedTimeLocal,
    side.revisedTimeUtc,
    side.scheduledTimeLocal,
    side.scheduledTimeUtc,
  ];
  for (const value of candidates) {
    const parsed = parseAeroDateTime(value);
    if (parsed) return parsed;
  }
  return null;
}

function legToResult(leg: AeroFlightLeg, fallbackNumber: string): FlightLookupResult | null {
  const departureAt = extractSideDateTime(leg.departure);
  const arrivalAt = extractSideDateTime(leg.arrival);
  if (!departureAt || !arrivalAt) {
    return null;
  }
  return {
    flightNumber: normalizeFlightNumber(leg.number || fallbackNumber),
    departureAt,
    arrivalAt,
    departureAirportCode: airportCode(leg.departure?.airport),
    departureAirportLabel: airportLabel(leg.departure?.airport),
    arrivalAirportCode: airportCode(leg.arrival?.airport),
    arrivalAirportLabel: airportLabel(leg.arrival?.airport),
    departureTimeZone: airportTimeZone(leg.departure?.airport),
    arrivalTimeZone: airportTimeZone(leg.arrival?.airport),
    status: leg.status?.trim() || null,
  };
}

/** Prefer Taiwan / Japan legs when a flight number returns multiple codeshare legs. */
export function pickPreferredFlightLeg(
  legs: FlightLookupResult[],
): FlightLookupResult | null {
  if (legs.length === 0) return null;
  const twJp = new Set(['TPE', 'TSA', 'KHH', 'RMQ', 'NRT', 'HND', 'KIX', 'ITM', 'FUK', 'CTS', 'NGO']);
  const preferred = legs.find(
    (leg) => twJp.has(leg.departureAirportCode) || twJp.has(leg.arrivalAirportCode),
  );
  return preferred ?? legs[0] ?? null;
}

export function parseAeroDataBoxFlightLegs(
  payload: unknown,
  fallbackNumber: string,
): FlightLookupResult[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { flights?: unknown }).flights)
      ? ((payload as { flights: unknown[] }).flights)
      : null;
  if (!list) {
    return [];
  }
  return list
    .map((leg) => legToResult(leg as AeroFlightLeg, fallbackNumber))
    .filter((leg): leg is FlightLookupResult => leg != null);
}

/**
 * Lookup scheduled / nearest-day flight info by IATA number and local date (YYYY-MM-DD).
 * Uses AeroDataBox via RapidAPI: GET /flights/number/{number}/{date}
 */
export async function lookupFlightByNumber(
  flightNumber: string,
  dateOnly: string,
): Promise<FlightLookupResult> {
  const apiKey = getAeroDataBoxApiKey();
  if (!apiKey) {
    throw new AeroDataBoxError('尚未設定 AeroDataBox RapidAPI Key');
  }

  const normalized = normalizeFlightNumber(flightNumber);
  if (!normalized) {
    throw new AeroDataBoxError('請先輸入航班編號');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    throw new AeroDataBoxError('航班日期格式無效');
  }

  const url = `https://${AERODATABOX_RAPIDAPI_HOST}/flights/number/${encodeURIComponent(normalized)}/${encodeURIComponent(dateOnly)}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'X-RapidAPI-Key': apiKey,
      'X-RapidAPI-Host': AERODATABOX_RAPIDAPI_HOST,
    },
  });

  if (response.status === 204 || response.status === 404) {
    throw new AeroDataBoxError('查無此航班，請確認編號與日期');
  }
  if (response.status === 401 || response.status === 403) {
    throw new AeroDataBoxError('RapidAPI Key 無效或未訂閱 AeroDataBox');
  }
  if (response.status === 429) {
    throw new AeroDataBoxError('本月免費額度已用完或請求過於頻繁');
  }
  if (!response.ok) {
    throw new AeroDataBoxError(`查詢失敗（${response.status}）`);
  }

  trackTripApiUsage('aerodatabox_flight_lookup');
  const payload: unknown = await response.json();
  const legs = parseAeroDataBoxFlightLegs(payload, normalized);
  const picked = pickPreferredFlightLeg(legs);
  if (!picked) {
    const rawCount = Array.isArray(payload) ? payload.length : 0;
    if (rawCount > 0) {
      throw new AeroDataBoxError('有查到航班，但時刻格式無法解析，請更新 App 後再試');
    }
    throw new AeroDataBoxError('查無可用的航班時刻資料');
  }
  return picked;
}

/** Resolve lookup date: prefer draft departure day, else today (local). */
export function resolveFlightLookupDate(departureAt: string | null, now = new Date()): string {
  if (departureAt) {
    const date = new Date(departureAt);
    if (!Number.isNaN(date.getTime())) {
      return toDateOnlyString(date);
    }
  }
  return toDateOnlyString(now);
}
