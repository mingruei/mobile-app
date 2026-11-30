import { createTrip, createTripDay } from '../tripFactory';
import {
  hasConfiguredReturnFlight,
  isReturnDepartureDay,
  resolveReturnAirportPlace,
  resolveReturnCheckInAt,
} from '../returnAirport';

describe('returnAirport', () => {
  it('detects configured return flight and last-day departure', () => {
    const trip = createTrip();
    trip.days = [
      createTripDay('2026-11-20'),
      createTripDay('2026-11-21'),
    ];
    expect(hasConfiguredReturnFlight(trip)).toBe(false);
    expect(isReturnDepartureDay(trip, 1)).toBe(false);

    trip.returnFlight.departureAirportCode = 'CTS';
    expect(hasConfiguredReturnFlight(trip)).toBe(true);
    expect(isReturnDepartureDay(trip, 1)).toBe(true);
    expect(isReturnDepartureDay(trip, 0)).toBe(false);
  });

  it('resolves CTS airport place and check-in fallback', () => {
    const trip = createTrip();
    trip.returnFlight.departureAirportCode = 'CTS';
    trip.returnFlight.departureAirportLabel = '新千歲機場';
    trip.returnFlight.departureAt = '2026-11-22T16:00:00.000+09:00';

    expect(resolveReturnAirportPlace(trip)).toMatchObject({
      placeId: 'airport:CTS',
      label: '新千歲機場',
    });
    expect(resolveReturnCheckInAt(trip.returnFlight)).toBe('2026-11-22T05:00:00.000Z');
  });

  it('does not reuse Saga pickup coords when return airport is Oita', () => {
    const trip = createTrip();
    trip.carRental.pickupPlace = {
      placeId: 'ChIJsagaPickup',
      label: '佐賀機場租車',
      latitude: 33.1497,
      longitude: 130.302,
    };
    trip.returnFlight.departureAirportCode = 'OIT';
    trip.returnFlight.departureAirportLabel = '大分機場';

    const place = resolveReturnAirportPlace(trip);
    expect(place).toMatchObject({
      placeId: 'airport:OIT',
      label: '大分機場',
      latitude: 33.4794,
      longitude: 131.7372,
    });
    expect(place?.placeId).not.toBe('ChIJsagaPickup');
  });
});

