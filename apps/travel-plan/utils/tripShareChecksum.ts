import * as Crypto from 'expo-crypto';

import type { Trip } from '../types/trip';

/**
 * Recursively sort object keys so SHA-256 matches after Postgres jsonb
 * round-trips (jsonb stores / returns keys in sorted order).
 */
export function canonicalizeJson(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJson(item));
  }
  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const key of Object.keys(input).sort()) {
    output[key] = canonicalizeJson(input[key]);
  }
  return output;
}

/**
 * Stable JSON body used for checksum + upload (no local sync bookkeeping).
 * Omits pre-trip checklist — share is itinerary-only; receiver gets a fresh template.
 */
export function buildTripSharePayload(trip: Trip): Record<string, unknown> {
  return canonicalizeJson({
    id: trip.id,
    title: trip.title,
    mode: trip.mode,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
    startDate: trip.startDate,
    endDate: trip.endDate,
    transferToAirport: trip.transferToAirport,
    flight: trip.flight,
    carRental: trip.carRental,
    days: trip.days,
    pendingPlaces: trip.pendingPlaces,
    shoppingList: trip.shoppingList ?? [],
    returnFlight: trip.returnFlight,
    transferFromAirport: trip.transferFromAirport,
  }) as Record<string, unknown>;
}

export function serializeTripSharePayload(payload: unknown): string {
  return JSON.stringify(canonicalizeJson(payload));
}

/** SHA-256 hex of the canonical trip JSON (lowercase). */
export async function checksumTripSharePayload(payload: unknown): Promise<string> {
  const raw = serializeTripSharePayload(payload);
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    raw,
  );
  return digest.toLowerCase();
}

export function normalizeShareChecksum(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-f0-9]/g, '');
}

export function formatShareChecksumForDisplay(checksum: string): string {
  const clean = normalizeShareChecksum(checksum);
  if (clean.length !== 64) return clean;
  return clean.replace(/(.{8})/g, '$1-').replace(/-$/, '');
}

export function isValidShareChecksum(input: string): boolean {
  return /^[a-f0-9]{64}$/.test(normalizeShareChecksum(input));
}
