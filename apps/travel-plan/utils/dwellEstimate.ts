/**
 * Code-primary dwell guess from place label keywords.
 * AI may override later; day membership stays geography-owned.
 */

export type DwellEstimate = {
  placeIndex: number;
  dwellMinutes: number;
  source: 'heuristic' | 'default';
  reason: string;
};

export function heuristicDwellMinutes(label: string, fallback = 60): number {
  const t = label.trim();
  if (!t) return fallback;

  if (/城門|門跡/.test(t)) return 30;
  if (/城跡|(?<![旧])城(?!門)|天守|Castle/i.test(t)) return 90;
  if (/資料館|博物館|美術館|Museum|History/i.test(t)) return 90;
  if (/神社|寺|天満宮|Temple|Shrine/i.test(t)) return 45;
  if (/温泉|地獄|Onsen/i.test(t)) return 120;
  if (/庭園|公園|風景|纜車|Cave|鍾乳洞|石仏|Buddhas/i.test(t)) return 75;
  if (/商店街|炸雞|おにぎり|Plaza|telato|墓|碑文/i.test(t)) return 45;
  if (/門司港|懷舊|レトロ/i.test(t)) return 90;

  return fallback;
}

export function estimateDwellsForLabels(
  labels: readonly string[],
  fallback = 60,
): Map<number, DwellEstimate> {
  const map = new Map<number, DwellEstimate>();
  labels.forEach((label, placeIndex) => {
    const dwellMinutes = heuristicDwellMinutes(label, fallback);
    map.set(placeIndex, {
      placeIndex,
      dwellMinutes,
      source: dwellMinutes === fallback ? 'default' : 'heuristic',
      reason: dwellMinutes === fallback ? 'default' : 'label-heuristic',
    });
  });
  return map;
}
