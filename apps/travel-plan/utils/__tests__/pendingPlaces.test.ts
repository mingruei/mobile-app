import type { PlaceRef } from '../../types/place';
import { applyKmlPlaceAssignments } from '../applyKmlItineraryPlan';
import {
  movePendingPlaceToDay,
  removePendingPlace,
  transferStopToPending,
} from '../pendingPlaces';
import { createDayStop, createTrip, createTripDay } from '../tripFactory';

const place = (label: string, lat: number, lng: number): PlaceRef => ({
  placeId: `p:${label}`,
  label,
  latitude: lat,
  longitude: lng,
});

describe('pendingPlaces', () => {
  it('applyKmlPlaceAssignments writes pending and day stops separately', () => {
    const trip = createTrip('測試');
    trip.days = [
      createTripDay('2026-11-23'),
      createTripDay('2026-11-24'),
    ];
    const places = [
      place('A', 43.06, 141.35),
      place('B', 43.19, 141.0),
      place('C', 35.7, 139.8),
    ];
    const next = applyKmlPlaceAssignments(trip, places, [0, 'pending', null]);
    expect(next.days[0]!.stops.map((s) => s.place.label)).toEqual(['A']);
    expect(next.days[1]!.stops).toEqual([]);
    expect(next.pendingPlaces.map((p) => p.place.label)).toEqual(['B']);
  });

  it('applyKmlPlaceAssignments appends without overwriting existing stops', () => {
    const existing = createDayStop(place('舊點', 43.05, 141.34), {
      dwellMinutes: 40,
      notes: '保留',
    });
    const trip = createTrip('測試');
    trip.days = [
      createTripDay('2026-11-23', { stops: [existing] }),
      createTripDay('2026-11-24', {
        stops: [createDayStop(place('Day2舊', 43.2, 141.1))],
      }),
    ];
    trip.pendingPlaces = [
      {
        id: 'pending-old',
        place: place('備用地點舊', 1, 1),
        dwellMinutes: 30,
        notes: '',
      },
    ];

    const places = [
      place('A', 43.06, 141.35),
      place('B', 43.19, 141.0),
      place('舊點', 43.05, 141.34), // already on day 0 → skip
    ];
    const next = applyKmlPlaceAssignments(trip, places, [0, 'pending', 0]);

    expect(next.days[0]!.stops.map((s) => s.place.label)).toEqual(['舊點', 'A']);
    expect(next.days[0]!.stops[0]!.notes).toBe('保留');
    expect(next.days[1]!.stops.map((s) => s.place.label)).toEqual(['Day2舊']);
    expect(next.pendingPlaces.map((p) => p.place.label)).toEqual([
      '備用地點舊',
      'B',
    ]);
  });

  it('removePendingPlace drops by id', () => {
    const trip = createTrip('測試');
    const places = [place('X', 1, 2)];
    const withPending = applyKmlPlaceAssignments(trip, places, ['pending']);
    const id = withPending.pendingPlaces[0]!.id;
    const next = removePendingPlace(withPending, id);
    expect(next.pendingPlaces).toEqual([]);
  });

  it('movePendingPlaceToDay appends stop and clears pending', () => {
    const trip = createTrip('測試');
    trip.days = [createTripDay('2026-11-23'), createTripDay('2026-11-24')];
    const places = [place('Y', 43, 141)];
    const withPending = applyKmlPlaceAssignments(trip, places, ['pending']);
    const pendingId = withPending.pendingPlaces[0]!.id;
    const dayId = withPending.days[1]!.id;
    const next = movePendingPlaceToDay(withPending, pendingId, dayId);
    expect(next).not.toBeNull();
    expect(next!.pendingPlaces).toEqual([]);
    expect(next!.days[1]!.stops.map((s) => s.place.label)).toEqual(['Y']);
  });

  it('movePendingPlaceToDay inserts at the chosen stop index', () => {
    const trip = createTrip('測試');
    trip.days = [
      createTripDay('2026-11-23', {
        stops: [
          createDayStop(place('A', 43, 141)),
          createDayStop(place('C', 43.2, 141.2)),
        ],
      }),
    ];
    const withPending = applyKmlPlaceAssignments(trip, [place('B', 43.1, 141.1)], [
      'pending',
    ]);
    const pendingId = withPending.pendingPlaces[0]!.id;
    const next = movePendingPlaceToDay(
      withPending,
      pendingId,
      withPending.days[0]!.id,
      1,
    );
    expect(next).not.toBeNull();
    expect(next!.pendingPlaces).toEqual([]);
    expect(next!.days[0]!.stops.map((s) => s.place.label)).toEqual(['A', 'B', 'C']);
  });

  it('transferStopToPending moves or copies a day stop into pending', () => {
    const trip = createTrip('測試');
    const stop = createDayStop(place('Z', 43.1, 141.2), { dwellMinutes: 45, notes: '備註' });
    trip.days = [createTripDay('2026-11-23', { stops: [stop] })];

    const moved = transferStopToPending(trip, trip.days[0]!.id, stop.id, 'move');
    expect(moved).not.toBeNull();
    expect(moved!.days[0]!.stops).toEqual([]);
    expect(moved!.pendingPlaces).toHaveLength(1);
    expect(moved!.pendingPlaces[0]!.place.label).toBe('Z');
    expect(moved!.pendingPlaces[0]!.dwellMinutes).toBe(45);
    expect(moved!.pendingPlaces[0]!.notes).toBe('備註');

    const copied = transferStopToPending(trip, trip.days[0]!.id, stop.id, 'copy');
    expect(copied!.days[0]!.stops).toHaveLength(1);
    expect(copied!.pendingPlaces).toHaveLength(1);
  });
});
