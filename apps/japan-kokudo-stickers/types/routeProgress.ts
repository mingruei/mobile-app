export type RouteProgress = {
  /** True when any 國道標誌貼紙 is collected for this route. */
  kokudoSticker: boolean;
};

export type RouteProgressField = keyof RouteProgress;

export const ROUTE_PROGRESS_FIELDS: RouteProgressField[] = ['kokudoSticker'];

export type RouteProgressEntry = RouteProgress & {
  updatedAt: Record<RouteProgressField, number>;
};

export type RouteProgressMap = Record<number, RouteProgressEntry>;

export const EMPTY_ROUTE_PROGRESS_ENTRY: RouteProgressEntry = {
  kokudoSticker: false,
  updatedAt: {
    kokudoSticker: 0,
  },
};

export function withFieldUpdate(
  entry: RouteProgressEntry,
  field: RouteProgressField,
  value: boolean,
  updatedAt = Date.now(),
): RouteProgressEntry {
  return {
    ...entry,
    [field]: value,
    updatedAt: {
      ...entry.updatedAt,
      [field]: updatedAt,
    },
  };
}
