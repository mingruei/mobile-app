import type { PlaceRef } from '../../types/place';
import { createTrip, createTripDay } from '../tripFactory';
import {
  defaultAssignmentFromExistingSchedule,
  findKmlPlaceExistingSchedule,
  formatExistingScheduleHint,
  placesLikelySame,
} from '../kmlScheduledMatch';

const place = (label: string, lat: number, lng: number): PlaceRef => ({
  placeId: `p:${label}`,
  label,
  latitude: lat,
  longitude: lng,
});

describe('kmlScheduledMatch', () => {
  it('matches by nearby coordinates', () => {
    expect(
      placesLikelySame(
        { name: '時計台', latitude: 43.06215, longitude: 141.35355 },
        place('時計台', 43.0621, 141.3535),
      ),
    ).toBe(true);
  });

  it('matches by label when KML coords are missing', () => {
    expect(
      placesLikelySame(
        { name: '小樽運河', latitude: 0, longitude: 0 },
        place('小樽運河', 43.1907, 140.999),
      ),
    ).toBe(true);
  });

  it('does not match same label when coords are far apart', () => {
    expect(
      placesLikelySame(
        { name: 'Starbucks', latitude: 35.68, longitude: 139.76 },
        place('Starbucks', 43.06, 141.35),
      ),
    ).toBe(false);
  });

  it('finds scheduled day indexes and pending', () => {
    const trip = createTrip('測試');
    trip.days = [createTripDay('2026-01-01'), createTripDay('2026-01-02')];
    trip.days[0]!.stops = [
      {
        id: 's1',
        place: place('時計台', 43.0621, 141.3535),
        dwellMinutes: 60,
        isLodging: false,
        arrivalOverride: null,
        departureOverride: null,
        notes: '',
      },
    ];
    trip.days[1]!.stops = [
      {
        id: 's2',
        place: place('小樽運河', 43.1907, 140.999),
        dwellMinutes: 60,
        isLodging: false,
        arrivalOverride: null,
        departureOverride: null,
        notes: '',
      },
    ];
    trip.pendingPlaces = [
      {
        id: 'pend1',
        place: place('待排景點', 43.1, 141.2),
        dwellMinutes: 60,
        notes: '',
      },
    ];

    const clock = findKmlPlaceExistingSchedule(trip, {
      name: '時計台',
      latitude: 43.0621,
      longitude: 141.3535,
    });
    expect(clock.dayIndexes).toEqual([0]);
    expect(clock.inPending).toBe(false);

    const pending = findKmlPlaceExistingSchedule(trip, {
      name: '待排景點',
      latitude: 43.1,
      longitude: 141.2,
    });
    expect(pending.dayIndexes).toEqual([]);
    expect(pending.inPending).toBe(true);
  });

  it('formats hint text', () => {
    expect(formatExistingScheduleHint({ dayIndexes: [0, 2], inPending: true })).toBe(
      '已排 Day 1、Day 3 · 目前在備用地點',
    );
    expect(formatExistingScheduleHint({ dayIndexes: [], inPending: false })).toBeNull();
  });

  it('defaults assignment to existing day instead of pending', () => {
    expect(
      defaultAssignmentFromExistingSchedule({ dayIndexes: [1], inPending: false }),
    ).toBe(1);
    expect(
      defaultAssignmentFromExistingSchedule({ dayIndexes: [0, 2], inPending: true }),
    ).toBe(0);
    expect(
      defaultAssignmentFromExistingSchedule({ dayIndexes: [], inPending: true }),
    ).toBe('pending');
    expect(
      defaultAssignmentFromExistingSchedule({ dayIndexes: [], inPending: false }),
    ).toBe('pending');
  });
});
