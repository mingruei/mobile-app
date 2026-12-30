import { createDayStop, createTrip, createTripDay } from '../tripFactory';
import {
  applyDownloadedTripShare,
  classifyTripShareRemoteSource,
  computeTripShareExpiredDt,
  computeTripShareTtlHoursUntilTripEnd,
  resolveTripShareTtlHours,
  tripShareRemoteSourceLabel,
  TRIP_SHARE_TTL_HOURS,
  withShareRemoteId,
  type DownloadedTripShare,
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

describe('applyDownloadedTripShare', () => {
  const checksum = 'a'.repeat(64);

  function downloaded(trip: ReturnType<typeof createTrip>): DownloadedTripShare {
    return {
      trip: withShareRemoteId(trip, checksum),
      checksum,
      uploaderId: 'other-user',
      remoteSource: 'other_device',
      createdAt: '2026-12-01T00:00:00.000Z',
      expiredDt: '2026-12-10T00:00:00.000Z',
    };
  }

  it('adds a share that is not already on this device', () => {
    const local = createTrip('本機行程');
    const remote = createTrip('分享行程');
    const result = applyDownloadedTripShare([local], downloaded(remote));
    expect(result.status).toBe('added');
    if (result.status !== 'added') return;
    expect(result.trips.map((trip) => trip.id).sort()).toEqual(
      [local.id, remote.id].sort(),
    );
    expect(result.trip.syncMeta.remoteId).toBe(checksum);
  });

  it('does not overwrite a diverged local copy when the same share is downloaded again', () => {
    const local = createTrip('本機行程');
    local.days = [
      createTripDay('2026-12-01', {
        stops: [
          createDayStop({
            placeId: 'p:local',
            label: '本機景點',
            latitude: 25,
            longitude: 121,
          }),
        ],
      }),
    ];
    const remote = createTrip('雲端行程');
    remote.id = local.id;
    remote.days = [
      createTripDay('2026-12-01', {
        stops: [
          createDayStop({
            placeId: 'p:remote',
            label: '雲端景點',
            latitude: 35,
            longitude: 139,
          }),
        ],
      }),
    ];
    remote.updatedAt = '2026-12-28T00:00:00.000Z';
    remote.syncMeta = { ...remote.syncMeta, updatedAt: remote.updatedAt };

    const result = applyDownloadedTripShare(
      [withShareRemoteId(local, checksum)],
      downloaded(remote),
    );
    expect(result.status).toBe('needs_resolve');
    if (result.status !== 'needs_resolve') return;
    expect(result.mode).toBe('pull');
    expect(result.local.days[0]?.stops[0]?.place?.label).toBe('本機景點');
    expect(result.remote.days[0]?.stops[0]?.place?.label).toBe('雲端景點');
    expect(result.diffs.length).toBeGreaterThan(0);
  });

  it('keeps the local itinerary when a re-download matches current content', () => {
    const local = createTrip('相同行程');
    const remote = { ...local, title: local.title };
    const result = applyDownloadedTripShare(
      [local],
      downloaded(remote),
    );
    expect(result.status).toBe('unchanged');
    if (result.status !== 'unchanged') return;
    expect(result.trip.id).toBe(local.id);
    expect(result.trip.syncMeta.remoteId).toBe(checksum);
    expect(result.trips).toHaveLength(1);
  });
});
