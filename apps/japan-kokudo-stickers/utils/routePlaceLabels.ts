import type { HighwayRoute } from '../types/route';

/** Strip leading 北海道 so endpoints read as 函館市 / 札幌市中央区. */
export function stripHokkaidoPrefix(place: string | null | undefined): string | null {
  if (!place) {
    return null;
  }
  return place.startsWith('北海道') ? place.slice('北海道'.length) || place : place;
}

export function getRouteEndpointLabels(route: HighwayRoute): {
  from: string | null;
  to: string | null;
} {
  if (route.supportsHokkaidoKokudoSticker) {
    return {
      from: stripHokkaidoPrefix(route.fromJa),
      to: stripHokkaidoPrefix(route.toJa),
    };
  }
  return {
    from: route.fromJa ?? null,
    to: route.toJa ?? null,
  };
}

/** Places shown under 「經過」: municipalities for Hokkaido, prefectures otherwise. */
export function getRouteViaLabels(
  route: HighwayRoute,
  getPrefectureLabel: (name: string) => string,
): string[] {
  if (route.supportsHokkaidoKokudoSticker) {
    if (route.viaPlaces && route.viaPlaces.length > 0) {
      return route.viaPlaces;
    }
    return [];
  }
  return route.prefectures.map(getPrefectureLabel);
}
