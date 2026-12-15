/** Canonical collectible kind — all highway sign stickers share one bucket. */
export const COLLECTIBLE_KINDS = ['kokudo-sticker'] as const;

export type CollectibleKind = (typeof COLLECTIBLE_KINDS)[number];

/** Pre-merge kinds kept only for on-disk / backup migration. */
export const LEGACY_COLLECTIBLE_KINDS = [
  'other-road-sign',
  'hokkaido-kokudo-sticker',
] as const;

export type LegacyCollectibleKind = (typeof LEGACY_COLLECTIBLE_KINDS)[number];

export type AnyStoredCollectibleKind = CollectibleKind | LegacyCollectibleKind;

export const CANONICAL_COLLECTIBLE_KIND: CollectibleKind = 'kokudo-sticker';

export type RouteCollectible = {
  id: string;
  routeId: number;
  kind: CollectibleKind;
  uri: string;
  filename: string;
  mimeType: string | null;
  createdAt: number;
};

export const COLLECTIBLE_PROGRESS_FIELD: Record<CollectibleKind, 'kokudoSticker'> = {
  'kokudo-sticker': 'kokudoSticker',
};

export function isCollectibleKind(value: string): value is CollectibleKind {
  return (COLLECTIBLE_KINDS as readonly string[]).includes(value);
}

export function isLegacyCollectibleKind(value: string): value is LegacyCollectibleKind {
  return (LEGACY_COLLECTIBLE_KINDS as readonly string[]).includes(value);
}

export function isStoredCollectibleKind(value: string): value is AnyStoredCollectibleKind {
  return isCollectibleKind(value) || isLegacyCollectibleKind(value);
}

/** Map legacy kinds (and the canonical id) onto the single sticker kind. */
export function normalizeCollectibleKind(value: string): CollectibleKind | null {
  if (isCollectibleKind(value) || isLegacyCollectibleKind(value)) {
    return CANONICAL_COLLECTIBLE_KIND;
  }
  return null;
}
