import { createDayStop, createTrip, createTripDay } from '../tripFactory';
import { transferStopBetweenDays } from '../transferStopBetweenDays';

describe('transferStopBetweenDays', () => {
  const placeA = { placeId: 'a', label: '札幌時計台', latitude: 1, longitude: 1 };
  const placeB = { placeId: 'b', label: '小樽運河', latitude: 2, longitude: 2 };

  function buildTrip() {
    const stopA = createDayStop(placeA, { dwellMinutes: 45, notes: '拍照' });
    const stopB = createDayStop(placeB, { dwellMinutes: 90 });
    const day1 = createTripDay('2026-11-23', { stops: [stopA] });
    const day2 = createTripDay('2026-11-24', { stops: [stopB] });
    const trip = createTrip('測試');
    return {
      trip: {
        ...trip,
        startDate: '2026-11-23',
        endDate: '2026-11-24',
        days: [day1, day2],
      },
      stopA,
      stopB,
      day1,
      day2,
    };
  }

  it('moves a stop to another day and keeps the same stop id', () => {
    const { trip, stopA, day1, day2 } = buildTrip();
    const next = transferStopBetweenDays(trip, day1.id, day2.id, stopA.id, 'move');
    expect(next).not.toBeNull();
    expect(next!.days[0]!.stops.map((s) => s.id)).toEqual([]);
    expect(next!.days[1]!.stops.map((s) => s.id)).toEqual([
      expect.any(String),
      stopA.id,
    ]);
    expect(next!.days[1]!.stops.at(-1)).toMatchObject({
      id: stopA.id,
      place: placeA,
      dwellMinutes: 45,
      notes: '拍照',
    });
  });

  it('copies a stop with a new id and leaves the source day unchanged', () => {
    const { trip, stopA, day1, day2 } = buildTrip();
    const next = transferStopBetweenDays(trip, day1.id, day2.id, stopA.id, 'copy');
    expect(next).not.toBeNull();
    expect(next!.days[0]!.stops).toHaveLength(1);
    expect(next!.days[0]!.stops[0]!.id).toBe(stopA.id);
    expect(next!.days[1]!.stops).toHaveLength(2);
    const copied = next!.days[1]!.stops[1]!;
    expect(copied.id).not.toBe(stopA.id);
    expect(copied).toMatchObject({
      place: placeA,
      dwellMinutes: 45,
      notes: '拍照',
    });
  });

  it('returns null for same-day or missing stop', () => {
    const { trip, stopA, day1, day2 } = buildTrip();
    expect(transferStopBetweenDays(trip, day1.id, day1.id, stopA.id, 'move')).toBeNull();
    expect(transferStopBetweenDays(trip, day1.id, day2.id, 'missing', 'copy')).toBeNull();
  });
});
