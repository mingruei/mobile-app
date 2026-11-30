import {
  EXTRA_WIDE_LAYOUT_MIN_WIDTH,
  getAdaptiveLayoutMetrics,
  LARGE_SCREEN_SHORTEST_SIDE,
  WIDE_LAYOUT_MIN_WIDTH,
} from '../adaptiveLayout';

describe('getAdaptiveLayoutMetrics', () => {
  it('treats iPhone cover display as compact portrait', () => {
    const metrics = getAdaptiveLayoutMetrics(393, 852);

    expect(metrics.isLargeScreen).toBe(false);
    expect(metrics.isWideLayout).toBe(false);
    expect(metrics.isExtraWide).toBe(false);
    expect(metrics.prefersUnlockedOrientation).toBe(false);
    expect(metrics.galleryThumbnailColumns).toBe(4);
    expect(metrics.dayMapHeight).toBe(220);
    expect(metrics.contentPadding).toBe(16);
  });

  it('treats unfolded wide inner display as large and wide', () => {
    const metrics = getAdaptiveLayoutMetrics(820, 1180);

    expect(metrics.isLargeScreen).toBe(true);
    expect(metrics.isWideLayout).toBe(true);
    expect(metrics.isExtraWide).toBe(false);
    expect(metrics.prefersUnlockedOrientation).toBe(true);
    expect(metrics.masterPaneWidth).toBeLessThanOrEqual(420);
    expect(metrics.masterPaneWidth).toBeGreaterThanOrEqual(300);
    expect(metrics.galleryThumbnailColumns).toBe(5);
    expect(metrics.dayMapHeight).toBe(280);
    expect(metrics.contentPadding).toBe(20);
  });

  it('treats iPad landscape as extra wide', () => {
    const metrics = getAdaptiveLayoutMetrics(1180, 820);

    expect(metrics.isWideLayout).toBe(true);
    expect(metrics.isExtraWide).toBe(true);
    expect(metrics.dayMapHeight).toBe(320);
    expect(metrics.contentPadding).toBe(24);
    expect(metrics.galleryThumbnailColumns).toBe(6);
    expect(metrics.readableContentMaxWidth).toBe(880);
  });

  it('supports split-view half width without falsely unlocking orientation', () => {
    const metrics = getAdaptiveLayoutMetrics(400, 852);

    expect(metrics.isWideLayout).toBe(false);
    expect(metrics.isLargeScreen).toBe(false);
  });

  it('exports stable breakpoint constants', () => {
    expect(LARGE_SCREEN_SHORTEST_SIDE).toBe(600);
    expect(WIDE_LAYOUT_MIN_WIDTH).toBe(680);
    expect(EXTRA_WIDE_LAYOUT_MIN_WIDTH).toBe(1000);
  });
});
