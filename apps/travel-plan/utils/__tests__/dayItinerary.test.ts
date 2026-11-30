import { createDayStop, createTrip, createTripDay } from '../tripFactory';
import {
  dayEndPlace,
  dayItineraryPlaces,
  expectedDayLegCount,
  itineraryOptionsForDay,
} from '../dayItinerary';

describe('dayItinerary', () => {
  it('prepends previous lodging as departure origin', () => {
    const day = createTripDay('2026-11-21', {
      stops: [createDayStop({ placeId: 's', label: '景點', latitude: 1, longitude: 1 })],
      lodgingPlace: { placeId: 'h2', label: '今晚', latitude: 2, longitude: 2 },
    });
    const start = { placeId: 'h1', label: '昨晚', latitude: 0, longitude: 0 };
    expect(dayItineraryPlaces(day, { startPlace: start }).map((place) => place.placeId)).toEqual([
      'h1',
      's',
      'h2',
    ]);
    expect(expectedDayLegCount(day, { startPlace: start })).toBe(2);
  });

  it('keeps continued lodging as both start and end', () => {
    const hotel = { placeId: 'h', label: '同飯店', latitude: 1, longitude: 1 };
    const day = createTripDay('2026-11-21', {
      stops: [createDayStop({ placeId: 's', label: '景點', latitude: 2, longitude: 2 })],
      lodgingPlace: hotel,
    });
    expect(
      dayItineraryPlaces(day, { startPlace: hotel, endPlace: hotel }).map((place) => place.placeId),
    ).toEqual(['h', 's', 'h']);
    expect(expectedDayLegCount(day, { startPlace: hotel, endPlace: hotel })).toBe(2);
  });

  it('still returns to continued lodging when there are no stops', () => {
    const hotel = { placeId: 'h', label: '同飯店', latitude: 1, longitude: 1 };
    const day = createTripDay('2026-11-21', {
      lodgingPlace: hotel,
    });
    expect(dayItineraryPlaces(day, { startPlace: hotel, endPlace: hotel })).toEqual([
      hotel,
      hotel,
    ]);
    expect(expectedDayLegCount(day, { startPlace: hotel, endPlace: hotel })).toBe(1);
  });

  it('uses rental pickup as day 1 start place', () => {
    const trip = createTrip();
    trip.carRental.pickupPlace = {
      placeId: 'pickup',
      label: '取車地',
      latitude: 0,
      longitude: 0,
    };
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [createDayStop({ placeId: 's', label: '景點', latitude: 1, longitude: 1 })],
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 2, longitude: 2 },
      }),
    ];
    expect(itineraryOptionsForDay(trip, 0).startPlace?.placeId).toBe('pickup');
    expect(
      dayItineraryPlaces(trip.days[0]!, itineraryOptionsForDay(trip, 0)).map(
        (place) => place.placeId,
      ),
    ).toEqual(['pickup', 's', 'h']);
  });

  it('uses return airport as last-day end place', () => {
    const trip = createTrip();
    trip.returnFlight.departureAirportCode = 'CTS';
    trip.returnFlight.departureAirportLabel = '新千歲機場';
    trip.days = [
      createTripDay('2026-11-20', {
        lodgingPlace: { placeId: 'h', label: 'H', latitude: 1, longitude: 1 },
      }),
      createTripDay('2026-11-21', {
        lodgingPlace: { placeId: 'ignored', label: 'X', latitude: 2, longitude: 2 },
      }),
    ];
    expect(dayEndPlace(trip, 1)?.placeId).toBe('airport:CTS');
    expect(itineraryOptionsForDay(trip, 1).endPlace?.label).toBe('新千歲機場');
  });
});

