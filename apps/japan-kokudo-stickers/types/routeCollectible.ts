export const COLLECTIBLE_KINDS = [
  'kokudo-sticker',
  'other-road-sign',
  'hokkaido-kokudo-sticker',
] as const;

export type CollectibleKind = (typeof COLLECTIBLE_KINDS)[number];

export type RouteCollectible = {
  id: string;
  routeId: number;
  kind: CollectibleKind;
  uri: string;
  filename: string;
  mimeType: string | null;
  createdAt: number;
};

export const COLLECTIBLE_PROGRESS_FIELD: Record<
  CollectibleKind,
  'kokudoSticker' | 'otherRoadSign' | 'hokkaidoKokudoSticker'
> = {
  'kokudo-sticker': 'kokudoSticker',
  'other-road-sign': 'otherRoadSign',
  'hokkaido-kokudo-sticker': 'hokkaidoKokudoSticker',
};

export function isCollectibleKind(value: string): value is CollectibleKind {
  return (COLLECTIBLE_KINDS as readonly string[]).includes(value);
}
