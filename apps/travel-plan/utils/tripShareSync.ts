import type { Trip } from '../types/trip';
import {
  describeSupabaseAccessError,
  hydrateApiAccess,
  resolveSupabaseConfig,
} from './apiAccess';
import { parseDateOnlyString } from './formatTime';
import { isShareCloudSyncEnabled } from './shareCloudSyncSettings';
import { ensureSupabaseSession, getSupabaseClient } from './supabaseClient';
import {
  buildTripSharePayload,
  checksumTripSharePayload,
} from './tripShareChecksum';
import { parseTripShareChecksumFromInput } from './tripShareLink';
import { buildTripMergeDiffs, type TripMergeDiffItem } from './tripMergeDiff';
import { parseTrips } from './tripStorage';

/** Default share lifetime before checksum downloads stop working. */
export const TRIP_SHARE_TTL_HOURS = 72;

export type TripShareUploadResult = {
  checksum: string;
  tripId: string;
  uploaderId: string;
  expiredDt: string;
};

export type TripShareUploadOptions = {
  /** Reuse an existing share checksum so the link stays stable across edits. */
  stableChecksum?: string | null;
  /** When true (or settings on), expire at end of trip endDate instead of +72h. */
  cloudSync?: boolean;
  /**
   * When true, publish the provided local trip even if a cloud copy already exists.
   * Explicit「立即同步」and post-merge upload set this. Re-sharing an existing
   * checksum must leave this unset so a stale local copy cannot clobber cloud.
   */
  publishLocalPayload?: boolean;
};

export function isMissingTripShareError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.includes('找不到此分享碼');
}

export function computeTripShareExpiredDt(
  from: Date = new Date(),
  ttlHours: number = TRIP_SHARE_TTL_HOURS,
): string {
  return new Date(from.getTime() + ttlHours * 60 * 60 * 1000).toISOString();
}

/** Hours (ceil) from now until local end-of-day on trip.endDate; min 1. */
export function computeTripShareTtlHoursUntilTripEnd(
  trip: Pick<Trip, 'endDate'>,
  from: Date = new Date(),
): number | null {
  const end = parseDateOnlyString(trip.endDate);
  if (!end) return null;
  end.setHours(23, 59, 59, 999);
  const ms = end.getTime() - from.getTime();
  if (ms <= 0) return null;
  return Math.max(1, Math.ceil(ms / (60 * 60 * 1000)));
}

export function resolveTripShareTtlHours(
  trip: Pick<Trip, 'endDate'>,
  cloudSync: boolean,
  from: Date = new Date(),
): number {
  if (cloudSync) {
    const untilEnd = computeTripShareTtlHoursUntilTripEnd(trip, from);
    if (untilEnd != null) return untilEnd;
  }
  return TRIP_SHARE_TTL_HOURS;
}

export function withShareRemoteId(trip: Trip, checksum: string): Trip {
  const updatedAt = trip.syncMeta?.updatedAt || trip.updatedAt;
  return {
    ...trip,
    syncMeta: {
      updatedAt,
      remoteId: checksum,
    },
  };
}

async function requireSystemSupabase() {
  if (!resolveSupabaseConfig().configured) {
    await hydrateApiAccess();
  }
  const config = resolveSupabaseConfig();
  if (!config.configured) {
    throw new Error(describeSupabaseAccessError(config));
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('無法連線系統雲端');
  }
  return client;
}

