import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_ACCESS_STORAGE_KEY = '@travel-plan/api-access/v1';

export type ApiAccessState = {
  /**
   * Temporary stand-in for Store subscription.
   * When true, env EXPO_PUBLIC_* keys may be used as built-in keys.
   */
  builtInAccessEnabled: boolean;
};

export const DEFAULT_API_ACCESS: ApiAccessState = {
  builtInAccessEnabled: false,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function normalizeApiAccessState(value: unknown): ApiAccessState {
  const record = asRecord(value);
  return {
    builtInAccessEnabled: record?.builtInAccessEnabled === true,
  };
}

export async function loadApiAccessState(): Promise<ApiAccessState> {
  try {
    const raw = await AsyncStorage.getItem(API_ACCESS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_API_ACCESS };
    return normalizeApiAccessState(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_API_ACCESS };
  }
}

export async function saveApiAccessState(
  state: ApiAccessState,
): Promise<ApiAccessState> {
  const normalized = normalizeApiAccessState(state);
  await AsyncStorage.setItem(API_ACCESS_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}
