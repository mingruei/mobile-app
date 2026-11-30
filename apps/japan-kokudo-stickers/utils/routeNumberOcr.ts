import type { CollectibleKind } from '../types/routeCollectible';

/**
 * Load OCR only when scanning. A top-level `requireNativeModule('ExpoTextExtractor')`
 * crashes Release launches if the native pod was missing from the archived binary
 * (blank TestFlight screen).
 */
async function loadTextExtractor(): Promise<{
  extractTextFromImage: (uri: string) => Promise<string[]>;
  isSupported: boolean;
} | null> {
  try {
    return await import('expo-text-extractor');
  } catch {
    return null;
  }
}

const FULLWIDTH_DIGIT_OFFSET = '０'.charCodeAt(0) - '0'.charCodeAt(0);

export type StickerOcrKindGuess = Extract<
  CollectibleKind,
  'kokudo-sticker' | 'other-road-sign' | 'hokkaido-kokudo-sticker'
>;

export type RouteNumberOcrResult = {
  lines: readonly string[];
  suggestedRef: number | null;
  suggestedKind: StickerOcrKindGuess;
  kindSignals: string[];
  supported: boolean;
};

/** Normalize OCR quirks: fullwidth digits, spaces, common misreads near route shields. */
export function normalizeOcrText(raw: string): string {
  return raw
    .replace(/[０-９]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - FULLWIDTH_DIGIT_OFFSET),
    )
    .replace(/[OoＤ]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/\s+/g, '');
}

function compactOcrText(raw: string): string {
  return raw
    .replace(/[０-９]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - FULLWIDTH_DIGIT_OFFSET),
    )
    .replace(/\s+/g, '');
}

/**
 * Detect Hokkaido national-route sticker sheets:
 * - 「北海道国道ステッカー」 / 「北海道国道」 / HOKKAIDO
 * - optional: same route number appearing twice (upper triangle + lower shield)
 */
