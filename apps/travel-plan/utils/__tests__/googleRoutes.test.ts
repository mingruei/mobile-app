import { parseDurationSeconds } from '../googleRoutes';

describe('parseDurationSeconds', () => {
  it('parses Google duration strings', () => {
    expect(parseDurationSeconds('3723s')).toBe(3723);
    expect(parseDurationSeconds('0s')).toBe(0);
    expect(parseDurationSeconds('12.7s')).toBe(13);
  });

  it('returns null for invalid values', () => {
    expect(parseDurationSeconds(undefined)).toBeNull();
    expect(parseDurationSeconds('')).toBeNull();
    expect(parseDurationSeconds('PT1H')).toBeNull();
  });
});
