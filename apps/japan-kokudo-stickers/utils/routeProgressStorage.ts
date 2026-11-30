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

function normalizeEntry(value: unknown): RouteProgressEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const updatedAtRaw =
    raw.updatedAt && typeof raw.updatedAt === 'object' && !Array.isArray(raw.updatedAt)
      ? (raw.updatedAt as Record<string, unknown>)
      : {};

  // Legacy `driven` is intentionally dropped and no longer persisted.
  const entry: RouteProgressEntry = {
    kokudoSticker: Boolean(raw.kokudoSticker),
    otherRoadSign: Boolean(raw.otherRoadSign),
    hokkaidoKokudoSticker: Boolean(raw.hokkaidoKokudoSticker ?? raw.countrySignMagnet),
    updatedAt: {
      kokudoSticker: Number(updatedAtRaw.kokudoSticker) || 0,
      otherRoadSign: Number(updatedAtRaw.otherRoadSign) || 0,
      hokkaidoKokudoSticker:
        Number(updatedAtRaw.hokkaidoKokudoSticker ?? updatedAtRaw.countrySignMagnet) || 0,
    },
  };

  return entry;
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
