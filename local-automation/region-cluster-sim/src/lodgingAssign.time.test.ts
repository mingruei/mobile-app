import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assignDaysByLodging } from './lodgingAssign.ts';
import type { ClusterResult, LodgingSchedule, SimPlace } from './types.ts';

const lodging: LodgingSchedule = {
  tripStart: { label: 'start', latitude: 33.24, longitude: 131.61 },
  tripEnd: null,
  nights: [
    {
      dayIndex: 1,
      lodging: { label: '同宿', latitude: 33.24, longitude: 131.61 },
    },
    {
      dayIndex: 2,
      lodging: { label: '同宿', latitude: 33.24, longitude: 131.61 },
    },
  ],
};

/** Four nearby stops around the same lodging. */
const places: SimPlace[] = [
  {
    placeIndex: 0,
    label: 'A',
    latitude: 33.241,
    longitude: 131.611,
    hasCoords: true,
  },
  {
    placeIndex: 1,
    label: 'B',
    latitude: 33.242,
    longitude: 131.612,
    hasCoords: true,
  },
  {
    placeIndex: 2,
    label: 'C',
    latitude: 33.243,
    longitude: 131.613,
    hasCoords: true,
  },
  {
    placeIndex: 3,
    label: 'D',
    latitude: 33.244,
    longitude: 131.614,
    hasCoords: true,
  },
];

const cluster: ClusterResult = {
  regions: [
    {
      regionId: 'R1',
      placeIndexes: [0, 1, 2, 3],
      centroid: { latitude: 33.242, longitude: 131.612 },
      spanKm: 2,
    },
  ],
  outliers: [],
  unlocated: [],
  params: { mergeKm: 18, farKm: 45, outlierKm: 55 },
};

describe('assignDaysByLodging packByTime', () => {
  it('spills to same-label day when time budget is tight', () => {
    // 150 dwell × 3 ≈ 450 > 320 budget → day1 takes ~2, day2 takes the rest.
    const dwellByPlace = new Map([
      [0, 150],
      [1, 150],
      [2, 150],
      [3, 150],
    ]);

    const result = assignDaysByLodging({
      places,
      cluster,
      lodging,
      existingDayCount: 2,
      dwellByPlace,
      dayBudgetMinutes: 320,
      packByTime: true,
      driveEstimate: { speedKmh: 40, bufferRatio: 0.1 },
      hardMaxStops: 8,
      lodgingBiasKm: 50,
    });

    const day1 = result.days.find((d) => d.dayIndex === 1)!;
    const day2 = result.days.find((d) => d.dayIndex === 2)!;
    assert.ok(day1.stops.length >= 1);
    assert.ok(day1.stops.length <= 2);
    assert.ok(day2.stops.length >= 1);
    assert.equal(day1.stops.length + day2.stops.length, 4);
    assert.ok(day1.stops.every((s) => s.dwellMinutes === 150));
  });

  it('can still pack by maxStops when packByTime is false', () => {
    const result = assignDaysByLodging({
      places,
      cluster,
      lodging,
      existingDayCount: 2,
      packByTime: false,
      params: { maxStopsPerDay: 2, defaultDwellMinutes: 60 },
      lodgingBiasKm: 50,
    });
    const day1 = result.days.find((d) => d.dayIndex === 1)!;
    assert.ok(day1.stops.length <= 2);
  });
});
