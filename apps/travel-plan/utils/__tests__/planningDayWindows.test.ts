import { createTrip, createTripDay } from '../tripFactory';
import {
  ARRIVAL_AIRPORT_EXIT_MINUTES,
  planningDayWindow,
  sightseeingBudgetMinutes,
} from '../planningDayWindows';

function roundTrip() {
  const trip = createTrip('航班窗口');
  trip.flight.arrivalAirportCode = 'FUK';
  trip.flight.arrivalAirportLabel = '福岡機場';
  trip.flight.arrivalTimeZone = 'Asia/Tokyo';
  trip.flight.arrivalAt = '2026-12-01T14:20:00+09:00';
  trip.returnFlight.departureAirportCode = 'FUK';
  trip.returnFlight.departureAirportLabel = '福岡機場';
  trip.returnFlight.departureTimeZone = 'Asia/Tokyo';
  trip.returnFlight.departureAt = '2026-12-03T16:00:00+09:00';
  trip.returnFlight.checkInAt = '2026-12-03T14:00:00+09:00';
  trip.days = [
    createTripDay('2026-12-01'),
    createTripDay('2026-12-02'),
    createTripDay('2026-12-03'),
  ];
  return trip;
}

describe('planningDayWindows', () => {
  it('starts day 1 after arrival airport exit and ends last day at check-in', () => {
    const trip = roundTrip();
    const day1 = planningDayWindow(trip, 0);
    const mid = planningDayWindow(trip, 1);
    const last = planningDayWindow(trip, 2);

    expect(day1.constrainedBy).toBe('arrival');
    expect(day1.startMinutes).toBe(14 * 60 + 20 + ARRIVAL_AIRPORT_EXIT_MINUTES);
    expect(day1.budgetMinutes).toBe(19 * 60 - day1.startMinutes);

    expect(mid.constrainedBy).toBe('none');
    expect(mid.budgetMinutes).toBe(600);

    expect(last.constrainedBy).toBe('return');
    expect(last.endMinutes).toBe(14 * 60);
    expect(last.budgetMinutes).toBe(14 * 60 - 9 * 60);
  });

  it('does not shrink days when only one flight direction is set', () => {
    const trip = roundTrip();
    trip.returnFlight.departureAirportCode = '';
    trip.returnFlight.departureAirportLabel = '';
    trip.returnFlight.departureAt = null;
    trip.returnFlight.checkInAt = null;
    expect(sightseeingBudgetMinutes(trip, 0)).toBe(600);
    expect(sightseeingBudgetMinutes(trip, 2)).toBe(600);
  });
});
