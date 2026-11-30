import type { PlaceRef } from '../types/place';
import type { DayStop, ShoppingListItem, Trip } from '../types/trip';
import { createId } from './id';
import { placesLikelySame } from './kmlScheduledMatch';

export type ShoppingListDraft = {
  name: string;
  estimatedAmount: number | null;
  notes: string;
  place: PlaceRef | null;
};

export function createShoppingListItem(
  draft: ShoppingListDraft,
  options?: {
    id?: string;
    done?: boolean;
    actualAmount?: number | null;
  },
): ShoppingListItem {
  return {
    id: options?.id ?? createId('shop'),
    name: draft.name.trim(),
    estimatedAmount: draft.estimatedAmount,
    actualAmount: options?.actualAmount ?? null,
    done: options?.done ?? false,
    notes: draft.notes.trim(),
    place: draft.place,
  };
}

export function upsertShoppingListItem(
  list: readonly ShoppingListItem[],
  item: ShoppingListItem,
): ShoppingListItem[] {
  const index = list.findIndex((entry) => entry.id === item.id);
  if (index < 0) {
    return [...list, item];
  }
  const next = list.slice();
  next[index] = item;
  return next;
}

export function removeShoppingListItem(
  list: readonly ShoppingListItem[],
  itemId: string,
): ShoppingListItem[] {
  return list.filter((entry) => entry.id !== itemId);
}

export function toggleShoppingListItemDone(
  list: readonly ShoppingListItem[],
  itemId: string,
): ShoppingListItem[] {
  return list.map((item) =>
    item.id === itemId ? { ...item, done: !item.done } : item,
  );
}

export function setShoppingListItemActualAmount(
  list: readonly ShoppingListItem[],
  itemId: string,
  actualAmount: number | null,
): ShoppingListItem[] {
  return list.map((item) =>
    item.id === itemId ? { ...item, actualAmount } : item,
  );
}

export function parseEstimatedAmountInput(raw: string): number | null {
  const trimmed = raw.trim().replace(/,/g, '');
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

export function formatEstimatedAmount(amount: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return '';
  if (Number.isInteger(amount)) return String(amount);
  return amount.toFixed(2).replace(/\.?0+$/, '');
}

export function formatEstimatedAmountDisplay(amount: number | null): string {
  const formatted = formatEstimatedAmount(amount);
  return formatted ? `約 ${formatted}` : '未填預估';
}

export function formatActualAmountDisplay(amount: number | null): string {
  const formatted = formatEstimatedAmount(amount);
  return formatted ? `實付 ${formatted}` : '未填實付';
}

export function sumShoppingListEstimated(
  list: readonly ShoppingListItem[],
): number | null {
  let total = 0;
  let hasAmount = false;
  for (const item of list) {
    if (item.estimatedAmount == null) continue;
    hasAmount = true;
    total += item.estimatedAmount;
  }
  if (!hasAmount) return null;
  return Math.round(total * 100) / 100;
}

export function sumShoppingListActual(
  list: readonly ShoppingListItem[],
): number | null {
  let total = 0;
  let hasAmount = false;
  for (const item of list) {
    if (item.actualAmount == null) continue;
    hasAmount = true;
    total += item.actualAmount;
  }
  if (!hasAmount) return null;
  return Math.round(total * 100) / 100;
}

export function countShoppingListProgress(list: readonly ShoppingListItem[]): {
  done: number;
  total: number;
} {
  return {
    total: list.length,
    done: list.filter((item) => item.done).length,
  };
}

/** Shopping items linked to a place (stop / lodging). */
export function shoppingItemsForPlace(
  list: readonly ShoppingListItem[],
  place: PlaceRef | null | undefined,
): ShoppingListItem[] {
  if (!place) return [];
  return list.filter(
    (item) => item.place != null && placesLikelySame(item.place, place),
  );
}

export function formatShoppingItemInline(item: ShoppingListItem): string {
  const bits = [item.name];
  if (item.actualAmount != null) {
    bits.push(formatActualAmountDisplay(item.actualAmount));
  } else if (item.estimatedAmount != null) {
    bits.push(formatEstimatedAmountDisplay(item.estimatedAmount));
  }
  if (item.done) {
    bits.push('已完成');
  }
  return bits.join(' · ');
}

/**
 * PlaceRef used to link shopping items to a stop (fixed pin or time-block area).
 */
export function shoppingPlaceRefForStop(
  stop: Pick<DayStop, 'id' | 'kind' | 'place' | 'title' | 'areaLabel'> | null | undefined,
): PlaceRef | null {
  if (!stop) return null;
  if (stop.place) return stop.place;
  if (stop.kind !== 'time_block') return null;
  const title = stop.title.trim() || '時段';
  const area = stop.areaLabel.trim();
  if (!area && !stop.title.trim()) return null;
  return {
    placeId: `time-block:${stop.id}`,
    label: area ? `${title}（${area}）` : title,
    latitude: 0,
    longitude: 0,
  };
}

export type TripShoppingPlaceOption = {
  label: string;
  place: PlaceRef;
};

/** Places / areas already on the trip for shopping-list linking. */
export function tripPlacesForShoppingQuickFill(trip: Trip): TripShoppingPlaceOption[] {
  const seen = new Set<string>();
  const out: TripShoppingPlaceOption[] = [];

  const push = (place: PlaceRef | null | undefined, prefix?: string) => {
    if (!place) return;
    const key = place.placeId?.trim() || `${place.latitude},${place.longitude}:${place.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      label: prefix ? `${prefix}${place.label}` : place.label,
      place,
    });
  };

  trip.days.forEach((day, dayIndex) => {
    const dayPrefix = `Day ${dayIndex + 1}：`;
    push(day.lodgingPlace, `${dayPrefix}住宿 · `);
    for (const stop of day.stops) {
      const linked = shoppingPlaceRefForStop(stop);
      if (!linked) continue;
      if (stop.kind === 'time_block') {
        push(linked, `${dayPrefix}時段 · `);
      } else {
        push(linked, dayPrefix);
      }
    }
  });
  for (const pending of trip.pendingPlaces ?? []) {
    push(pending.place, '備用地點：');
  }
  push(trip.carRental.pickupPlace, '取車：');

  return out;
}

/** Filter trip place options by user query (label / place name). */
export function filterTripShoppingPlaceOptions(
  options: readonly TripShoppingPlaceOption[],
  query: string,
): TripShoppingPlaceOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...options];
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(q) ||
      option.place.label.toLowerCase().includes(q),
  );
}
