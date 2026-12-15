import type { PlaceRef } from '../types/place';
import { distanceToSegmentKm, haversineKm } from './itineraryGeoAssign';

export type ClusterParams = {
  mergeKm: number;
  outlierKm: number;
};

export const DEFAULT_CLUSTER_PARAMS: ClusterParams = {
  mergeKm: 18,
  outlierKm: 55,
};

export type PlaceRegion = {
  regionId: string;
  placeIndexes: number[];
  centroid: { latitude: number; longitude: number };
  spanKm: number;
};

export type PlaceOutlier = {
  placeIndex: number;
  nearestRegionId: string | null;
  distanceKm: number;
  reason: 'cluster' | 'corridor';
};

export type PlaceClusterResult = {
  regions: PlaceRegion[];
  outliers: PlaceOutlier[];
  params: ClusterParams;
};

function hasCoords(place: PlaceRef): boolean {
  return (
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

function placePoint(place: PlaceRef) {
  return { latitude: place.latitude, longitude: place.longitude };
}

function centroidOf(points: readonly { latitude: number; longitude: number }[]) {
  if (points.length === 0) return { latitude: 0, longitude: 0 };
  let lat = 0;
  let lng = 0;
  for (const p of points) {
    lat += p.latitude;
    lng += p.longitude;
  }
  return { latitude: lat / points.length, longitude: lng / points.length };
}

function spanKmOf(points: readonly { latitude: number; longitude: number }[]) {
  let max = 0;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      max = Math.max(max, haversineKm(points[i]!, points[j]!));
    }
  }
  return max;
}

/** Single-linkage clustering of wishlist places. */
export function clusterPlaces(
  places: readonly PlaceRef[],
  params: Partial<ClusterParams> = {},
): PlaceClusterResult {
  const merged: ClusterParams = { ...DEFAULT_CLUSTER_PARAMS, ...params };
  const locatedIndexes = places
    .map((place, placeIndex) => (hasCoords(place) ? placeIndex : -1))
    .filter((i) => i >= 0);

  type SoftCluster = { members: number[] };
  const soft: SoftCluster[] = locatedIndexes.map((i) => ({ members: [i] }));

  const distanceBetween = (a: SoftCluster, b: SoftCluster): number => {
    let min = Infinity;
    for (const ai of a.members) {
      for (const bi of b.members) {
        min = Math.min(
          min,
          haversineKm(placePoint(places[ai]!), placePoint(places[bi]!)),
        );
      }
    }
    return min;
  };

  let changed = true;
  while (changed && soft.length > 1) {
    changed = false;
    let bestI = -1;
    let bestJ = -1;
    let bestD = Infinity;
    for (let i = 0; i < soft.length; i += 1) {
      for (let j = i + 1; j < soft.length; j += 1) {
        const d = distanceBetween(soft[i]!, soft[j]!);
        if (d < bestD) {
          bestD = d;
          bestI = i;
          bestJ = j;
        }
      }
    }
    if (bestI >= 0 && bestJ >= 0 && bestD <= merged.mergeKm) {
      soft[bestI]!.members.push(...soft[bestJ]!.members);
      soft.splice(bestJ, 1);
      changed = true;
    }
  }

  const regions: PlaceRegion[] = soft.map((cluster, idx) => {
    const pts = cluster.members.map((i) => placePoint(places[i]!));
    return {
      regionId: `R${idx + 1}`,
      placeIndexes: [...cluster.members].sort((a, b) => a - b),
      centroid: centroidOf(pts),
      spanKm: spanKmOf(pts),
    };
  });

  const outliers: PlaceOutlier[] = [];
  const kept: PlaceRegion[] = [];
  for (const region of regions) {
    if (region.placeIndexes.length === 1) {
      const alone = region.placeIndexes[0]!;
      let nearestId: string | null = null;
      let nearestKm = Infinity;
      for (const other of regions) {
        if (other.regionId === region.regionId) continue;
        const d = haversineKm(region.centroid, other.centroid);
        if (d < nearestKm) {
          nearestKm = d;
          nearestId = other.regionId;
        }
      }
      if (nearestKm >= merged.outlierKm) {
        outliers.push({
          placeIndex: alone,
          nearestRegionId: nearestId,
          distanceKm: Number.isFinite(nearestKm) ? nearestKm : 0,
          reason: 'cluster',
        });
        continue;
      }
    }
    kept.push(region);
  }

  return {
    regions: kept.map((region, idx) => ({
      ...region,
      regionId: `R${idx + 1}`,
    })),
    outliers,
    params: merged,
  };
}

/**
 * Drop regions whose centroid is farther than maxKm from the trip start→end corridor.
 */
export function filterClusterByTripCorridor(
  places: readonly PlaceRef[],
  cluster: PlaceClusterResult,
  corridorStart: { latitude: number; longitude: number },
  corridorEnd: { latitude: number; longitude: number },
  maxKm: number,
): PlaceClusterResult {
  const kept: PlaceRegion[] = [];
  const moved: PlaceOutlier[] = [...cluster.outliers];

  for (const region of cluster.regions) {
    const { distanceKm } = distanceToSegmentKm(
      region.centroid,
      corridorStart,
      corridorEnd,
    );
    if (distanceKm > maxKm) {
      for (const placeIndex of region.placeIndexes) {
        moved.push({
          placeIndex,
          nearestRegionId: region.regionId,
          distanceKm,
          reason: 'corridor',
        });
      }
      continue;
    }
    kept.push(region);
  }

  return {
    regions: kept.map((region, idx) => ({
      ...region,
      regionId: `R${idx + 1}`,
    })),
    outliers: moved,
    params: cluster.params,
  };
}

export function candidateIndexesFromCluster(
  cluster: PlaceClusterResult,
  mustVisitIndexes: ReadonlySet<number>,
): { candidates: Set<number>; forcedPending: Set<number> } {
  const candidates = new Set<number>();
  for (const region of cluster.regions) {
    for (const idx of region.placeIndexes) candidates.add(idx);
  }
  for (const idx of mustVisitIndexes) candidates.add(idx);

  const forcedPending = new Set<number>();
  for (const outlier of cluster.outliers) {
    if (!mustVisitIndexes.has(outlier.placeIndex)) {
      forcedPending.add(outlier.placeIndex);
    }
  }
  return { candidates, forcedPending };
}
