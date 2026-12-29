import { autoPlanItinerary } from '../autoPlanItinerary';
import { createTrip, createTripDay } from '../tripFactory';

describe('autoPlanItinerary', () => {
  it('keeps must-visit in candidates and returns assignments', () => {
    const trip = createTrip('智慧');
    const hotel = {
      placeId: 'h',
      label: '大分市',
      latitude: 33.2394,
      longitude: 131.6094,
    };
    trip.carRental.pickupPlace = {
      placeId: 'air',
      label: '大分機場',
      latitude: 33.4794,
      longitude: 131.7372,
    };
    trip.days = [createTripDay('2026-12-01', { lodgingPlace: hotel })];

    const places = [
      { placeId: '1', label: '府内城跡', latitude: 33.2407, longitude: 131.6115 },
      { placeId: '2', label: '遠方孤點', latitude: 36.0, longitude: 138.0 },
      { placeId: '3', label: 'Nioza', latitude: 33.1182, longitude: 131.7979 },
    ];

    const result = autoPlanItinerary(trip, places, {
      mustPatterns: ['府内城跡'],
      corridorMaxKm: 70,
    });

    expect(result.must.matched[0]?.label).toBe('府内城跡');
    expect(result.assignments[0]).toBe(0);
    expect(result.pendingPlaceIndexes).toContain(1);
    expect(result.stays.length).toBeGreaterThan(0);
  });
});
