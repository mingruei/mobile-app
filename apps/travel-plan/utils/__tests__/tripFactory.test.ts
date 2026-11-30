import { createTripDay, createDayStop, ensureDayLegs } from '../tripFactory';

describe('tripFactory', () => {
  it('pads legs for stops plus lodging', () => {
    const day = ensureDayLegs(
      createTripDay('2026-11-20', {
        stops: [
          createDayStop({ placeId: 'a', label: 'A', latitude: 1, longitude: 1 }),
          createDayStop({ placeId: 'b', label: 'B', latitude: 2, longitude: 2 }),
        ],
        lodgingPlace: { placeId: 'h', label: 'Hotel', latitude: 3, longitude: 3 },
        legs: [],
      }),
    );
    expect(day.legs).toHaveLength(2);
    expect(day.legs.every((leg) => leg === null)).toBe(true);
  });

  it('pads an extra leg when previous lodging is the start', () => {
    const day = ensureDayLegs(
      createTripDay('2026-11-21', {
        stops: [createDayStop({ placeId: 'a', label: 'A', latitude: 1, longitude: 1 })],
        lodgingPlace: { placeId: 'h2', label: 'Hotel2', latitude: 3, longitude: 3 },
        legs: [],
      }),
      { startPlace: { placeId: 'h1', label: 'Hotel1', latitude: 0, longitude: 0 } },
    );
    expect(day.legs).toHaveLength(2);
  });

  it('trims excess legs', () => {
    const day = ensureDayLegs(
      createTripDay('2026-11-20', {
        stops: [createDayStop({ placeId: 'a', label: 'A', latitude: 1, longitude: 1 })],
        lodgingPlace: null,
        legs: [
          { durationSeconds: 1, distanceMeters: 1, fetchedAt: 'x' },
          { durationSeconds: 2, distanceMeters: 2, fetchedAt: 'y' },
        ],
      }),
    );
    expect(day.legs).toHaveLength(0);
  });
});
