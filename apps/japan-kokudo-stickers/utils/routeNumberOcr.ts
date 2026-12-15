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

export type RouteNumberOcrResult = {
  lines: readonly string[];
  suggestedRef: number | null;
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

/**
 * Detect Hokkaido national-route sticker sheets:
 * - 「北海道国道ステッカー」 / 「北海道国道」 / HOKKAIDO
 * - optional: same route number appearing twice (upper triangle + lower shield)
 */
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
      supported: false,
    };
  }

  const lines = await textExtractor.extractTextFromImage(uri);
  return {
    ...analyzeStickerOcrLines(lines, knownRefs),
    supported: true,
  };
}
