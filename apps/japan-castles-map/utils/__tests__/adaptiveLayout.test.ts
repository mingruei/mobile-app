import {
  getAdaptiveLayoutMetrics,
  LARGE_SCREEN_SHORTEST_SIDE,
  WIDE_LAYOUT_MIN_WIDTH,
} from '../adaptiveLayout';

describe('getAdaptiveLayoutMetrics', () => {
  it('treats iPhone cover display as compact portrait', () => {
    const metrics = getAdaptiveLayoutMetrics(393, 852);

    expect(metrics.isLargeScreen).toBe(false);
    expect(metrics.isWideLayout).toBe(false);
    expect(metrics.prefersUnlockedOrientation).toBe(false);
    expect(metrics.galleryThumbnailColumns).toBe(4);
  });

  it('treats unfolded wide inner display as large and wide', () => {
    const metrics = getAdaptiveLayoutMetrics(820, 1180);

    expect(metrics.isLargeScreen).toBe(true);
    expect(metrics.isWideLayout).toBe(true);
    expect(metrics.prefersUnlockedOrientation).toBe(true);
    expect(metrics.masterPaneWidth).toBeLessThanOrEqual(420);
    expect(metrics.galleryThumbnailColumns).toBe(5);
  });

  it('supports split-view half width without falsely unlocking orientation', () => {
    const metrics = getAdaptiveLayoutMetrics(400, 852);

    expect(metrics.isWideLayout).toBe(false);
    expect(metrics.isLargeScreen).toBe(false);
  });

  it('uses more gallery columns on very wide layouts', () => {
    const metrics = getAdaptiveLayoutMetrics(960, 1200);

    expect(metrics.galleryThumbnailColumns).toBe(6);
  });

  it('exports stable breakpoint constants', () => {
    expect(LARGE_SCREEN_SHORTEST_SIDE).toBe(600);
    expect(WIDE_LAYOUT_MIN_WIDTH).toBe(680);
  });
});
