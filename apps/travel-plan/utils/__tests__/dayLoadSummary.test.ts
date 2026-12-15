import { createTrip, createTripDay, createDayStop } from '../tripFactory';
import { summarizeDayLoad, formatDayLoadHint } from '../dayLoadSummary';

describe('summarizeDayLoad', () => {
  it('sums dwell and buffered drive from cached legs', () => {
    const trip = createTrip('負載');
    const hotel = {
      placeId: 'h',
      label: '宿',
      latitude: 33.24,
      longitude: 131.61,
    };
    const stop = createDayStop(
      { placeId: 'p', label: '景點', latitude: 33.25, longitude: 131.62 },
      { dwellMinutes: 90 },
    );
    trip.days = [
      createTripDay('2026-12-01', {
        lodgingPlace: hotel,
        stops: [stop],
        legs: [
          {
            durationSeconds: 1800,
            distanceMeters: 10000,
            fetchedAt: new Date().toISOString(),
          },
          {
            durationSeconds: 600,
            distanceMeters: 3000,
            fetchedAt: new Date().toISOString(),
          },
        ],
      }),
    ];
    trip.carRental.pickupPlace = {
      placeId: 'start',
      label: '起點',
      latitude: 33.48,
      longitude: 131.74,
    };

    const summary = summarizeDayLoad(trip, 0, {
      dayBudgetMinutes: 100,
      driveBufferRatio: 0.1,
    });
    // 40 raw drive min * 1.1 = 44 + 90 dwell = 134
    expect(summary.driveMinutesRaw).toBe(40);
    expect(summary.driveMinutesBuffered).toBe(44);
    expect(summary.dwellMinutes).toBe(90);
    expect(summary.dayLoadMinutes).toBe(134);
    expect(summary.overBudget).toBe(true);
    expect(formatDayLoadHint(summary)).toMatch(/過長/);
  });
});
