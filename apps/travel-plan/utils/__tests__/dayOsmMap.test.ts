import {
  createDayStop,
  createTimeBlockStop,
  createTrip,
  createTripDay,
} from '../tripFactory';
import {
  buildDayOsmAnchors,
  buildDayOsmPlaces,
  buildDayOsmRoute,
  buildTripOsmPlaces,
  stopMapNumber,
} from '../dayOsmMap';

describe('dayOsmMap', () => {
  it('numbers stops by day.stops order and keeps index when filtering coords', () => {
    const trip = createTrip('測試');
    trip.days = [createTripDay('2026-01-01')];
    const day = trip.days[0]!;
    day.stops = [
      createDayStop(
        { placeId: 'a', label: 'A', latitude: 43.06, longitude: 141.35 },
        { id: 's1' },
      ),
      createDayStop(
        { placeId: 'b', label: 'B', latitude: 0, longitude: 0 },
        { id: 's2' },
      ),
      createDayStop(
        { placeId: 'c', label: 'C', latitude: 43.07, longitude: 141.36 },
        { id: 's3' },
      ),
    ];

    const places = buildDayOsmPlaces(day, 0);
    expect(places.map((p) => p.placeIndex)).toEqual([0, 2]);
    expect(places.map((p) => p.markerLabel)).toEqual(['1', '3']);
    expect(stopMapNumber(day, 's3')).toBe(3);
  });

  it('skips time_block pins and numbers only place stops', () => {
    const trip = createTrip('測試');
    trip.days = [createTripDay('2026-01-01')];
    const day = trip.days[0]!;
    day.stops = [
      createTimeBlockStop({ id: 'b1', title: '午餐', dwellMinutes: 60 }),
      createDayStop(
        { placeId: 'a', label: 'A', latitude: 43.06, longitude: 141.35 },
        { id: 's1' },
      ),
      createTimeBlockStop({ id: 'b2', title: '購物', areaLabel: '市區' }),
      createDayStop(
        { placeId: 'c', label: 'C', latitude: 43.07, longitude: 141.36 },
        { id: 's2' },
      ),
    ];

    const places = buildDayOsmPlaces(day, 0);
    expect(places.map((p) => p.placeIndex)).toEqual([1, 3]);
    expect(places.map((p) => p.markerLabel)).toEqual(['1', '2']);
    expect(stopMapNumber(day, 'b1')).toBeNull();
    expect(stopMapNumber(day, 's1')).toBe(1);
    expect(stopMapNumber(day, 's2')).toBe(2);
  });

  it('builds trip overview places colored by day with global numbers', () => {
    const trip = createTrip('測試');
    trip.days = [createTripDay('2026-01-01'), createTripDay('2026-01-02')];
    trip.days[0]!.stops = [
      createDayStop(
        { placeId: 'a', label: 'A', latitude: 43.06, longitude: 141.35 },
        { id: 's1' },
      ),
    ];
    trip.days[1]!.stops = [
      createDayStop(
        { placeId: 'b', label: 'B', latitude: 43.19, longitude: 141.0 },
        { id: 's2' },
      ),
    ];

    const places = buildTripOsmPlaces(trip);
    expect(places).toEqual([
      expect.objectContaining({
        placeIndex: 0,
        dayIndex: 0,
        name: 'A',
        markerLabel: '1',
      }),
      expect.objectContaining({
        placeIndex: 1,
        dayIndex: 1,
        name: 'B',
        markerLabel: '2',
      }),
    ]);
  });

  it('builds start and lodging anchors', () => {
    const trip = createTrip('測試');
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.pickupPlace = {
      placeId: 'pickup',
      label: '取車',
      latitude: 43.06,
      longitude: 141.35,
    };
    trip.days = [createTripDay('2026-01-01'), createTripDay('2026-01-02')];
    trip.days[0]!.lodgingPlace = {
      placeId: 'h',
      label: '飯店',
      latitude: 43.07,
      longitude: 141.36,
    };

    const day0 = buildDayOsmAnchors(trip, 0);
    expect(day0.some((a) => a.kind === 'start')).toBe(true);
    expect(day0.some((a) => a.kind === 'lodging')).toBe(true);

    const day1 = buildDayOsmAnchors(trip, 1);
    expect(day1.some((a) => a.label.includes('出發'))).toBe(true);
  });

  it('routes last stop back to lodging even when start is the same hotel', () => {
    const hotel = {
      placeId: 'h',
      label: '飯店',
      latitude: 43.06,
      longitude: 141.35,
    };
    const trip = createTrip('測試');
    trip.days = [
      createTripDay('2026-01-01', { lodgingPlace: hotel }),
      createTripDay('2026-01-02', { lodgingPlace: hotel }),
    ];
    trip.days[1]!.stops = [
      createDayStop(
        { placeId: 'a', label: '景點', latitude: 43.1, longitude: 141.4 },
        { id: 's1' },
      ),
    ];

    const route = buildDayOsmRoute(trip, 1);
    expect(route?.points).toEqual([
      { latitude: 43.06, longitude: 141.35 },
      { latitude: 43.1, longitude: 141.4 },
      { latitude: 43.06, longitude: 141.35 },
    ]);
  });
});
