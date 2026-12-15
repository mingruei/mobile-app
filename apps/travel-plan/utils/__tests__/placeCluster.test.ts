import { clusterPlaces, filterClusterByTripCorridor } from '../placeCluster';

describe('placeCluster', () => {
  it('clusters nearby places and flags far outliers', () => {
    const places = [
      { placeId: 'a', label: 'A', latitude: 33.24, longitude: 131.61 },
      { placeId: 'b', label: 'B', latitude: 33.241, longitude: 131.611 },
      { placeId: 'far', label: 'Far', latitude: 35.0, longitude: 135.0 },
    ];
    const result = clusterPlaces(places, { mergeKm: 18, outlierKm: 55 });
    expect(result.regions.some((r) => r.placeIndexes.includes(0))).toBe(true);
    expect(result.outliers.some((o) => o.placeIndex === 2)).toBe(true);
  });

  it('filters regions far from corridor', () => {
    const places = [
      { placeId: 'a', label: 'A', latitude: 33.24, longitude: 131.61 },
      { placeId: 'b', label: 'B', latitude: 33.25, longitude: 131.62 },
      { placeId: 'off', label: 'Off', latitude: 34.5, longitude: 132.5 },
    ];
    const clustered = clusterPlaces(places, { mergeKm: 5, outlierKm: 200 });
    const filtered = filterClusterByTripCorridor(
      places,
      clustered,
      { latitude: 33.48, longitude: 131.74 },
      { latitude: 33.15, longitude: 130.3 },
      40,
    );
    expect(filtered.regions.length).toBeLessThanOrEqual(clustered.regions.length);
  });
});
