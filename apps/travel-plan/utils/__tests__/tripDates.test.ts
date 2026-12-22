import { emptyFlight, createTrip, createTripDay, createDayStop } from '../tripFactory';
import {
  applyOutboundFlightDates,
  applyReturnFlightDates,
  applyTripDateRange,
  dateOnlyFromIso,
  enumerateInclusiveDates,
  inferTripDateRangeFromDays,
  normalizeTripDateRange,
  syncDaysToDateRange,
} from '../tripDates';

describe('tripDates', () => {
  it('enumerates inclusive local dates and swaps inverted ranges', () => {
    expect(enumerateInclusiveDates('2026-11-20', '2026-11-22')).toEqual([
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ]);
    expect(normalizeTripDateRange('2026-11-22', '2026-11-20')).toEqual({
      startDate: '2026-11-20',
      endDate: '2026-11-22',
    });
  });

  it('preserves day content when syncing a wider range', () => {
    const existing = [
      createTripDay('2026-11-20', { startTime: '09:00' }),
      createTripDay('2026-11-21'),
    ];
    const synced = syncDaysToDateRange(existing, '2026-11-20', '2026-11-22');
    expect(synced.map((day) => day.date)).toEqual([
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ]);
    expect(synced[0]?.id).toBe(existing[0]?.id);
    expect(synced[0]?.startTime).toBe('09:00');
    expect(synced[2]?.stops).toEqual([]);
  });

  it('uses the departure airport calendar date, not the phone timezone', () => {
    // 2026-12-05 18:00 America/Los_Angeles == 2026-12-06 10:00 Asia/Taipei.
    expect(dateOnlyFromIso('2026-12-06T02:00:00.000Z', 'America/Los_Angeles')).toBe(
      '2026-12-05',
    );
    // 2026-12-01 00:30 Asia/Tokyo == 2026-11-30 23:30 Asia/Taipei.
    expect(dateOnlyFromIso('2026-11-30T15:30:00.000Z', 'Asia/Tokyo')).toBe('2026-12-01');
  });

  it('does not drop itinerary days when a US evening flight is saved on a Taipei phone', () => {
    let trip = createTrip('LA');
    trip = applyTripDateRange(trip, '2026-12-05', '2026-12-10');
    trip.days = trip.days.map((day) => ({
      ...day,
      stops: [
        createDayStop(
          {
            placeId: `place-${day.date}`,
            label: `Stop ${day.date}`,
            latitude: 34.05,
            longitude: -118.25,
          },
          { id: `stop-${day.date}` },
        ),
      ],
    }));
    const flight = emptyFlight();
    flight.departureAt = '2026-12-06T02:00:00.000Z';
    flight.departureTimeZone = 'America/Los_Angeles';

    const next = applyOutboundFlightDates(trip, flight);
    expect(next.startDate).toBe('2026-12-05');
    expect(next.endDate).toBe('2026-12-10');
    expect(next.days.map((day) => day.date)).toEqual([
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
    expect(next.days[0]?.stops).toHaveLength(1);
  });

  it('sets start from outbound flight and expands days', () => {
    const trip = createTrip('測試');
    trip.startDate = '2026-11-01';
    trip.endDate = '2026-11-01';
    trip.days = [createTripDay('2026-11-01')];
    const flight = emptyFlight();
    flight.departureAt = '2026-12-01T01:00:00.000Z';

    const next = applyOutboundFlightDates(trip, flight);
    expect(next.startDate).toBe(dateOnlyFromIso(flight.departureAt));
    expect(next.endDate).toBe(next.startDate);
    expect(next.days).toHaveLength(1);
    expect(next.days[0]?.date).toBe(next.startDate);
    expect(next.flight.departureAt).toBe(flight.departureAt);
  });

  it('sets end from return flight without shrinking an earlier start', () => {
    let trip = createTrip('測試');
    trip = applyTripDateRange(trip, '2026-12-01', '2026-12-01');
    const returnFlight = emptyFlight();
    returnFlight.departureAt = '2026-12-05T08:00:00.000Z';

    const next = applyReturnFlightDates(trip, returnFlight);
    expect(next.startDate).toBe('2026-12-01');
    expect(next.endDate).toBe(dateOnlyFromIso(returnFlight.departureAt));
    expect(next.days.map((day) => day.date)[0]).toBe('2026-12-01');
    expect(next.days.at(-1)?.date).toBe(next.endDate);
  });

  it('annotates 個人藥品 spare days when trip length changes', () => {
    let trip = createTrip('測試');
    expect(
      trip.preTripChecklist.sections
        .find((section) => section.id === 'luggageGear')
        ?.items.some((item) => item.label === '個人藥品（1＋2~5 天備分）'),
    ).toBe(true);

    trip = applyTripDateRange(trip, '2026-12-01', '2026-12-05');
    expect(trip.days).toHaveLength(5);
    expect(
      trip.preTripChecklist.sections
        .find((section) => section.id === 'luggageGear')
        ?.items.some((item) => item.label === '個人藥品（5＋2~5 天備分）'),
    ).toBe(true);
  });

  it('infers range from existing days for legacy backups', () => {
    expect(
      inferTripDateRangeFromDays([
        createTripDay('2026-11-22'),
        createTripDay('2026-11-20'),
      ]),
    ).toEqual({ startDate: '2026-11-20', endDate: '2026-11-22' });
  });
});
