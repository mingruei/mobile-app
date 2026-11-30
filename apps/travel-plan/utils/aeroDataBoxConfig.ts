import { resolveApiKey } from './apiAccess';

/** RapidAPI key for AeroDataBox (flight schedule / status lookup). */
export function getAeroDataBoxApiKey(): string | null {
  return resolveApiKey('aeroDataBox');
}

export function isAeroDataBoxConfigured(): boolean {
  return getAeroDataBoxApiKey() != null;
}

export const AERODATABOX_RAPIDAPI_HOST = 'aerodatabox.p.rapidapi.com';
