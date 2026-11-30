import { getRouteLines } from '../routeGeometry';

describe('getRouteLines', () => {
  it('returns empty array when geometry is missing', () => {
    expect(getRouteLines(99999)).toEqual([]);
  });
});
