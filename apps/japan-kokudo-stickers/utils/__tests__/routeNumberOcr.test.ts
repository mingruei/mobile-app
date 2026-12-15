import {
  analyzeStickerOcrLines,
  extractRouteNumberCandidates,
  normalizeOcrText,
  pickBestRouteNumber,
} from '../routeNumberOcr';

const known = new Set([1, 5, 38, 40, 101, 227, 231, 450]);

describe('routeNumberOcr', () => {
  it('normalizes fullwidth digits', () => {
    expect(normalizeOcrText('国道３８号')).toBe('国道38号');
  });

  it('prefers 国道N号 pattern', () => {
    expect(pickBestRouteNumber(['V-Country', '国道38号', 'Hokkaido'], known)).toBe(38);
  });

  it('uses a standalone digit line for shield-style stickers', () => {
    expect(pickBestRouteNumber(['1'], known)).toBe(1);
    expect(pickBestRouteNumber(['１０１'], known)).toBe(101);
  });

  it('ranks catalog refs above unknown numbers', () => {
    expect(extractRouteNumberCandidates(['42', '38'], known)[0]).toBe(38);
  });

  it('returns null when nothing looks like a route number', () => {
    expect(pickBestRouteNumber(['Route Log', '国道帳'], known)).toBeNull();
  });

  it('suggests route numbers without distinguishing sticker kinds', () => {
    expect(analyzeStickerOcrLines(['国道', '40', 'ROUTE'], known)).toEqual({
      lines: ['国道', '40', 'ROUTE'],
      suggestedRef: 40,
    });
    expect(
      analyzeStickerOcrLines(
        ['国道', '231', 'ROUTE', '北海道国道ステッカー', 'HOKKAIDO'],
        known,
      ).suggestedRef,
    ).toBe(231);
    expect(
      analyzeStickerOcrLines(['ROUTE', '40', 'ROADSIDE STASION TESHIO'], known).suggestedRef,
    ).toBe(40);
  });
});
