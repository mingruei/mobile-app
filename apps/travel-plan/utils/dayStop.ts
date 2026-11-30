import type { PlaceRef } from '../types/place';
import type { DayStop, DayStopKind } from '../types/trip';

export function isTimeBlockStop(stop: Pick<DayStop, 'kind'>): boolean {
  return stop.kind === 'time_block';
}

export function isPlaceStop(
  stop: Pick<DayStop, 'kind' | 'place'>,
): stop is DayStop & { kind: 'place'; place: PlaceRef } {
  return stop.kind !== 'time_block' && stop.place != null;
}

export function stopDisplayLabel(stop: Pick<DayStop, 'kind' | 'title' | 'areaLabel' | 'place'>): string {
  if (stop.kind === 'time_block') {
    const title = stop.title.trim() || '時段';
    const area = stop.areaLabel.trim();
    return area ? `${title}（${area}）` : title;
  }
  return stop.place?.label?.trim() || stop.title.trim() || '景點';
}

export function normalizeDayStopKind(value: unknown): DayStopKind {
  return value === 'time_block' ? 'time_block' : 'place';
}
