import type { PlaceRef } from '../types/place';

export type MustVisitMatch = {
  pattern: string;
  placeIndex: number;
  label: string;
};

export type MustVisitResult = {
  matched: MustVisitMatch[];
  unmatched: string[];
  placeIndexes: Set<number>;
};

/**
 * Match must-visit patterns against place labels.
 * Special-case: 福岡城 must not match 旧福岡城門.
 */
export function matchMustVisit(
  places: readonly PlaceRef[],
  patterns: readonly string[],
): MustVisitResult {
  const matched: MustVisitMatch[] = [];
  const unmatched: string[] = [];
  const placeIndexes = new Set<number>();

  for (const pattern of patterns) {
    const trimmed = pattern.trim();
    if (!trimmed) continue;

    let foundIndex = -1;
    if (trimmed === '福岡城') {
      foundIndex = places.findIndex((p) => /福岡城(?!門)/.test(p.label));
    } else {
      foundIndex = places.findIndex((p) => p.label.includes(trimmed));
    }

    if (foundIndex >= 0) {
      const place = places[foundIndex]!;
      matched.push({
        pattern: trimmed,
        placeIndex: foundIndex,
        label: place.label,
      });
      placeIndexes.add(foundIndex);
    } else {
      unmatched.push(trimmed);
    }
  }

  return { matched, unmatched, placeIndexes };
}
