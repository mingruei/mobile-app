import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PlaceRef } from '../types/place';

export const HOME_PLACE_STORAGE_KEY = '@travel-plan/home-place/v1';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function parseHomePlace(value: unknown): PlaceRef | null {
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
    label: typeof record.label === 'string' && record.label.length > 0 ? record.label : record.placeId,
    formattedAddress:
      typeof record.formattedAddress === 'string' || record.formattedAddress === null
        ? (record.formattedAddress as string | null)
        : null,
    latitude,
    longitude,
  };
}

export async function loadHomePlace(): Promise<PlaceRef | null> {
  try {
    const raw = await AsyncStorage.getItem(HOME_PLACE_STORAGE_KEY);
    if (!raw) return null;
    return parseHomePlace(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function saveHomePlace(place: PlaceRef | null): Promise<void> {
  if (!place) {
    await AsyncStorage.removeItem(HOME_PLACE_STORAGE_KEY);
    return;
  }
  await AsyncStorage.setItem(HOME_PLACE_STORAGE_KEY, JSON.stringify(place));
}
