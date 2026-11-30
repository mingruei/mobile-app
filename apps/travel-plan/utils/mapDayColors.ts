import type { PlaceDayAssignment } from './kmlItineraryPlan';
import { isAssignedDayIndex } from './kmlItineraryPlan';

/** Distinct colors for Day chips / OSM markers (index = dayIndex). */
export const MAP_DAY_COLORS = [
  '#0B6E99',
  '#147D64',
  '#CB6E17',
  '#7C3AED',
  '#BE185D',
  '#0F766E',
  '#B45309',
  '#1D4ED8',
] as const;

export const MAP_DISCARD_COLOR = '#627D98';
/** 「？」備用地點 */
export const MAP_PENDING_COLOR = '#D97706';
export const MAP_ANCHOR_COLOR = '#102A43';

export function colorForDayAssignment(
  assignment: PlaceDayAssignment | undefined,
): string {
  if (assignment === 'pending') {
    return MAP_PENDING_COLOR;
  }
  if (!isAssignedDayIndex(assignment)) {
    return MAP_DISCARD_COLOR;
  }
  return MAP_DAY_COLORS[assignment % MAP_DAY_COLORS.length]!;
}
