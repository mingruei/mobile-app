import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getApiKeyStatus,
  hydrateApiAccess,
  resetApiAccessMemoryForTests,
  resolveApiKey,
  resolveSupabaseConfig,
  updateBuiltInAccessEnabled,
  updateUserApiKeys,
} from '../apiAccess';

describe('apiAccess key resolution', () => {
  const originalGoogle = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
  const originalAero = process.env.EXPO_PUBLIC_AERODATABOX_RAPIDAPI_KEY;
  const originalOpenAi = process.env.EXPO_PUBLIC_OPENAI_API_KEY;
  const originalSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalSupabaseAnon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(async () => {
    resetApiAccessMemoryForTests();
    await AsyncStorage.clear();
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = 'env-google';
    process.env.EXPO_PUBLIC_AERODATABOX_RAPIDAPI_KEY = 'env-aero';
    process.env.EXPO_PUBLIC_OPENAI_API_KEY = 'env-openai';
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://builtin.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'env-supabase-anon';
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = originalGoogle;
    process.env.EXPO_PUBLIC_AERODATABOX_RAPIDAPI_KEY = originalAero;
    process.env.EXPO_PUBLIC_OPENAI_API_KEY = originalOpenAi;
    process.env.EXPO_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = originalSupabaseAnon;
  });

  it('returns null when no user key and built-in access off', async () => {
    await hydrateApiAccess();
    expect(resolveApiKey('googleMaps')).toBeNull();
    expect(getApiKeyStatus('googleMaps').source).toBe('none');
    expect(resolveSupabaseConfig().configured).toBe(false);
  });

  it('uses env key when built-in access is enabled', async () => {
    await updateBuiltInAccessEnabled(true);
    expect(resolveApiKey('googleMaps')).toBe('env-google');
    expect(getApiKeyStatus('aeroDataBox')).toEqual({
      source: 'builtin',
      configured: true,
    });
    expect(resolveSupabaseConfig()).toEqual({
      source: 'builtin',
      configured: true,
      url: 'https://builtin.supabase.co',
      anonKey: 'env-supabase-anon',
    });
  });

  it('flags missing baked-in supabase credentials when toggle is on', async () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    await updateBuiltInAccessEnabled(true);
    expect(resolveSupabaseConfig()).toEqual({
      source: 'none',
      configured: false,
      url: null,
      anonKey: null,
      missingBuiltinCredentials: true,
    });
  });

  it('prefers user key over built-in env key', async () => {
    await updateBuiltInAccessEnabled(true);
    await updateUserApiKeys({
      googleMaps: 'user-google',
      aeroDataBox: '',
      openAi: '',
      supabaseUrl: 'https://mine.supabase.co',
      supabaseAnonKey: 'user-anon',
    });
    expect(resolveApiKey('googleMaps')).toBe('user-google');
    expect(getApiKeyStatus('googleMaps').source).toBe('user');
    expect(resolveApiKey('openAi')).toBe('env-openai');
    expect(resolveSupabaseConfig()).toEqual({
      source: 'user',
      configured: true,
      url: 'https://mine.supabase.co',
      anonKey: 'user-anon',
    });
  });
});
