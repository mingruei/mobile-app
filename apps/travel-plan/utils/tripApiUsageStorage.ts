import AsyncStorage from '@react-native-async-storage/async-storage';

import { getTripApiUsageScope } from './tripApiUsageScope';
import {
  formatUsd,
  openaiTokenCostUsd,
  TRIP_API_UNIT_USD,
} from './tripApiUsagePricing';

export const TRIP_API_USAGE_STORAGE_KEY = '@travel-plan/trip-api-usage/v1';

export type TripApiMeter =
  | 'openai_requests'
  | 'openai_input_tokens'
  | 'openai_output_tokens'
  | 'places_autocomplete'
  | 'places_text_search_ids'
  | 'places_details_essentials'
  | 'routes_compute_essentials'
  | 'aerodatabox_flight_lookup';

export type TripApiUsageBucket = {
  counts: Partial<Record<TripApiMeter, number>>;
  updatedAt: string;
};

export type TripApiUsageState = {
  byTripId: Record<string, TripApiUsageBucket>;
};

export type TripApiUsageLine = {
  meter: TripApiMeter;
  label: string;
  count: number;
  costUsd: number;
};

export type TripApiUsageSummary = {
  tripId: string;
  lines: TripApiUsageLine[];
  totalUsd: number;
  updatedAt: string | null;
};

const METER_LABELS: Record<TripApiMeter, string> = {
  openai_requests: 'OpenAI 請求',
  openai_input_tokens: 'OpenAI 輸入 tokens',
  openai_output_tokens: 'OpenAI 輸出 tokens',
  places_autocomplete: 'Places Autocomplete',
  places_text_search_ids: 'Places Text Search（IDs）',
  places_details_essentials: 'Place Details Essentials',
  routes_compute_essentials: 'Routes Compute Essentials',
  aerodatabox_flight_lookup: 'AeroDataBox 航班查詢',
};

const KNOWN_METERS = new Set<string>(Object.keys(METER_LABELS));

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseBucket(value: unknown): TripApiUsageBucket | null {
  const record = asRecord(value);
  if (!record) return null;
  const countsRaw = asRecord(record.counts) ?? {};
  const counts: Partial<Record<TripApiMeter, number>> = {};
  for (const [key, raw] of Object.entries(countsRaw)) {
    if (!KNOWN_METERS.has(key)) continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    counts[key as TripApiMeter] = Math.round(raw);
  }
  return {
    counts,
    updatedAt:
      typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  };
}

export function normalizeTripApiUsageState(value: unknown): TripApiUsageState {
  const record = asRecord(value);
  const byTripRaw = asRecord(record?.byTripId) ?? {};
  const byTripId: Record<string, TripApiUsageBucket> = {};
  for (const [tripId, bucket] of Object.entries(byTripRaw)) {
    const parsed = parseBucket(bucket);
    if (parsed) byTripId[tripId] = parsed;
  }
  return { byTripId };
}

export async function loadTripApiUsageState(): Promise<TripApiUsageState> {
  try {
    const raw = await AsyncStorage.getItem(TRIP_API_USAGE_STORAGE_KEY);
    if (!raw) return { byTripId: {} };
    return normalizeTripApiUsageState(JSON.parse(raw) as unknown);
  } catch {
    return { byTripId: {} };
  }
}

async function saveTripApiUsageState(state: TripApiUsageState): Promise<void> {
  await AsyncStorage.setItem(TRIP_API_USAGE_STORAGE_KEY, JSON.stringify(state));
}

export async function recordTripApiUsage(
  meter: TripApiMeter,
  amount = 1,
  tripId = getTripApiUsageScope(),
): Promise<void> {
  if (!tripId || !Number.isFinite(amount) || amount === 0) return;
  const delta = Math.round(amount);
  if (delta === 0) return;
  const state = await loadTripApiUsageState();
  const current = state.byTripId[tripId] ?? {
    counts: {},
    updatedAt: new Date().toISOString(),
  };
  current.counts[meter] = Math.max(0, (current.counts[meter] ?? 0) + delta);
  current.updatedAt = new Date().toISOString();
  state.byTripId[tripId] = current;
  await saveTripApiUsageState(state);
}

/** Fire-and-forget helper for call sites. */
export function trackTripApiUsage(meter: TripApiMeter, amount = 1): void {
  void recordTripApiUsage(meter, amount).catch(() => undefined);
}

export function summarizeTripApiUsage(
  tripId: string,
  bucket: TripApiUsageBucket | null | undefined,
): TripApiUsageSummary {
  const counts = bucket?.counts ?? {};
  const inputTokens = counts.openai_input_tokens ?? 0;
  const outputTokens = counts.openai_output_tokens ?? 0;
  const openaiRequests = counts.openai_requests ?? 0;

  const lines: TripApiUsageLine[] = [];

  if (openaiRequests > 0 || inputTokens > 0 || outputTokens > 0) {
    lines.push({
      meter: 'openai_requests',
      label: `${METER_LABELS.openai_requests}（入 ${inputTokens}／出 ${outputTokens} tokens）`,
      count: openaiRequests,
      costUsd: openaiTokenCostUsd(inputTokens, outputTokens),
    });
  }

  const ordered: Array<
    Exclude<TripApiMeter, 'openai_requests' | 'openai_input_tokens' | 'openai_output_tokens'>
  > = [
    'places_autocomplete',
    'places_text_search_ids',
    'places_details_essentials',
    'routes_compute_essentials',
    'aerodatabox_flight_lookup',
  ];

  for (const meter of ordered) {
    const count = counts[meter] ?? 0;
    if (count <= 0) continue;
    lines.push({
      meter,
      label: METER_LABELS[meter],
      count,
      costUsd: count * TRIP_API_UNIT_USD[meter],
    });
  }

  const totalUsd = lines.reduce((sum, line) => sum + line.costUsd, 0);
  return {
    tripId,
    lines,
    totalUsd,
    updatedAt: bucket?.updatedAt ?? null,
  };
}

export async function loadTripApiUsageSummary(tripId: string): Promise<TripApiUsageSummary> {
  const state = await loadTripApiUsageState();
  return summarizeTripApiUsage(tripId, state.byTripId[tripId] ?? null);
}

export function formatTripApiUsageLine(line: TripApiUsageLine): string {
  return `${line.label} × ${line.count} · ${formatUsd(line.costUsd)}`;
}

export { formatUsd };
