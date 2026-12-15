import {
  mergeProgressMaps,
  mergeProgressMapsPatch,
  normalizeProgressMap,
  serializeProgressMap,
} from '../mergeProgressMap';

describe('mergeProgressMap', () => {
  it('collapses legacy three-kind progress into one collected flag', () => {
    const map = normalizeProgressMap({
      '1': {
        kokudoSticker: false,
        otherRoadSign: true,
        countrySignMagnet: false,
        updatedAt: { kokudoSticker: 0, otherRoadSign: 20, countrySignMagnet: 0 },
      },
    });

    expect(map[1]).toEqual({
      kokudoSticker: true,
      updatedAt: {
        kokudoSticker: 20,
      },
    });
  });

  it('merges by newer updatedAt', () => {
    const left = {
      1: {
        kokudoSticker: true,
        updatedAt: { kokudoSticker: 100 },
      },
    };
    const right = {
      1: {
        kokudoSticker: false,
        updatedAt: { kokudoSticker: 50 },
      },
    };

    expect(mergeProgressMaps(left, right)[1]).toEqual({
      kokudoSticker: true,
      updatedAt: { kokudoSticker: 100 },
    });
  });

  it('patches only ids present in the backup map', () => {
    const base = {
      1: {
        kokudoSticker: true,
        updatedAt: { kokudoSticker: 1 },
      },
      2: {
        kokudoSticker: false,
        updatedAt: { kokudoSticker: 0 },
      },
    };
    const patch = {
      1: {
        kokudoSticker: false,
        updatedAt: { kokudoSticker: 9 },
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
        updatedAt: { kokudoSticker: 3 },
      },
    });

    expect(serialized).toEqual({
      '5': {
        kokudoSticker: true,
        updatedAt: { kokudoSticker: 3 },
      },
    });
  });
});
