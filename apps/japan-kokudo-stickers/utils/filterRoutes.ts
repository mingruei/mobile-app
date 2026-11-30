import { REGIONS, type RegionId } from '../constants/regions';
import type { HighwayRoute, ProgressFilter } from '../types/route';
import type { RouteProgressMap } from '../types/routeProgress';

export type RouteFilterOptions = {
  regionId: RegionId | null;
  prefecture: string | null;
  nameQuery: string;
  progressFilter: ProgressFilter;
  progressMap: RouteProgressMap;
};

function regionPrefectureSet(regionId: RegionId | null): Set<string> | null {
  if (!regionId) {
    return null;
  }
  const region = REGIONS.find((item) => item.id === regionId);
  return region ? new Set(region.prefectures) : null;
}

export function getAvailablePrefectures(
  routes: readonly HighwayRoute[],
  regionId: RegionId | null,
): string[] {
  const allowed = regionPrefectureSet(regionId);
  const set = new Set<string>();
  for (const route of routes) {
    for (const prefecture of route.prefectures) {
      if (!allowed || allowed.has(prefecture)) {
        set.add(prefecture);
      }
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ja'));
}

export function filterRoutes(
  routes: readonly HighwayRoute[],
  options: RouteFilterOptions,
): HighwayRoute[] {
  const allowed = regionPrefectureSet(options.regionId);
  const query = options.nameQuery.trim().toLowerCase();

  return routes.filter((route) => {
    if (allowed && route.prefectures.length > 0) {
      const overlaps = route.prefectures.some((item) => allowed.has(item));
      if (!overlaps) {
        return false;
      }
    } else if (allowed && route.prefectures.length === 0) {
      // Unknown prefectures: only keep when not filtering by a specific region
      // that requires known membership. Keep them visible for "all regions".
      return options.regionId == null;
    }

    if (options.prefecture) {
      if (!route.prefectures.includes(options.prefecture)) {
        return false;
      }
    }

    if (query) {
      const haystack = `${route.ref} ${route.nameJa} ${route.nameZh ?? ''}`.toLowerCase();
      if (!haystack.includes(query) && !String(route.ref).includes(query)) {
        return false;
      }
    }

    const progress = options.progressMap[route.id];
    const hasSticker = Boolean(progress?.kokudoSticker);
    if (options.progressFilter === 'has-kokudo-sticker' && !hasSticker) {
      return false;
    }
    if (options.progressFilter === 'no-kokudo-sticker' && hasSticker) {
      return false;
    }

    return true;
  });
}
