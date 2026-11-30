import type { Trip } from '../types/trip';
import { resolveSupabaseConfig } from './apiAccess';
import { parseTrips, serializeTrips } from './tripStorage';
import { ensureSupabaseSession, getSupabaseClient } from './supabaseClient';

export type TravelPlanTripRow = {
  id: string;
  user_id: string;
  payload: unknown;
  updated_at: string;
  deleted_at: string | null;
};

export type TripSyncResult = {
  trips: Trip[];
  pushed: number;
  pulled: number;
  source: 'user' | 'builtin';
};

function tripUpdatedAtMs(trip: Trip): number {
  const raw = trip.syncMeta?.updatedAt || trip.updatedAt;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

/** Last-write-wins merge by trip id using syncMeta.updatedAt. */
export function mergeTripsForSync(local: Trip[], remote: Trip[]): Trip[] {
  const byId = new Map<string, Trip>();
  for (const trip of [...local, ...remote]) {
    if (!trip?.id) continue;
    const existing = byId.get(trip.id);
    if (!existing || tripUpdatedAtMs(trip) >= tripUpdatedAtMs(existing)) {
      byId.set(trip.id, trip);
    }
  }
  return [...byId.values()].sort((a, b) => tripUpdatedAtMs(b) - tripUpdatedAtMs(a));
}

function rowToTrip(row: TravelPlanTripRow): Trip | null {
  if (row.deleted_at) return null;
  try {
    const parsed = parseTrips(JSON.stringify([row.payload]));
    return parsed[0] ?? null;
  } catch {
    return null;
  }
}

function tripToRow(trip: Trip, userId: string): TravelPlanTripRow {
  const updatedAt = trip.syncMeta?.updatedAt || trip.updatedAt || new Date().toISOString();
  return {
    id: trip.id,
    user_id: userId,
    payload: JSON.parse(serializeTrips([trip]))[0],
    updated_at: updatedAt,
    deleted_at: null,
  };
}

async function pullRemoteTrips(userId: string): Promise<Trip[]> {
  const client = getSupabaseClient();
  if (!client) throw new Error('尚未設定 Supabase');
  const { data, error } = await client
    .from('travel_plan_trips')
    .select('id,user_id,payload,updated_at,deleted_at')
    .eq('user_id', userId)
    .is('deleted_at', null);
  if (error) {
    throw new Error(formatTripSyncTableError('拉取行程失敗', error.message));
  }
  const trips: Trip[] = [];
  for (const row of (data ?? []) as TravelPlanTripRow[]) {
    const trip = rowToTrip(row);
    if (trip) trips.push(trip);
  }
  return trips;
}

async function pushTrips(userId: string, trips: Trip[]): Promise<number> {
  const client = getSupabaseClient();
  if (!client) throw new Error('尚未設定 Supabase');
  if (trips.length === 0) return 0;
  const rows = trips.map((trip) => tripToRow(trip, userId));
  const { error } = await client.from('travel_plan_trips').upsert(rows, {
    onConflict: 'user_id,id',
  });
  if (error) {
    throw new Error(formatTripSyncTableError('上傳行程失敗', error.message));
  }
  return rows.length;
}

/** Mark a trip deleted remotely (soft delete). */
export async function markTripDeletedRemote(tripId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { userId } = await ensureSupabaseSession();
  const now = new Date().toISOString();
  const { error } = await client.from('travel_plan_trips').upsert(
    {
      id: tripId,
      user_id: userId,
      payload: {},
      updated_at: now,
      deleted_at: now,
    },
    { onConflict: 'user_id,id' },
  );
  if (error) {
    throw new Error(formatTripSyncTableError('同步刪除失敗', error.message));
  }
}

function formatTripSyncTableError(prefix: string, message: string): string {
  if (/travel_plan_trips|schema cache|does not exist|not find the table/i.test(message)) {
    return `${prefix}：雲端尚未建立 travel_plan_trips 資料表。請到系統 Supabase → SQL Editor 執行 apps/travel-plan/supabase/travel_plan_trips.sql 後再試。`;
  }
  return `${prefix}：${message}`;
}

/**
 * Pull remote trips, merge with local (last-write-wins), push merged set back.
 */
export async function syncTripsWithSupabase(localTrips: Trip[]): Promise<TripSyncResult> {
  const config = resolveSupabaseConfig();
  if (!config.configured || config.source === 'none') {
    throw new Error('尚未設定 Supabase（請到設定自填專案，或啟用內建資源）');
  }
  const { userId } = await ensureSupabaseSession();
  const remote = await pullRemoteTrips(userId);
  const merged = mergeTripsForSync(localTrips, remote);
  const pushed = await pushTrips(userId, merged);
  return {
    trips: merged,
    pushed,
    pulled: remote.length,
    source: config.source === 'builtin' ? 'builtin' : 'user',
  };
}
