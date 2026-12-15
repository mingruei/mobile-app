import { File, Paths } from 'expo-file-system';

import {
  EMPTY_ROUTE_PROGRESS_ENTRY,
  ROUTE_PROGRESS_FIELDS,
  type RouteProgressEntry,
  type RouteProgressMap,
} from '../types/routeProgress';

const PROGRESS_FILE_NAME = 'route-progress-v1.json';

function getProgressFile(): File {
  return new File(Paths.document, PROGRESS_FILE_NAME);
}

function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function normalizeEntry(value: unknown): RouteProgressEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const updatedAtRaw =
    raw.updatedAt && typeof raw.updatedAt === 'object' && !Array.isArray(raw.updatedAt)
      ? (raw.updatedAt as Record<string, unknown>)
      : {};

  // Legacy three-kind progress collapses into one collected flag.
  const collected = Boolean(
    raw.kokudoSticker || raw.otherRoadSign || raw.hokkaidoKokudoSticker || raw.countrySignMagnet,
  );
  const updatedAt = Math.max(
    parseTimestamp(updatedAtRaw.kokudoSticker),
    parseTimestamp(updatedAtRaw.otherRoadSign),
    parseTimestamp(updatedAtRaw.hokkaidoKokudoSticker),
    parseTimestamp(updatedAtRaw.countrySignMagnet),
  );

  return {
    kokudoSticker: collected,
    updatedAt: {
      kokudoSticker: collected ? updatedAt || Date.now() : 0,
    },
  };
}

export function normalizeProgressMap(value: unknown): RouteProgressMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const map: RouteProgressMap = {};
  for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
    const id = Number(key);
    if (!Number.isFinite(id)) {
      continue;
    }
    const entry = normalizeEntry(entryValue);
    if (entry) {
      map[id] = entry;
    }
  }
  return map;
}

export async function loadProgressMap(): Promise<RouteProgressMap> {
  try {
    const file = getProgressFile();
    if (!file.exists) {
      return {};
    }
    return normalizeProgressMap(JSON.parse(await file.text()));
  } catch {
    return {};
  }
}

export async function saveProgressMap(map: RouteProgressMap): Promise<void> {
  getProgressFile().write(JSON.stringify(map));
}

export function ensureProgressEntry(entry?: RouteProgressEntry): RouteProgressEntry {
  if (!entry) {
    return EMPTY_ROUTE_PROGRESS_ENTRY;
  }

  for (const field of ROUTE_PROGRESS_FIELDS) {
    if (typeof entry[field] !== 'boolean') {
      return EMPTY_ROUTE_PROGRESS_ENTRY;
    }
  }
  return entry;
}
