import {
  analyzeStickerOcrLines,
  detectHokkaidoKokudoStickerSignals,
  extractRouteNumberCandidates,
  guessStickerKind,
  isLikelyHokkaidoKokudoSticker,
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

  it('classifies V-Country as kokudo-sticker (国道 + ROUTE)', () => {
    const lines = ['国道', '40', 'ROUTE'];
    expect(guessStickerKind(lines)).toBe('kokudo-sticker');
    expect(analyzeStickerOcrLines(lines, known)).toMatchObject({
      suggestedRef: 40,
      suggestedKind: 'kokudo-sticker',
    });
  });

  it('classifies Hokkaido sheets from label + dual numbers', () => {
    const lines = ['国道', '231', 'ROUTE', '北海道国道ステッカー', 'ROUTE', '231', 'HOKKAIDO'];
    expect(isLikelyHokkaidoKokudoSticker(lines)).toBe(true);
    expect(detectHokkaidoKokudoStickerSignals(lines)).toEqual(
      expect.arrayContaining(['hokkaido-sticker-label', 'hokkaido-english', 'duplicate-route-number']),
    );
    expect(analyzeStickerOcrLines(lines, known)).toMatchObject({
      suggestedRef: 231,
      suggestedKind: 'hokkaido-kokudo-sticker',
    });
  });

  it('classifies roadside-station shields as other-road-sign', () => {
    const lines = ['ROUTE', '40', 'ROADSIDE STASION TESHIO'];
    expect(guessStickerKind(lines)).toBe('other-road-sign');
    expect(analyzeStickerOcrLines(lines, known)).toMatchObject({
      suggestedRef: 40,
      suggestedKind: 'other-road-sign',
    });
  });

  it('treats ROUTE-only shields without 国道 as other-road-sign', () => {
    expect(guessStickerKind(['ROUTE', '12', 'SOME PLACE'])).toBe('other-road-sign');
  });
});
