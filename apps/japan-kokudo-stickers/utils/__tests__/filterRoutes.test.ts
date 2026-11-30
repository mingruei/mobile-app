import { filterRoutes } from '../filterRoutes';
import type { HighwayRoute } from '../../types/route';

const routes: HighwayRoute[] = [
  {
    id: 1,
    ref: 1,
    nameJa: '国道1号',
    nameZh: '國道1號',
    prefectures: ['東京都', '神奈川県'],
    supportsHokkaidoKokudoSticker: false,
  },
  {
    id: 5,
    ref: 5,
    nameJa: '国道5号',
    nameZh: '國道5號',
    prefectures: ['北海道'],
    supportsHokkaidoKokudoSticker: true,
  },
  {
    id: 101,
    ref: 101,
    nameJa: '国道101号',
    nameZh: '國道101號',
    prefectures: [],
    supportsHokkaidoKokudoSticker: false,
  },
];

describe('filterRoutes', () => {
  it('filters by Hokkaido region', () => {
    const result = filterRoutes(routes, {
      regionId: 'hokkaido',
      prefecture: null,
      nameQuery: '',
      progressFilter: 'all',
      progressMap: {},
    });
    expect(result.map((route) => route.ref)).toEqual([5]);
  });

  it('filters by sticker progress', () => {
    const result = filterRoutes(routes, {
      regionId: null,
      prefecture: null,
      nameQuery: '',
      progressFilter: 'has-kokudo-sticker',
      progressMap: {
        1: {
          kokudoSticker: true,
          otherRoadSign: false,
          hokkaidoKokudoSticker: false,
          updatedAt: {
            kokudoSticker: 1,
            otherRoadSign: 0,
            hokkaidoKokudoSticker: 0,
          },
        },
      },
    });
    expect(result.map((route) => route.ref)).toEqual([1]);
  });

  it('matches route number query', () => {
    const result = filterRoutes(routes, {
      regionId: null,
      prefecture: null,
      nameQuery: '101',
      progressFilter: 'all',
      progressMap: {},
    });
    expect(result.map((route) => route.ref)).toEqual([101]);
  });
});
