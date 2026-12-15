import { loadOpenAiKeyFromEnvFiles } from './loadEnv.ts';
import type { SimPlace } from './types.ts';

export type DwellEstimate = {
  placeIndex: number;
  dwellMinutes: number;
  source: 'heuristic' | 'ai' | 'default';
  reason: string;
};

/**
 * Code-primary dwell guess from place label keywords (Traditional/Japanese tourism).
 * AI may override later; geography/packing stays code-owned.
 */
export function heuristicDwellMinutes(label: string, fallback = 60): DwellEstimate['dwellMinutes'] {
  const t = label.trim();
  if (!t) return fallback;

  // Gate / remnant only (before generic 城)
  if (/城門|門跡/.test(t)) return 30;
  // Major castle / palace grounds
  if (/城跡|(?<![旧])城(?!門)|天守|Castle/i.test(t)) return 90;

  // Museums / archives
  if (/資料館|博物館|美術館|Museum|History/i.test(t)) return 90;

  // Temples / shrines
  if (/神社|寺|天満宮|Temple|Shrine/i.test(t)) return 45;

  // Onsen / jigoku sightseeing
  if (/温泉|地獄|Onsen/i.test(t)) return 120;

  // Gardens / scenic viewpoints
  if (/庭園|公園|風景|纜車|Cave|鍾乳洞|石仏|Buddhas/i.test(t)) return 75;

  // Food / shopping / short stops
  if (/商店街|炸雞|おにぎり|Plaza|telato|墓|碑文/i.test(t)) return 45;

  // Ports / retro districts
  if (/門司港|懷舊|レトロ/i.test(t)) return 90;

  return fallback;
}

export function estimateDwellsHeuristic(
  places: readonly SimPlace[],
  fallback = 60,
): Map<number, DwellEstimate> {
  const map = new Map<number, DwellEstimate>();
  for (const place of places) {
    const dwellMinutes = heuristicDwellMinutes(place.label, fallback);
    map.set(place.placeIndex, {
      placeIndex: place.placeIndex,
      dwellMinutes,
      source: dwellMinutes === fallback ? 'default' : 'heuristic',
      reason: dwellMinutes === fallback ? 'default' : 'label-heuristic',
    });
  }
  return map;
}

/**
 * Optional AI dwell overrides. Requires OPENAI_ENRICH=1 and an API key.
 * Returns merged map (heuristic base + AI overrides).
 */
export async function estimateDwellsWithOptionalAi(options: {
  places: readonly SimPlace[];
  fallback?: number;
  noAi?: boolean;
  apiKey?: string | null;
}): Promise<Map<number, DwellEstimate>> {
  const base = estimateDwellsHeuristic(options.places, options.fallback ?? 60);
  if (options.noAi || process.env.OPENAI_ENRICH !== '1') return base;

  const apiKey = options.apiKey ?? loadOpenAiKeyFromEnvFiles();
  if (!apiKey) return base;

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Estimate realistic tourist dwell minutes for each place in a Japan car trip. Return JSON {dwells:[{placeIndex,dwellMinutes,reason}]}. Clamp each dwellMinutes to 20–180. Prefer shorter for gates/photos, longer for castles/museums/onsen.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              places: options.places.map((p) => ({
                placeIndex: p.placeIndex,
                label: p.label,
              })),
            }),
          },
        ],
      }),
    });
    if (!response.ok) return base;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return base;
    const parsed = JSON.parse(content) as {
      dwells?: Array<{ placeIndex: number; dwellMinutes: number; reason?: string }>;
    };
    for (const item of parsed.dwells ?? []) {
      if (typeof item.placeIndex !== 'number') continue;
      const minutes = Math.round(Number(item.dwellMinutes));
      if (!Number.isFinite(minutes)) continue;
      const clamped = Math.min(180, Math.max(20, minutes));
      base.set(item.placeIndex, {
        placeIndex: item.placeIndex,
        dwellMinutes: clamped,
        source: 'ai',
        reason: item.reason?.trim() || 'ai',
      });
    }
    return base;
  } catch {
    return base;
  }
}
