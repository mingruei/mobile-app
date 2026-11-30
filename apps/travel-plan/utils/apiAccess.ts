import Constants from 'expo-constants';

import {
  DEFAULT_API_ACCESS,
  loadApiAccessState,
  saveApiAccessState,
  type ApiAccessState,
} from './apiAccessStorage';
import {
  EMPTY_USER_API_KEYS,
  loadUserApiKeys,
  saveUserApiKeys,
  type UserApiKeys,
} from './userApiKeysStorage';

export type ApiKeyKind = 'googleMaps' | 'aeroDataBox' | 'openAi';
export type ApiKeySource = 'user' | 'builtin' | 'none';

export type ApiKeyStatus = {
  source: ApiKeySource;
  configured: boolean;
};

export type SupabaseAccessStatus = {
  source: ApiKeySource;
  configured: boolean;
  url: string | null;
  anonKey: string | null;
  /** Toggle is on but baked-in env/extra keys are missing. */
  missingBuiltinCredentials?: boolean;
};

export type ApiAccessSnapshot = {
  userKeys: UserApiKeys;
  builtInAccessEnabled: boolean;
  googleMaps: ApiKeyStatus;
  aeroDataBox: ApiKeyStatus;
  openAi: ApiKeyStatus;
  supabase: SupabaseAccessStatus;
};

type MemoryState = {
  hydrated: boolean;
  userKeys: UserApiKeys;
  access: ApiAccessState;
};

const memory: MemoryState = {
  hydrated: false,
  userKeys: { ...EMPTY_USER_API_KEYS },
  access: { ...DEFAULT_API_ACCESS },
};

type BuiltinExtra = {
  supabaseUrl?: string | null;
  supabaseAnonKey?: string | null;
  googlePlacesApiKey?: string | null;
  aeroDataBoxRapidApiKey?: string | null;
};

