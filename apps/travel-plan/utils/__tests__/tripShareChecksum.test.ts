import {
  buildTripSharePayload,
  canonicalizeJson,
  formatShareChecksumForDisplay,
  isValidShareChecksum,
  normalizeShareChecksum,
  serializeTripSharePayload,
} from '../tripShareChecksum';
import { createTrip } from '../tripFactory';

describe('tripShareChecksum', () => {
  it('normalizes and validates checksum strings', () => {
    const raw = 'A'.repeat(64);
    expect(normalizeShareChecksum(`  ${raw.slice(0, 8)}-${raw.slice(8)}  `)).toHaveLength(64);
    expect(isValidShareChecksum(raw.toLowerCase())).toBe(true);
    expect(isValidShareChecksum('short')).toBe(false);
  });

  it('formats checksum for display in 8-char groups', () => {
    const checksum = 'abcdef0123456789'.repeat(4);
    expect(formatShareChecksumForDisplay(checksum)).toMatch(
      /^[a-f0-9]{8}(-[a-f0-9]{8}){7}$/,
    );
  });

  it('builds a stable share payload without syncMeta or checklist', () => {
    const trip = createTrip('測試分享');
    const payload = buildTripSharePayload(trip);
    expect(payload).not.toHaveProperty('syncMeta');
    expect(payload).not.toHaveProperty('preTripChecklist');
    expect(payload.title).toBe('測試分享');
    expect(payload.days).toBeDefined();
    expect(serializeTripSharePayload(payload)).toContain('測試分享');
  });

  it('canonicalizes key order like Postgres jsonb round-trip', () => {
    const a = { z: 1, a: { c: 3, b: 2 }, list: [{ y: 1, x: 0 }] };
    const b = { a: { b: 2, c: 3 }, list: [{ x: 0, y: 1 }], z: 1 };
    expect(serializeTripSharePayload(a)).toBe(serializeTripSharePayload(b));
    expect(canonicalizeJson(a)).toEqual(b);
  });
});
