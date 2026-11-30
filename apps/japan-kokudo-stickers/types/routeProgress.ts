export type RouteProgress = {
  kokudoSticker: boolean;
  otherRoadSign: boolean;
  hokkaidoKokudoSticker: boolean;
};

export type RouteProgressField = keyof RouteProgress;

export const ROUTE_PROGRESS_FIELDS: RouteProgressField[] = [
  'kokudoSticker',
  'otherRoadSign',
  'hokkaidoKokudoSticker',
];

export type RouteProgressEntry = RouteProgress & {
  updatedAt: Record<RouteProgressField, number>;
};

export type RouteProgressMap = Record<number, RouteProgressEntry>;

export const EMPTY_ROUTE_PROGRESS_ENTRY: RouteProgressEntry = {
  kokudoSticker: false,
  otherRoadSign: false,
  hokkaidoKokudoSticker: false,
  updatedAt: {
    kokudoSticker: 0,
    otherRoadSign: 0,
    hokkaidoKokudoSticker: 0,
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
