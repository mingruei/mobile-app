/** Shortest-side breakpoint for iPad / foldable inner display (unlocked orientation). */
export const LARGE_SCREEN_SHORTEST_SIDE = 600;

/** Minimum width for master–detail and two-pane layouts (Duo span, iPad). */
export const WIDE_LAYOUT_MIN_WIDTH = 680;

/** Very wide windows (iPad landscape, desktop-class). */
export const EXTRA_WIDE_LAYOUT_MIN_WIDTH = 1000;

export const MASTER_PANE_MAX_WIDTH = 420;

export const READABLE_CONTENT_MAX_WIDTH = 720;

export const READABLE_CONTENT_MAX_WIDTH_EXTRA = 880;

export const MODAL_MAX_WIDTH = 420;

export type AdaptiveLayoutMetrics = {
  width: number;
  height: number;
  shortestSide: number;
  longestSide: number;
  isLargeScreen: boolean;
  isWideLayout: boolean;
  isExtraWide: boolean;
  masterPaneWidth: number;
  modalMaxWidth: number;
  readableContentMaxWidth: number;
  contentPadding: number;
  /** Suggested OSM map height in day browse / edit. */
  dayMapHeight: number;
  prefersUnlockedOrientation: boolean;
  galleryThumbnailColumns: number;
};

export function getAdaptiveLayoutMetrics(width: number, height: number): AdaptiveLayoutMetrics {
  const shortestSide = Math.min(width, height);
  const longestSide = Math.max(width, height);
  const isLargeScreen = shortestSide >= LARGE_SCREEN_SHORTEST_SIDE;
  const isWideLayout = width >= WIDE_LAYOUT_MIN_WIDTH;
  const isExtraWide = width >= EXTRA_WIDE_LAYOUT_MIN_WIDTH;
  const masterPaneWidth = isWideLayout
    ? Math.min(MASTER_PANE_MAX_WIDTH, Math.max(300, Math.round(width * 0.34)))
    : width;
  const modalMaxWidth = Math.min(MODAL_MAX_WIDTH, Math.max(300, width - 48));
  const readableContentMaxWidth = !isWideLayout
    ? width
    : isExtraWide
      ? READABLE_CONTENT_MAX_WIDTH_EXTRA
      : READABLE_CONTENT_MAX_WIDTH;
  const contentPadding = isExtraWide ? 24 : isWideLayout ? 20 : 16;
  const dayMapHeight = isExtraWide ? 320 : isWideLayout ? 280 : 220;
  const galleryThumbnailColumns = isExtraWide ? 6 : isWideLayout ? 5 : 4;

  return {
    width,
    height,
    shortestSide,
    longestSide,
    isLargeScreen,
    isWideLayout,
    isExtraWide,
    masterPaneWidth,
    modalMaxWidth,
    readableContentMaxWidth,
    contentPadding,
    dayMapHeight,
    prefersUnlockedOrientation: isLargeScreen,
    galleryThumbnailColumns,
  };
}
