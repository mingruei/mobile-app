import { getRouteEndpointLabels, getRouteViaLabels, stripHokkaidoPrefix } from '../routePlaceLabels';
import type { HighwayRoute } from '../../types/route';

const hokkaidoRoute: HighwayRoute = {
  id: 5,
  ref: 5,
  nameJa: '国道5号',
  nameZh: '國道5號',
  fromJa: '北海道函館市',
  toJa: '北海道札幌市中央区',
  prefectures: ['北海道'],
  viaPlaces: ['函館市', '七飯町', '札幌市中央区'],
  supportsHokkaidoKokudoSticker: true,
};

const mainlandRoute: HighwayRoute = {
  id: 1,
  ref: 1,
  nameJa: '国道1号',
  nameZh: '國道1號',
  fromJa: '東京都中央区',
  toJa: '大阪府大阪市北区',
  prefectures: ['東京都', '神奈川県'],
  viaPlaces: [],
  supportsHokkaidoKokudoSticker: false,
};

describe('routePlaceLabels', () => {
  it('strips Hokkaido prefix from endpoints', () => {
    expect(stripHokkaidoPrefix('北海道函館市')).toBe('函館市');
    expect(getRouteEndpointLabels(hokkaidoRoute)).toEqual({
      from: '函館市',
      to: '札幌市中央区',
    });
  });

  it('uses municipalities for Hokkaido via labels', () => {
    expect(getRouteViaLabels(hokkaidoRoute, (name) => name)).toEqual([
      '函館市',
      '七飯町',
      '札幌市中央区',
    ]);
  });

  it('uses prefectures for mainland via labels', () => {
    expect(getRouteViaLabels(mainlandRoute, (name) => `L:${name}`)).toEqual([
      'L:東京都',
      'L:神奈川県',
    ]);
  });
});