/** RPC may return jsonb object or a one-row table array. */
function unwrapRpcRow(data: unknown): Record<string, unknown> | null {
  if (data == null) return null;
  if (Array.isArray(data)) {
    const first = data[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
  }
  if (typeof data === 'object') {
    return data as Record<string, unknown>;
  }
  return null;
}

function parseSharedTripPayload(payload: unknown, checksum: string): Trip {
  const trips = parseTrips(JSON.stringify([payload]));
  const trip = trips[0];
  if (!trip) {
    throw new Error('分享內容無法解析為行程');
  }
  return withShareRemoteId(trip, checksum);
}

async function publishTripSharePayload(args: {
  checksum: string;
  tripId: string;
  payload: unknown;
  ttlHours: number;
}): Promise<TripShareUploadResult> {
  const client = await requireSystemSupabase();
  const { userId } = await ensureSupabaseSession();
  const { data, error } = await client.rpc('publish_trip_share', {
    p_checksum: args.checksum,
    p_trip_id: args.tripId,
    p_payload: args.payload,
    p_ttl_hours: args.ttlHours,
  });
  if (error) {
    const hint = /ambiguous/i.test(error.message)
      ? '（請在系統 Supabase 重新執行 travel_plan_trip_shares.sql）'
      : '';
    throw new Error(`上傳失敗：${error.message}${hint}`);
  }

  const row = unwrapRpcRow(data);
  const expiredDt =
    typeof row?.expired_dt === 'string'
      ? row.expired_dt
      : computeTripShareExpiredDt(new Date(), args.ttlHours);

  return {
    checksum: args.checksum,
    tripId: args.tripId,
    uploaderId: typeof row?.uploader_id === 'string' ? row.uploader_id : userId,
    expiredDt,
  };
}

/**
 * Upload / re-share one trip JSON.
 * With cloud sync, TTL runs until trip endDate EOD; stableChecksum keeps the link.
 * Re-sharing an existing checksum refreshes TTL from the cloud copy unless
 * `publishLocalPayload` is set (explicit sync / merge).
 */
export async function uploadTripShare(
  trip: Trip,
  options?: TripShareUploadOptions,
): Promise<TripShareUploadResult> {
  const cloudSync = options?.cloudSync ?? isShareCloudSyncEnabled();
  const payload = buildTripSharePayload(trip);
  const contentChecksum = await checksumTripSharePayload(payload);
  const stable = options?.stableChecksum?.trim() || trip.syncMeta?.remoteId?.trim() || '';
  const checksum =
    cloudSync && stable.length === 64
      ? stable.toLowerCase()
      : contentChecksum;
  const ttlHours = resolveTripShareTtlHours(trip, cloudSync);
  const refreshExistingOnly =
    cloudSync && stable.length === 64 && options?.publishLocalPayload !== true;

  if (refreshExistingOnly) {
    try {
      const existing = await downloadTripShareDetails(checksum);
      return await publishTripSharePayload({
        checksum,
        tripId: existing.trip.id,
        payload: existing.payload,
        ttlHours,
      });
    } catch (error) {
      if (!isMissingTripShareError(error)) {
        throw error;
      }
      // Share expired or was removed: restore from this device's copy.
    }
  }

  return publishTripSharePayload({
    checksum,
    tripId: trip.id,
    payload,
    ttlHours,
  });
}

export type TripShareRemoteSource = 'this_device' | 'other_device' | 'unknown';

export type DownloadedTripShare = {
  trip: Trip;
  checksum: string;
  uploaderId: string | null;
  /** Whether the last cloud upload used this device's anonymous session. */
  remoteSource: TripShareRemoteSource;
  createdAt: string | null;
  expiredDt: string | null;
  /** Raw cloud JSON so a TTL refresh can republish without rewriting parsed defaults. */
  payload: unknown;
};

export function classifyTripShareRemoteSource(
  uploaderId: string | null | undefined,
  currentUserId: string | null | undefined,
): TripShareRemoteSource {
  const uploader = uploaderId?.trim() || '';
  const current = currentUserId?.trim() || '';
  if (!uploader || !current) return 'unknown';
  return uploader === current ? 'this_device' : 'other_device';
}

export function tripShareRemoteSourceLabel(source: TripShareRemoteSource): string {
  switch (source) {
    case 'this_device':
      return '此裝置上傳';
    case 'other_device':
      return '其他裝置上傳';
    default:
      return '上傳來源不明';
  }
}

/** Download share payload + uploader meta (for merge / device attribution). */
export async function downloadTripShareDetails(
  checksumInput: string,
): Promise<DownloadedTripShare> {
  await requireSystemSupabase();
  const checksum = parseTripShareChecksumFromInput(checksumInput);
  if (!checksum) {
    throw new Error('分享碼格式不正確（請貼 Checksum 或 triplo://share 連結）');
  }

  const session = await ensureSupabaseSession().catch(() => null);
  const client = getSupabaseClient();
  if (!client) throw new Error('無法連線系統雲端');

  const { data, error } = await client.rpc('fetch_trip_share', {
    p_checksum: checksum,
  });
  if (error) {
    const hint = /ambiguous/i.test(error.message)
      ? '（請在系統 Supabase 重新執行 travel_plan_trip_shares.sql）'
      : '';
    throw new Error(`下載失敗：${error.message}${hint}`);
  }
  const row = unwrapRpcRow(data);
  if (!row?.payload) {
    throw new Error('找不到此分享碼（可能已過期或不存在）');
  }

  // Prefer canonical verify (sorted keys). Live-sync updates keep a stable
  // checksum while payload changes — accept parseable payload either way.
  const actual = await checksumTripSharePayload(row.payload);
  let trip: Trip;
  try {
    trip = parseSharedTripPayload(row.payload, checksum);
  } catch (parseError) {
    if (actual !== checksum) {
      throw new Error('Checksum 驗證失敗，且分享內容無法解析為行程');
    }
    throw parseError;
  }

  const uploaderId =
    typeof row.uploader_id === 'string' && row.uploader_id.trim()
      ? row.uploader_id.trim()
      : null;

  return {
    trip,
    checksum,
    uploaderId,
    remoteSource: classifyTripShareRemoteSource(uploaderId, session?.userId),
    createdAt: typeof row.created_at === 'string' ? row.created_at : null,
    expiredDt: typeof row.expired_dt === 'string' ? row.expired_dt : null,
    payload: row.payload,
  };
}

/** Download a shared trip by checksum or deep link; stamps syncMeta.remoteId. */
export async function downloadTripShare(checksumInput: string): Promise<Trip> {
  const details = await downloadTripShareDetails(checksumInput);
  return details.trip;
}

export type SharedTripSyncOk = {
  status: 'ok';
  trip: Trip;
  /** True when local was rewritten (e.g. stamped remoteId only). */
  changed: boolean;
};

export type SharedTripSyncNeedsResolve = {
  status: 'needs_resolve';
  local: Trip;
  remote: Trip;
  diffs: TripMergeDiffItem[];
  mode: 'pull' | 'push';
  /** Who last uploaded the cloud copy (this anonymous session vs another). */
  remoteSource: TripShareRemoteSource;
};

export type SharedTripSyncResult = SharedTripSyncOk | SharedTripSyncNeedsResolve;

export type SharedTripCloudUpdateNotice = {
  tripId: string;
  title: string;
  diffCount: number;
  remoteSource: TripShareRemoteSource;
};

/**
 * Launch-time read-only check: trips whose cloud copy was uploaded by another
 * device and differs from local. Does not merge or open resolve UI.
 */
export async function findSharedTripsWithCloudUpdates(
  trips: readonly Trip[],
): Promise<SharedTripCloudUpdateNotice[]> {
  if (!isShareCloudSyncEnabled()) return [];

  const notices: SharedTripCloudUpdateNotice[] = [];
  for (const trip of trips) {
    const checksum = trip.syncMeta?.remoteId?.trim();
    if (!checksum) continue;
    try {
      const details = await downloadTripShareDetails(checksum);
      if (details.remoteSource !== 'other_device') continue;
      const stampedLocal = withShareRemoteId(trip, checksum);
      const stampedRemote = withShareRemoteId(details.trip, checksum);
      const diffs = buildTripMergeDiffs(stampedLocal, stampedRemote);
      if (diffs.length === 0) continue;
      notices.push({
        tripId: trip.id,
        title: trip.title.trim() || '未命名行程',
        diffCount: diffs.length,
        remoteSource: details.remoteSource,
      });
    } catch {
      // Offline / missing share: skip.
    }
  }
  return notices;
}

/**
 * Explicit sync (立即同步): if cloud differs, ask user to resolve; else upload local.
 */
export async function mergeAndPushSharedTrip(
  local: Trip,
): Promise<SharedTripSyncResult> {
  const checksum = local.syncMeta?.remoteId?.trim();
  if (!checksum || !isShareCloudSyncEnabled()) {
    return { status: 'ok', trip: local, changed: false };
  }

  const stampedLocal = withShareRemoteId(local, checksum);

  try {
    const details = await downloadTripShareDetails(checksum);
    const stampedRemote = withShareRemoteId(details.trip, checksum);

    // Same device owns the cloud copy → no compare; upload local as the new latest.
    if (details.remoteSource === 'this_device') {
      await uploadTripShare(stampedLocal, {
        stableChecksum: checksum,
        cloudSync: true,
        publishLocalPayload: true,
      });
      return { status: 'ok', trip: stampedLocal, changed: false };
    }

    const diffs = buildTripMergeDiffs(stampedLocal, stampedRemote);
    if (diffs.length > 0) {
      return {
        status: 'needs_resolve',
        local: stampedLocal,
        remote: stampedRemote,
        diffs,
        mode: 'push',
        remoteSource: details.remoteSource,
      };
    }
  } catch (error) {
    // Recreate only when the share is gone. A failed download must not
    // overwrite a newer cloud copy with this device's local trip.
    if (!isMissingTripShareError(error)) {
      throw error;
    }
  }

  await uploadTripShare(stampedLocal, {
    stableChecksum: checksum,
    cloudSync: true,
    publishLocalPayload: true,
  });
  return { status: 'ok', trip: stampedLocal, changed: false };
}

/** After user resolves diffs: optionally upload when mode is push. */
export async function applyResolvedSharedTrip(
  merged: Trip,
  mode: 'pull' | 'push',
): Promise<Trip> {
  const checksum = merged.syncMeta?.remoteId?.trim();
  const stamped = checksum ? withShareRemoteId(merged, checksum) : merged;
  if (mode === 'push' && checksum && isShareCloudSyncEnabled()) {
    await uploadTripShare(stamped, {
      stableChecksum: checksum,
      cloudSync: true,
      publishLocalPayload: true,
    });
  }
  return stamped;
}
