import {
  mergeProgressMaps,
  mergeProgressMapsPatch,
  normalizeProgressMap,
  serializeProgressMap,
} from '../mergeProgressMap';

describe('mergeProgressMap', () => {
  it('normalizes progress maps and legacy countrySignMagnet', () => {
    const map = normalizeProgressMap({
      '1': {
        kokudoSticker: true,
        otherRoadSign: false,
        countrySignMagnet: true,
        updatedAt: { kokudoSticker: 10, otherRoadSign: 0, countrySignMagnet: 20 },
      },
    });

    expect(map[1]).toEqual({
      kokudoSticker: true,
      otherRoadSign: false,
      hokkaidoKokudoSticker: true,
      updatedAt: {
        kokudoSticker: 10,
        otherRoadSign: 0,
        hokkaidoKokudoSticker: 20,
      },
    });
  });

  it('merges by newer updatedAt per field', () => {
    const left = {
      1: {
        kokudoSticker: true,
        otherRoadSign: false,
        hokkaidoKokudoSticker: false,
        updatedAt: { kokudoSticker: 100, otherRoadSign: 0, hokkaidoKokudoSticker: 0 },
      },
    };
    const right = {
      1: {
        kokudoSticker: false,
        otherRoadSign: true,
        hokkaidoKokudoSticker: true,
        updatedAt: { kokudoSticker: 50, otherRoadSign: 200, hokkaidoKokudoSticker: 200 },
      },
    };

    expect(mergeProgressMaps(left, right)[1]).toEqual({
      kokudoSticker: true,
      otherRoadSign: true,
      hokkaidoKokudoSticker: true,
      updatedAt: { kokudoSticker: 100, otherRoadSign: 200, hokkaidoKokudoSticker: 200 },
    });
  });

  it('patches only ids present in the backup map', () => {
    const base = {
      1: {
        kokudoSticker: true,
        otherRoadSign: false,
        hokkaidoKokudoSticker: false,
        updatedAt: { kokudoSticker: 1, otherRoadSign: 0, hokkaidoKokudoSticker: 0 },
      },
      2: {
        kokudoSticker: false,
        otherRoadSign: true,
        hokkaidoKokudoSticker: false,
        updatedAt: { kokudoSticker: 0, otherRoadSign: 1, hokkaidoKokudoSticker: 0 },
      },
    };
    const patch = {
      1: {
        kokudoSticker: false,
        otherRoadSign: true,
        hokkaidoKokudoSticker: true,
        updatedAt: { kokudoSticker: 9, otherRoadSign: 9, hokkaidoKokudoSticker: 9 },
      },
    };

    const merged = mergeProgressMapsPatch(base, patch);
    expect(merged[1]).toEqual(patch[1]);
    expect(merged[2]).toEqual(base[2]);
  });

  it('serializes progress maps for backup', () => {
    const serialized = serializeProgressMap({
      5: {
        kokudoSticker: true,
        otherRoadSign: false,
        hokkaidoKokudoSticker: false,
        updatedAt: { kokudoSticker: 3, otherRoadSign: 0, hokkaidoKokudoSticker: 0 },
      },
    });

    expect(serialized).toEqual({
      '5': {
        kokudoSticker: true,
        otherRoadSign: false,
        hokkaidoKokudoSticker: false,
        updatedAt: { kokudoSticker: 3, otherRoadSign: 0, hokkaidoKokudoSticker: 0 },
      },
    });
  });
});
