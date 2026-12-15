import {
  EMPTY_ROUTE_PROGRESS_ENTRY,
  ROUTE_PROGRESS_FIELDS,
  type RouteProgressEntry,
  type RouteProgressMap,
} from '../types/routeProgress';

function parseProgressBoolean(value: unknown): boolean {
  if (value === true || value === 1) {
    return true;
  }
  if (value === false || value === 0 || value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0' || normalized === '') {
      return false;
    }
  }
  return Boolean(value);
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function normalizeProgressEntry(value: unknown, fallbackTimestamp = 0): RouteProgressEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const entry = value as Record<string, unknown>;
  const updatedAtRaw =
    entry.updatedAt && typeof entry.updatedAt === 'object' && !Array.isArray(entry.updatedAt)
      ? (entry.updatedAt as Record<string, unknown>)
      : entry._t && typeof entry._t === 'object' && !Array.isArray(entry._t)
        ? (entry._t as Record<string, unknown>)
        : entry.updated_at && typeof entry.updated_at === 'object' && !Array.isArray(entry.updated_at)
          ? (entry.updated_at as Record<string, unknown>)
          : {};

  const collected = parseProgressBoolean(
    entry.kokudoSticker || entry.otherRoadSign || entry.hokkaidoKokudoSticker || entry.countrySignMagnet,
  );
  const updatedAt = Math.max(
    parseTimestamp(updatedAtRaw.kokudoSticker) ?? 0,
    parseTimestamp(updatedAtRaw.otherRoadSign) ?? 0,
    parseTimestamp(updatedAtRaw.hokkaidoKokudoSticker) ?? 0,
    parseTimestamp(updatedAtRaw.countrySignMagnet) ?? 0,
    collected ? fallbackTimestamp : 0,
  );

  return {
    kokudoSticker: collected,
    updatedAt: {
      kokudoSticker: collected ? updatedAt || fallbackTimestamp || Date.now() : 0,
    },
  };
}

export function normalizeProgressMap(raw: unknown, fallbackTimestamp = 0): RouteProgressMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const map: RouteProgressMap = {};

  for (const [key, value] of Object.entries(raw)) {
    const routeId = Number(key);
    if (!Number.isFinite(routeId) || routeId <= 0) {
      continue;
    }

    const entry = normalizeProgressEntry(value, fallbackTimestamp);
    if (entry) {
      map[routeId] = entry;
    }
  }

  return map;
}

function mergeProgressEntry(
  left: RouteProgressEntry,
  right: RouteProgressEntry,
): RouteProgressEntry {
  const leftTs = left.updatedAt.kokudoSticker;
  const rightTs = right.updatedAt.kokudoSticker;

  if (leftTs > rightTs) {
    return left;
  }
  if (rightTs > leftTs) {
    return right;
  }

  // Same timestamp: collected wins if either side has it.
  if (left.kokudoSticker || right.kokudoSticker) {
    return {
      kokudoSticker: true,
      updatedAt: { kokudoSticker: Math.max(leftTs, rightTs) || Date.now() },
    };
  }

  return EMPTY_ROUTE_PROGRESS_ENTRY;
}

/** Last-write-wins merge per field using updatedAt timestamps. */
export function mergeProgressMaps(
  left: RouteProgressMap,
  right: RouteProgressMap,
): RouteProgressMap {
  const ids = new Set([...Object.keys(left), ...Object.keys(right)].map(Number));
  const merged: RouteProgressMap = {};

  for (const routeId of ids) {
    const leftEntry = left[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
    const rightEntry = right[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
    merged[routeId] = mergeProgressEntry(leftEntry, rightEntry);
  }

  return merged;
}

/** Patch merge: incoming keys overwrite base; other keys are preserved. */
export function mergeProgressMapsPatch(
  base: RouteProgressMap,
  patch: RouteProgressMap,
): RouteProgressMap {
  const merged: RouteProgressMap = { ...base };

  for (const [key, value] of Object.entries(patch)) {
    const routeId = Number(key);
    if (Number.isFinite(routeId) && routeId > 0) {
      merged[routeId] = value;
    }
  }

  return merged;
}

export function serializeProgressMap(map: RouteProgressMap): Record<string, unknown> {
  const serialized: Record<string, unknown> = {};

  for (const [routeId, entry] of Object.entries(map)) {
    serialized[routeId] = {
      kokudoSticker: entry.kokudoSticker,
      updatedAt: entry.updatedAt,
    };
  }

  return serialized;
}

export function hasExportableProgress(progressMap: RouteProgressMap): boolean {
  return Object.values(progressMap).some((entry) =>
    ROUTE_PROGRESS_FIELDS.some((field) => entry[field]),
  );
}