export function detectHokkaidoKokudoStickerSignals(lines: readonly string[]): string[] {
  const joined = compactOcrText(lines.join(''));
  const signals: string[] = [];

  if (/北海道国道ステ[ツッ]?[カケ]ー?|北海道国道ステッカー/.test(joined)) {
    signals.push('hokkaido-sticker-label');
  } else if (/北海道国道/.test(joined)) {
    signals.push('hokkaido-kokudo');
  }

  if (/HOKKAIDO/i.test(joined) || /ﾎｯｶｲﾄﾞｳ/.test(joined)) {
    signals.push('hokkaido-english');
  }

  const counts = new Map<string, number>();
  for (const line of lines) {
    const normalized = normalizeOcrText(line);
    if (/^\d{1,3}$/.test(normalized)) {
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
  }
  for (const count of counts.values()) {
    if (count >= 2) {
      signals.push('duplicate-route-number');
      break;
    }
  }

  return signals;
}

export function isLikelyHokkaidoKokudoSticker(lines: readonly string[]): boolean {
  const signals = detectHokkaidoKokudoStickerSignals(lines);
  return signals.some(
    (signal) =>
      signal === 'hokkaido-sticker-label' ||
      signal === 'hokkaido-kokudo' ||
      signal === 'hokkaido-english',
  );
}

/**
 * V-Country style: triangular JP shield text stack 「国道」→ number → 「ROUTE」.
 * Other style: US-like shield 「ROUTE」→ number → place / roadside station, usually no 「国道」.
 */
export function detectStickerKindSignals(lines: readonly string[]): string[] {
  const joined = compactOcrText(lines.join(''));
  const signals: string[] = [...detectHokkaidoKokudoStickerSignals(lines)];

  if (/国道/.test(joined)) {
    signals.push('has-kokudo-kanji');
  }
  if (/\bROUTE\b/i.test(joined) || /ROUTE/.test(joined)) {
    signals.push('has-route-english');
  }
  if (/ROADSIDE\s*STA[ST]ION/i.test(joined) || /ROADSIDE STA/i.test(joined)) {
    signals.push('roadside-station');
  }
  if (/道の駅|道之駅/.test(joined)) {
    signals.push('michinoeki');
  }

  // Heuristic: if ROUTE appears before the first 国道 in reading order of lines,
  // it is more like the English-top shield (other) than V-Country (国道 on top).
  let sawRoute = false;
  let sawKokudo = false;
  let routeBeforeKokudo = false;
  for (const line of lines) {
    const compact = compactOcrText(line);
    if (!sawKokudo && /国道/.test(compact)) {
      sawKokudo = true;
      if (sawRoute) {
        routeBeforeKokudo = true;
      }
    }
    if (/ROUTE/i.test(compact)) {
      sawRoute = true;
    }
  }
  if (routeBeforeKokudo) {
    signals.push('route-before-kokudo');
  }

  return [...new Set(signals)];
}

export function guessStickerKind(lines: readonly string[]): StickerOcrKindGuess {
  const signals = detectStickerKindSignals(lines);

  if (
    signals.includes('hokkaido-sticker-label') ||
    signals.includes('hokkaido-kokudo') ||
    signals.includes('hokkaido-english')
  ) {
    return 'hokkaido-kokudo-sticker';
  }

  const hasKokudo = signals.includes('has-kokudo-kanji');
  const hasRoute = signals.includes('has-route-english');
  const hasPlaceCue =
    signals.includes('roadside-station') || signals.includes('michinoeki');

  // Strong "other" cues: roadside station / place line, or ROUTE-first without 国道.
  if (hasPlaceCue) {
    return 'other-road-sign';
  }
  if (hasRoute && !hasKokudo) {
    return 'other-road-sign';
  }

  // Classic V-Country: 国道 + ROUTE (number in between).
  if (hasKokudo && hasRoute) {
    return 'kokudo-sticker';
  }

  // 国道 alone still leans V-Country / official JP shield collectible.
  if (hasKokudo) {
    return 'kokudo-sticker';
  }

  // Ambiguous number-only scan → default to V-Country; user can switch.
  return 'kokudo-sticker';
}

/**
 * Pull plausible national-route numbers from OCR lines.
 * Prefers catalog matches; scores standalone / 「国道N号」 patterns higher.
 */
export function extractRouteNumberCandidates(
  lines: readonly string[],
  knownRefs: ReadonlySet<number>,
): number[] {
  type Hit = { ref: number; score: number };
  const bestByRef = new Map<number, number>();

  const consider = (ref: number, score: number) => {
    if (!Number.isFinite(ref) || ref < 1 || ref > 507) {
      return;
    }
    const previous = bestByRef.get(ref) ?? 0;
    if (score > previous) {
      bestByRef.set(ref, score);
    }
  };

  const standaloneCounts = new Map<number, number>();

  for (const line of lines) {
    const normalized = normalizeOcrText(line);
    if (!normalized) {
      continue;
    }

    const kokudoMatch = normalized.match(/国道(\d{1,3})号?/);
    if (kokudoMatch) {
      consider(Number(kokudoMatch[1]), 120);
    }

    const routeMatch = normalized.match(/(?:route|R\.?)(\d{1,3})/i);
    if (routeMatch) {
      consider(Number(routeMatch[1]), 90);
    }

    if (/^\d{1,3}$/.test(normalized)) {
      const ref = Number(normalized);
      consider(ref, 100);
      standaloneCounts.set(ref, (standaloneCounts.get(ref) ?? 0) + 1);
    }

    for (const match of normalized.matchAll(/(?<!\d)(\d{1,3})(?!\d)/g)) {
      const ref = Number(match[1]);
      consider(ref, normalized === match[1] ? 100 : 40);
    }
  }

  for (const [ref, count] of standaloneCounts.entries()) {
    if (count >= 2) {
      consider(ref, 140);
    }
  }

  const hits: Hit[] = [...bestByRef.entries()].map(([ref, score]) => ({
    ref,
    score: score + (knownRefs.has(ref) ? 50 : 0),
  }));

  hits.sort((a, b) => b.score - a.score || a.ref - b.ref);

  const knownFirst = hits.filter((hit) => knownRefs.has(hit.ref));
  const unknown = hits.filter((hit) => !knownRefs.has(hit.ref));
  return [...knownFirst, ...unknown].map((hit) => hit.ref);
}

export function pickBestRouteNumber(
  lines: readonly string[],
  knownRefs: ReadonlySet<number>,
): number | null {
  const candidates = extractRouteNumberCandidates(lines, knownRefs);
  return candidates[0] ?? null;
}

export function analyzeStickerOcrLines(
  lines: readonly string[],
  knownRefs: ReadonlySet<number>,
): Omit<RouteNumberOcrResult, 'supported'> {
  return {
    lines,
    suggestedRef: pickBestRouteNumber(lines, knownRefs),
    suggestedKind: guessStickerKind(lines),
    kindSignals: detectStickerKindSignals(lines),
  };
}

export async function recognizeRouteNumberFromImage(
  uri: string,
  knownRefs: ReadonlySet<number>,
): Promise<RouteNumberOcrResult> {
  const textExtractor = await loadTextExtractor();
  if (!textExtractor?.isSupported) {
    return {
      lines: [],
      suggestedRef: null,
      suggestedKind: 'kokudo-sticker',
      kindSignals: [],
      supported: false,
    };
  }

  const lines = await textExtractor.extractTextFromImage(uri);
  return {
    ...analyzeStickerOcrLines(lines, knownRefs),
    supported: true,
  };
}
