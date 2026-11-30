import type { Trip } from '../../types/trip';
import { createTrip } from '../tripFactory';
import { mergeTripsForSync } from '../tripSync';

function withSyncAt(trip: Trip, updatedAt: string): Trip {
  return {
    ...trip,
    updatedAt,
    syncMeta: { ...trip.syncMeta, updatedAt },
  };
}

describe('mergeTripsForSync', () => {
  it('keeps the newer trip by syncMeta.updatedAt', () => {
    const older = withSyncAt(createTrip('舊版'), '2026-01-01T00:00:00.000Z');
    const newer = withSyncAt(
      { ...createTrip('新版'), id: older.id },
      '2026-01-02T00:00:00.000Z',
    );
    const merged = mergeTripsForSync([older], [newer]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.title).toBe('新版');
  });

  it('unions trips that only exist on one side', () => {
    const local = withSyncAt(createTrip('本機'), '2026-01-01T00:00:00.000Z');
    const remote = withSyncAt(createTrip('雲端'), '2026-01-01T00:00:00.000Z');
    const merged = mergeTripsForSync([local], [remote]);
    expect(merged.map((trip) => trip.title).sort()).toEqual(['本機', '雲端']);
  });
});
