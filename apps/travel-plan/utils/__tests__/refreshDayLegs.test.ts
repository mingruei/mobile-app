import { createDayStop, createTripDay } from '../tripFactory';
import { refreshDayLegs } from '../refreshDayLegs';
import * as googleRoutes from '../googleRoutes';

describe('refreshDayLegs', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not call Routes API for lodging-to-lodging with no stops', async () => {
    const fetchSpy = jest
      .spyOn(googleRoutes, 'fetchRouteLegFromPlaces')
      .mockResolvedValue({
        durationSeconds: 600,
        distanceMeters: 1000,
        fetchedAt: '2026-11-01T00:00:00.000Z',
        travelMode: 'drive',
      });

    const hotel = { placeId: 'h', label: '飯店', latitude: 1, longitude: 1 };
    const result = await refreshDayLegs(
      createTripDay('2026-11-21', {
        lodgingPlace: hotel,
        legs: [],
      }),
      { startPlace: hotel, endPlace: hotel, force: true },
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.day.legs).toEqual([null]);
    expect(result.errors).toEqual([]);
  });

  it('fetches Routes for pickup to hotel check-in with no sightseeing stops', async () => {
    const fetchSpy = jest
      .spyOn(googleRoutes, 'fetchRouteLegFromPlaces')
      .mockResolvedValue({
        durationSeconds: 2400,
        distanceMeters: 18000,
        fetchedAt: '2026-11-01T00:00:00.000Z',
        travelMode: 'drive',
      });

    const pickup = { placeId: 'pickup', label: '取車櫃台', latitude: 35.55, longitude: 139.78 };
    const hotel = { placeId: 'hotel', label: '飯店', latitude: 35.68, longitude: 139.76 };
    const result = await refreshDayLegs(
      createTripDay('2026-11-21', {
        lodgingPlace: hotel,
        legs: [],
      }),
      { startPlace: pickup, endPlace: hotel, force: true },
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.day.legs[0]).toMatchObject({
      durationSeconds: 2400,
      distanceMeters: 18000,
      travelMode: 'drive',
    });
    expect(result.errors).toEqual([]);
  });

  it('skips Routes API when origin and destination are the same place', async () => {
    const fetchSpy = jest
      .spyOn(googleRoutes, 'fetchRouteLegFromPlaces')
      .mockResolvedValue({
        durationSeconds: 600,
        distanceMeters: 1000,
        fetchedAt: '2026-11-01T00:00:00.000Z',
        travelMode: 'drive',
      });

    const hotel = { placeId: 'h', label: '飯店', latitude: 43.06, longitude: 141.35 };
    const result = await refreshDayLegs(
      createTripDay('2026-11-21', {
        stops: [createDayStop(hotel, { dwellMinutes: 30 })],
        lodgingPlace: hotel,
        legs: [null],
        legTravelModes: ['drive'],
      }),
      { startPlace: null, endPlace: hotel, force: true },
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.errors).toEqual([]);
    expect(result.day.legs[0]).toMatchObject({
      durationSeconds: 0,
      distanceMeters: 0,
      travelMode: 'drive',
    });
  });

  it('fetches with the selected travel mode per leg', async () => {
    const fetchSpy = jest
      .spyOn(googleRoutes, 'fetchRouteLegFromPlaces')
      .mockResolvedValue({
        durationSeconds: 900,
        distanceMeters: 1200,
        fetchedAt: '2026-11-01T00:00:00.000Z',
        travelMode: 'walk',
      });

    const start = { placeId: 'a', label: 'A', latitude: 1, longitude: 1 };
    const sight = createDayStop({ placeId: 'b', label: 'B', latitude: 2, longitude: 2 });
    const end = { placeId: 'c', label: 'C', latitude: 3, longitude: 3 };
    const result = await refreshDayLegs(
      createTripDay('2026-11-21', {
        startTime: '10:00',
        stops: [sight],
        lodgingPlace: end,
        legs: [null, null],
        legTravelModes: ['walk', 'transit'],
      }),
      { startPlace: start, endPlace: end, force: true },
    );

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0]?.[2]).toMatchObject({ travelMode: 'walk' });
    expect(fetchSpy.mock.calls[1]?.[2]).toMatchObject({ travelMode: 'transit' });
    expect(result.day.legTravelModes).toEqual(['walk', 'transit']);
  });
});
