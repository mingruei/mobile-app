import { matchMustVisit } from '../mustVisit';

describe('matchMustVisit', () => {
  const places = [
    { placeId: '1', label: '府内城跡', latitude: 1, longitude: 1 },
    { placeId: '2', label: '崇福寺 山門（旧福岡城門）', latitude: 1, longitude: 1 },
    { placeId: '3', label: '福岡城', latitude: 1, longitude: 1 },
  ];

  it('matches patterns and avoids 旧福岡城門 for 福岡城', () => {
    const result = matchMustVisit(places, ['府内城跡', '福岡城', '不存在']);
    expect(result.matched.map((m) => m.label)).toEqual(['府内城跡', '福岡城']);
    expect(result.unmatched).toEqual(['不存在']);
    expect(result.placeIndexes.has(2)).toBe(true);
  });
});
