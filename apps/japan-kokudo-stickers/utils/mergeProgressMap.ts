import {
  EMPTY_ROUTE_PROGRESS_ENTRY,
  ROUTE_PROGRESS_FIELDS,
  type RouteProgressEntry,
  type RouteProgressField,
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

function normalizeUpdatedAt(
  raw: unknown,
  fallbackTimestamp: number,
): Record<RouteProgressField, number> {
  const updatedAt = { ...EMPTY_ROUTE_PROGRESS_ENTRY.updatedAt };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ROUTE_PROGRESS_FIELDS.reduce(
      (acc, field) => {
        acc[field] = fallbackTimestamp;
        return acc;
      },
      { ...updatedAt },
    );
  }

  const source = raw as Partial<Record<RouteProgressField | 'countrySignMagnet', unknown>>;
  for (const field of ROUTE_PROGRESS_FIELDS) {
    const legacy =
      field === 'hokkaidoKokudoSticker' ? source.countrySignMagnet : undefined;
    updatedAt[field] = parseTimestamp(source[field] ?? legacy) ?? fallbackTimestamp;
  }

  return updatedAt;
}

function normalizeProgressEntry(value: unknown, fallbackTimestamp = 0): RouteProgressEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const entry = value as Record<string, unknown>;
  const hasExplicitTimestamps =
    entry.updatedAt != null || entry._t != null || entry.updated_at != null;
  const timestampSource = entry.updatedAt ?? entry._t ?? entry.updated_at;
  const entryFallback = hasExplicitTimestamps ? 0 : fallbackTimestamp;

  return {
    kokudoSticker: parseProgressBoolean(entry.kokudoSticker),
    otherRoadSign: parseProgressBoolean(entry.otherRoadSign),
    hokkaidoKokudoSticker: parseProgressBoolean(
      entry.hokkaidoKokudoSticker ?? entry.countrySignMagnet,
    ),
    updatedAt: normalizeUpdatedAt(timestampSource, entryFallback),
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
  const merged: RouteProgressEntry = {
    ...EMPTY_ROUTE_PROGRESS_ENTRY,
    updatedAt: { ...EMPTY_ROUTE_PROGRESS_ENTRY.updatedAt },
  };

  for (const field of ROUTE_PROGRESS_FIELDS) {
    const leftTimestamp = left.updatedAt[field];
    const rightTimestamp = right.updatedAt[field];

    if (leftTimestamp > rightTimestamp) {
      merged[field] = left[field];
      merged.updatedAt[field] = leftTimestamp;
      continue;
    }

    merged[field] = right[field];
    merged.updatedAt[field] = rightTimestamp;
  }

  return merged;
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
      otherRoadSign: entry.otherRoadSign,
      hokkaidoKokudoSticker: entry.hokkaidoKokudoSticker,
      updatedAt: entry.updatedAt,
    };
  }

  return serialized;
}
