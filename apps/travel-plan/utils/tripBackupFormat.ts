import type { Trip } from '../types/trip';
import { parseTrips } from './tripStorage';

export const TRIP_BACKUP_FORMAT_VERSION = 1;
export const TRIP_BACKUP_BUNDLE_ID = 'com.invisibleworkshop.triplo';

export type TripBackupDocument = {
  formatVersion: number;
  bundleIdentifier: string;
  exportedAt: string;
  trips: Trip[];
};

export class TripBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TripBackupError';
  }
}

export function buildTripBackupDocument(trips: Trip[], now = new Date()): TripBackupDocument {
  return {
    formatVersion: TRIP_BACKUP_FORMAT_VERSION,
    bundleIdentifier: TRIP_BACKUP_BUNDLE_ID,
    exportedAt: now.toISOString(),
    trips,
  };
}

export function serializeTripBackup(document: TripBackupDocument): string {
  // Compact JSON keeps export fast even with many cached route legs.
  return `${JSON.stringify(document)}\n`;
}

export function parseTripBackupJson(raw: string): Trip[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new TripBackupError('備份檔不是有效的 JSON');
  }

  // Accept either our versioned document or a raw trips array (legacy / quick dump).
  if (Array.isArray(parsed)) {
    const trips = parseTrips(JSON.stringify(parsed));
    if (trips.length === 0 && parsed.length > 0) {
      throw new TripBackupError('備份檔內沒有可讀取的行程');
    }
    return trips;
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new TripBackupError('備份格式無法辨識');
  }

  const record = parsed as Record<string, unknown>;
  const formatVersion = record.formatVersion;
  if (typeof formatVersion === 'number' && formatVersion > TRIP_BACKUP_FORMAT_VERSION) {
    throw new TripBackupError(`不支援的備份版本（${formatVersion}）`);
  }

  const tripsRaw = record.trips;
  if (!Array.isArray(tripsRaw)) {
    throw new TripBackupError('備份檔缺少 trips 欄位');
  }

  const trips = parseTrips(JSON.stringify(tripsRaw));
  if (trips.length === 0 && tripsRaw.length > 0) {
    throw new TripBackupError('備份檔內沒有可讀取的行程');
  }
  return trips;
}

export function backupFileName(now = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `travel-plan-backup-${stamp}.json`;
}
