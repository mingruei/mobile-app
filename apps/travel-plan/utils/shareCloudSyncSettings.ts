import AsyncStorage from '@react-native-async-storage/async-storage';

export const SHARE_CLOUD_SYNC_STORAGE_KEY = '@travel-plan/share-cloud-sync/v1';

export type ShareCloudSyncState = {
  /** Independent of「暫時啟用內建 Key」; controls live share sync behaviour. */
  enabled: boolean;
};

export const DEFAULT_SHARE_CLOUD_SYNC: ShareCloudSyncState = {
  enabled: false,
};

let memory: ShareCloudSyncState = { ...DEFAULT_SHARE_CLOUD_SYNC };
let hydrated = false;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function normalizeShareCloudSyncState(value: unknown): ShareCloudSyncState {
  const record = asRecord(value);
  return {
    enabled: record?.enabled === true,
  };
}

export async function hydrateShareCloudSyncSettings(): Promise<ShareCloudSyncState> {
  try {
    const raw = await AsyncStorage.getItem(SHARE_CLOUD_SYNC_STORAGE_KEY);
    memory = raw
      ? normalizeShareCloudSyncState(JSON.parse(raw) as unknown)
      : { ...DEFAULT_SHARE_CLOUD_SYNC };
  } catch {
    memory = { ...DEFAULT_SHARE_CLOUD_SYNC };
  }
  hydrated = true;
  return { ...memory };
}

export function isShareCloudSyncEnabled(): boolean {
  return memory.enabled === true;
}

export async function loadShareCloudSyncEnabled(): Promise<boolean> {
  if (!hydrated) {
    await hydrateShareCloudSyncSettings();
  }
  return memory.enabled;
}

export async function setShareCloudSyncEnabled(
  enabled: boolean,
): Promise<ShareCloudSyncState> {
  memory = { enabled: enabled === true };
  hydrated = true;
  await AsyncStorage.setItem(SHARE_CLOUD_SYNC_STORAGE_KEY, JSON.stringify(memory));
  return { ...memory };
}
