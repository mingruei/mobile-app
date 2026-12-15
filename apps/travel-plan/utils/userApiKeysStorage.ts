import AsyncStorage from '@react-native-async-storage/async-storage';

export const USER_API_KEYS_STORAGE_KEY = '@travel-plan/user-api-keys/v1';

export type UserApiKeys = {
  googleMaps: string;
  aeroDataBox: string;
  /** OpenAI key (reserved for future itinerary planning). */
  openAi: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
};

export const EMPTY_USER_API_KEYS: UserApiKeys = {
  googleMaps: '',
  aeroDataBox: '',
  openAi: '',
  supabaseUrl: '',
  supabaseAnonKey: '',
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asKey(value: unknown): string {
  if (typeof value !== 'string') return '';
  // Strip whitespace/newlines/zero-width chars and accidental quotes from Console paste.
  return value
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\s+/g, '');
}

/** Google Maps Platform keys look like AIza… (~39 chars). OpenAI keys are sk-… / sk-proj-…. */
export function looksLikeGoogleMapsApiKey(value: string): boolean {
  const key = asKey(value);
  if (!key) return false;
  if (/^sk-/i.test(key) || /^sk-proj-/i.test(key)) return false;
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(key);
}

export function describeGoogleMapsApiKeyProblem(value: string): string | null {
  const key = asKey(value);
  if (!key) return null;
  if (/^sk-proj-/i.test(key) || /^sk-/i.test(key)) {
    return '這是 OpenAI Key（sk-…），不是 Google Key。請到 Google Cloud Console 複製 AIza… 開頭的金鑰。';
  }
  if (!looksLikeGoogleMapsApiKey(key)) {
    return '不像 Google Maps API Key（應為 AIza… 開頭）。請確認貼到正確欄位。';
  }
  return null;
}

export function normalizeUserApiKeys(value: unknown): UserApiKeys {
  const record = asRecord(value);
  if (!record) return { ...EMPTY_USER_API_KEYS };
  return {
    googleMaps: asKey(record.googleMaps),
    aeroDataBox: asKey(record.aeroDataBox),
    openAi: asKey(record.openAi),
    supabaseUrl: asKey(record.supabaseUrl),
    supabaseAnonKey: asKey(record.supabaseAnonKey),
  };
}

export async function loadUserApiKeys(): Promise<UserApiKeys> {
  try {
    const raw = await AsyncStorage.getItem(USER_API_KEYS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_USER_API_KEYS };
    return normalizeUserApiKeys(JSON.parse(raw) as unknown);
  } catch {
    return { ...EMPTY_USER_API_KEYS };
  }
}

export async function saveUserApiKeys(keys: UserApiKeys): Promise<UserApiKeys> {
  const normalized = normalizeUserApiKeys(keys);
  await AsyncStorage.setItem(USER_API_KEYS_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}
