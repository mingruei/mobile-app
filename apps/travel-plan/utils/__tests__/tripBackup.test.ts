import { exportTripsBackup } from '../tripBackup';
import {
  buildTripBackupDocument,
  parseTripBackupJson,
  serializeTripBackup,
  TRIP_BACKUP_FORMAT_VERSION,
} from '../tripBackupFormat';
import { createTrip } from '../tripFactory';

describe('tripBackupFormat', () => {
  it('round-trips a versioned backup document', () => {
    const trips = [createTrip('北海道'), createTrip('關西')];
    const document = buildTripBackupDocument(trips, new Date('2026-11-14T01:00:00.000Z'));
    expect(document.formatVersion).toBe(TRIP_BACKUP_FORMAT_VERSION);
    expect(document.trips).toHaveLength(2);

    const raw = serializeTripBackup(document);
    expect(raw.includes('\n  ')).toBe(false);
    const parsed = parseTripBackupJson(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.title).toBe('北海道');
    expect(parsed[1]?.title).toBe('關西');
  });

  it('accepts a raw trips array for convenience', () => {
    const trips = [createTrip('測試')];
    const parsed = parseTripBackupJson(JSON.stringify(trips));
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.title).toBe('測試');
  });

  it('rejects unsupported future format versions', () => {
    expect(() =>
      parseTripBackupJson(
        JSON.stringify({
          formatVersion: 99,
          trips: [],
        }),
      ),
    ).toThrow(/不支援的備份版本/);
  });
});

describe('exportTripsBackup', () => {
  it('reports sharing after the JSON file is prepared', async () => {
    const phases: string[] = [];
    const result = await exportTripsBackup([createTrip('測試')], {
      onProgress: (phase) => phases.push(phase),
    });
    expect(phases).toEqual(['preparing', 'sharing']);
    expect(result.tripCount).toBe(1);
    expect(result.fileName).toMatch(/^travel-plan-backup-.*\.json$/);
  });
});