function envKey(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

function extraBuiltin(): BuiltinExtra {
  const extra = (Constants.expoConfig?.extra ?? {}) as BuiltinExtra;
  return extra;
}

function pickNonEmpty(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const trimmed = value?.trim() ?? '';
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function builtinEnvFor(kind: ApiKeyKind): string | null {
  const extra = extraBuiltin();
  switch (kind) {
    case 'googleMaps':
      return pickNonEmpty(envKey('EXPO_PUBLIC_GOOGLE_PLACES_API_KEY'), extra.googlePlacesApiKey);
    case 'aeroDataBox':
      return pickNonEmpty(
        envKey('EXPO_PUBLIC_AERODATABOX_RAPIDAPI_KEY'),
        envKey('EXPO_PUBLIC_RAPIDAPI_KEY'),
        extra.aeroDataBoxRapidApiKey,
      );
    case 'openAi':
      return envKey('EXPO_PUBLIC_OPENAI_API_KEY');
    default:
      return null;
  }
}

function userKeyFor(kind: ApiKeyKind): string | null {
  const value = memory.userKeys[kind]?.trim() ?? '';
  return value.length > 0 ? value : null;
}

export function resolveApiKey(kind: ApiKeyKind): string | null {
  const user = userKeyFor(kind);
  if (user) return user;
  if (memory.access.builtInAccessEnabled) {
    return builtinEnvFor(kind);
  }
  return null;
}

/** Safe debug label (length + last 4) — never returns the full secret. */
export function describeResolvedApiKey(kind: ApiKeyKind): string {
  const key = resolveApiKey(kind);
  const status = getApiKeyStatus(kind);
  if (!key) {
    return status.source === 'none' ? '目前無可用 Key' : '目前無可用 Key（來源異常）';
  }
  const source =
    status.source === 'user' ? '自備' : status.source === 'builtin' ? '內建' : '未知';
  const tail = key.length >= 4 ? key.slice(-4) : key;
  return `目前使用：${source}（長度 ${key.length}，尾碼 …${tail}）`;
}

export function getApiKeyStatus(kind: ApiKeyKind): ApiKeyStatus {
  if (userKeyFor(kind)) {
    return { source: 'user', configured: true };
  }
  if (memory.access.builtInAccessEnabled && builtinEnvFor(kind)) {
    return { source: 'builtin', configured: true };
  }
  return { source: 'none', configured: false };
}

function builtinSupabase(): { url: string; anonKey: string } | null {
  const extra = extraBuiltin();
  const url = pickNonEmpty(envKey('EXPO_PUBLIC_SUPABASE_URL'), extra.supabaseUrl);
  const anonKey = pickNonEmpty(envKey('EXPO_PUBLIC_SUPABASE_ANON_KEY'), extra.supabaseAnonKey);
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

function userSupabase(): { url: string; anonKey: string } | null {
  const url = memory.userKeys.supabaseUrl?.trim() ?? '';
  const anonKey = memory.userKeys.supabaseAnonKey?.trim() ?? '';
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

/** Prefer user Supabase project; else built-in when enabled. */
export function resolveSupabaseConfig(): SupabaseAccessStatus {
  const user = userSupabase();
  if (user) {
    return {
      source: 'user',
      configured: true,
      url: user.url,
      anonKey: user.anonKey,
    };
  }
  if (memory.access.builtInAccessEnabled) {
    const builtin = builtinSupabase();
    if (builtin) {
      return {
        source: 'builtin',
        configured: true,
        url: builtin.url,
        anonKey: builtin.anonKey,
      };
    }
    return {
      source: 'none',
      configured: false,
      url: null,
      anonKey: null,
      missingBuiltinCredentials: true,
    };
  }
  return { source: 'none', configured: false, url: null, anonKey: null };
}

export function describeSupabaseAccessError(config = resolveSupabaseConfig()): string {
  if (config.configured) {
    return '系統雲端已設定';
  }
  if (config.missingBuiltinCredentials || memory.access.builtInAccessEnabled) {
    return '已開啟「暫時啟用內建 Key」，但此建置未包含 Supabase 內建憑證。請用含 .env 的環境重新 prebuild／Archive（需 EXPO_PUBLIC_SUPABASE_URL 與 EXPO_PUBLIC_SUPABASE_ANON_KEY）。';
  }
  return '尚未啟用系統雲端（請到設定開啟「暫時啟用內建 Key」）';
}

export function getApiAccessSnapshot(): ApiAccessSnapshot {
  return {
    userKeys: { ...memory.userKeys },
    builtInAccessEnabled: memory.access.builtInAccessEnabled,
    googleMaps: getApiKeyStatus('googleMaps'),
    aeroDataBox: getApiKeyStatus('aeroDataBox'),
    openAi: getApiKeyStatus('openAi'),
    supabase: resolveSupabaseConfig(),
  };
}

export function isApiAccessHydrated(): boolean {
  return memory.hydrated;
}

export async function hydrateApiAccess(): Promise<ApiAccessSnapshot> {
  const [userKeys, access] = await Promise.all([loadUserApiKeys(), loadApiAccessState()]);
  memory.userKeys = userKeys;
  memory.access = access;
  memory.hydrated = true;
  return getApiAccessSnapshot();
}

export async function updateUserApiKeys(
  keys: UserApiKeys,
): Promise<ApiAccessSnapshot> {
  const saved = await saveUserApiKeys(keys);
  memory.userKeys = saved;
  memory.hydrated = true;
  return getApiAccessSnapshot();
}

export async function updateBuiltInAccessEnabled(
  enabled: boolean,
): Promise<ApiAccessSnapshot> {
  const saved = await saveApiAccessState({ builtInAccessEnabled: enabled });
  memory.access = saved;
  memory.hydrated = true;
  return getApiAccessSnapshot();
}

/** Test helper — reset in-memory cache. */
export function resetApiAccessMemoryForTests(): void {
  memory.hydrated = false;
  memory.userKeys = { ...EMPTY_USER_API_KEYS };
  memory.access = { ...DEFAULT_API_ACCESS };
}

export function apiKeySourceLabel(source: ApiKeySource): string {
  switch (source) {
    case 'user':
      return '使用你自填的資源';
    case 'builtin':
      return '使用 App 內建資源';
    default:
      return '尚未設定';
  }
}
