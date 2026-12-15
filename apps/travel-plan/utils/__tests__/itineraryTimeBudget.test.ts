import { createTrip, createTripDay } from '../tripFactory';
import { assignPlacesToDaysByTimeBudget } from '../itineraryGeoAssign';

describe('assignPlacesToDaysByTimeBudget', () => {
  it('packs by time and sends overflow to pending', () => {
    const trip = createTrip('時間打包');
    const hotel = {
      placeId: 'h',
      label: '同宿',
      latitude: 33.24,
      longitude: 131.61,
    };
    trip.carRental.pickupPlace = {
      placeId: 'p',
      label: '起點',
      latitude: 33.241,
      longitude: 131.611,
    };
    trip.days = [createTripDay('2026-12-01', { lodgingPlace: hotel })];

    const places = [0, 1, 2, 3].map((i) => ({
      placeId: `kml:${i}`,
      label: `城跡${i}`,
      latitude: 33.24 + i * 0.001,
      longitude: 131.61 + i * 0.001,
    }));

    const result = assignPlacesToDaysByTimeBudget(trip, places, {
      dayBudgetMinutes: 200,
      hardMaxStops: 8,
    });

    const assigned = result.assignments.filter((a) => typeof a === 'number').length;
    expect(assigned).toBeGreaterThan(0);
    expect(assigned).toBeLessThan(4);
    expect(result.pendingPlaceIndexes.length).toBeGreaterThan(0);
    expect(result.plan.days[0]!.stops.every((s) => s.dwellMinutes === 90)).toBe(
      true,
    );
  });
});
