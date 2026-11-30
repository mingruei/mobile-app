/** Shortest-side breakpoint for iPad / iPhone Duo inner display (unlocked orientation). */
export const LARGE_SCREEN_SHORTEST_SIDE = 600;

/** Minimum width for master–detail and two-pane layouts. */
export const WIDE_LAYOUT_MIN_WIDTH = 680;

export const MASTER_PANE_MAX_WIDTH = 420;

export const READABLE_CONTENT_MAX_WIDTH = 720;

export const MODAL_MAX_WIDTH = 360;

export type AdaptiveLayoutMetrics = {
  width: number;
  height: number;
  shortestSide: number;
  longestSide: number;
  isLargeScreen: boolean;
  isWideLayout: boolean;
  masterPaneWidth: number;
  modalMaxWidth: number;
  readableContentMaxWidth: number;
  prefersUnlockedOrientation: boolean;
  galleryThumbnailColumns: number;
};

export function getAdaptiveLayoutMetrics(width: number, height: number): AdaptiveLayoutMetrics {
  const shortestSide = Math.min(width, height);
  const longestSide = Math.max(width, height);
  const isLargeScreen = shortestSide >= LARGE_SCREEN_SHORTEST_SIDE;
  const isWideLayout = width >= WIDE_LAYOUT_MIN_WIDTH;
  const masterPaneWidth = isWideLayout
    ? Math.min(MASTER_PANE_MAX_WIDTH, Math.round(width * 0.38))
    : width;
  const modalMaxWidth = Math.min(MODAL_MAX_WIDTH, Math.max(280, width - 48));
  const readableContentMaxWidth = isWideLayout ? READABLE_CONTENT_MAX_WIDTH : width;
  const galleryThumbnailColumns = width >= 900 ? 6 : width >= WIDE_LAYOUT_MIN_WIDTH ? 5 : 4;

  return {
    width,
    height,
    shortestSide,
    longestSide,
    isLargeScreen,
    isWideLayout,
    masterPaneWidth,
    modalMaxWidth,
    readableContentMaxWidth,
    prefersUnlockedOrientation: isLargeScreen,
    galleryThumbnailColumns,
  };
}
