import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { resolveSupabaseConfig } from './apiAccess';

type CachedClient = {
  url: string;
  anonKey: string;
  client: SupabaseClient;
};

let cached: CachedClient | null = null;

/** Drop cached client (call after URL/key changes). */
export function resetSupabaseClient(): void {
  cached = null;
}

export function resetSupabaseClientForTests(): void {
  resetSupabaseClient();
}

/**
 * Supabase client for the active user/builtin project.
 * Returns null when URL + anon key are not configured.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const config = resolveSupabaseConfig();
  if (!config.configured || !config.url || !config.anonKey) {
    return null;
  }
  if (cached && cached.url === config.url && cached.anonKey === config.anonKey) {
    return cached.client;
  }
  const client = createClient(config.url, config.anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  cached = { url: config.url, anonKey: config.anonKey, client };
  return client;
}

/** Ensure we have a signed-in user (anonymous is enough for BYOK / shared project). */
export async function ensureSupabaseSession(): Promise<{ userId: string }> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('尚未設定 Supabase（請到設定自填專案，或啟用內建資源）');
  }
  const existing = await client.auth.getSession();
  const sessionUserId = existing.data.session?.user?.id;
  if (sessionUserId) {
    return { userId: sessionUserId };
  }
  const { data, error } = await client.auth.signInAnonymously();
  if (error) {
    const detail = error.message?.trim() || 'unknown error';
    const hint =
      /anonymous|disabled|not enabled/i.test(detail)
        ? '請到 Supabase Dashboard → Authentication → Providers → Anonymous → Enable，並 Save。'
        : '請確認 EXPO_PUBLIC_SUPABASE_URL／ANON_KEY 正確，且專案已啟用 Anonymous sign-ins。';
    throw new Error(`Supabase 匿名登入失敗：${detail}（${hint}）`);
  }
  const userId = data.user?.id;
  if (!userId) {
    throw new Error('Supabase 未回傳使用者');
  }
  return { userId };
}
