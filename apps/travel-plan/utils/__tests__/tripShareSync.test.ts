import { createTrip } from '../tripFactory';
import {
  classifyTripShareRemoteSource,
  computeTripShareExpiredDt,
  computeTripShareTtlHoursUntilTripEnd,
  resolveTripShareTtlHours,
  tripShareRemoteSourceLabel,
  TRIP_SHARE_TTL_HOURS,
  withShareRemoteId,
} from '../tripShareSync';

describe('tripShareSync expiry', () => {
  it('defaults TTL to 72 hours', () => {
    expect(TRIP_SHARE_TTL_HOURS).toBe(72);
  });

  it('computes expired_dt from a fixed start time', () => {
    const from = new Date('2026-11-19T00:00:00.000Z');
    expect(computeTripShareExpiredDt(from)).toBe('2026-11-22T00:00:00.000Z');
    expect(computeTripShareExpiredDt(from, 24)).toBe('2026-11-20T00:00:00.000Z');
  });

  it('extends TTL to trip end when cloud sync is on', () => {
    const from = new Date('2026-11-28T02:00:00');
    const hours = computeTripShareTtlHoursUntilTripEnd(
      { endDate: '2026-11-30' },
      from,
    );
    expect(hours).toBeGreaterThan(24);
    expect(resolveTripShareTtlHours({ endDate: '2026-11-30' }, true, from)).toBe(
      hours,
    );
    expect(resolveTripShareTtlHours({ endDate: '2026-11-30' }, false, from)).toBe(
      72,
    );
  });

  it('falls back to 72h when trip already ended', () => {
    const from = new Date('2026-12-05T12:00:00');
    expect(computeTripShareTtlHoursUntilTripEnd({ endDate: '2026-11-30' }, from)).toBeNull();
    expect(resolveTripShareTtlHours({ endDate: '2026-11-30' }, true, from)).toBe(72);
  });

  it('stamps remoteId onto syncMeta', () => {
    const trip = createTrip('分享');
    const next = withShareRemoteId(trip, 'a'.repeat(64));
    expect(next.syncMeta.remoteId).toBe('a'.repeat(64));
  });

  it('classifies cloud uploader as this device or other device', () => {
    expect(classifyTripShareRemoteSource('user-a', 'user-a')).toBe('this_device');
    expect(classifyTripShareRemoteSource('user-a', 'user-b')).toBe('other_device');
    expect(classifyTripShareRemoteSource(null, 'user-a')).toBe('unknown');
    expect(tripShareRemoteSourceLabel('this_device')).toContain('此裝置');
    expect(tripShareRemoteSourceLabel('other_device')).toContain('其他裝置');
  });

  it('documents same-device policy: skip resolve UI on explicit sync', () => {
    // mergeAndPush short-circuits when remoteSource === 'this_device'
    // (covered by classifyTripShareRemoteSource + tripShareSync control flow).
    expect(classifyTripShareRemoteSource('same', 'same')).toBe('this_device');
  });
});
