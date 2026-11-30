export type HighwayRoute = {
  id: number;
  ref: number;
  nameJa: string;
  nameZh?: string | null;
  /** OSM relation `from` (Japanese place name), when known. */
  fromJa?: string | null;
  /** OSM relation `to` (Japanese place name), when known. */
  toJa?: string | null;
  /** Prefectures along the route, preferably ordered from → to. */
  prefectures: string[];
  /**
   * Hokkaido-only: municipalities (市区町村 / 区) along the route.
   * Empty for non-Hokkaido routes.
   */
  viaPlaces?: string[];
  /**
   * Show Hokkaido-style national route sticker section
   * (e.g. shield with Hokkaido silhouette + roadside station name).
   */
  supportsHokkaidoKokudoSticker: boolean;
};

export type ProgressFilter =
  | 'all'
  | 'has-kokudo-sticker'
  | 'no-kokudo-sticker';
