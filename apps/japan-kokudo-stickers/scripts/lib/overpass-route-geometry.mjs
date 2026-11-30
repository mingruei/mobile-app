import { pointDistance, simplifyPolyline } from './simplify-polyline.mjs';

const DEFAULT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

/**
 * Build Overpass QL for one or more national highway refs.
 * @param {number[]} refs
 */
export function buildNationalRouteQuery(refs) {
  const refFilter =
    refs.length === 1
      ? `["ref"="${refs[0]}"]`
      : `["ref"~"^(${refs.join('|')})$"]`;

  return `[out:json][timeout:180];
relation["type"="route"]["route"="road"]["network"="JP:national"]${refFilter};
out geom;`;
}

export async function fetchOverpassJson(query, {
  endpoints = DEFAULT_ENDPOINTS,
  fetchImpl = globalThis.fetch,
  userAgent = 'japan-kokudo-stickers/1.0 (route geometry import; local build script)',
} = {}) {
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': userAgent,
        },
        body: `data=${encodeURIComponent(query)}`,
      });

      if (!response.ok) {
        lastError = new Error(`Overpass HTTP ${response.status} from ${endpoint}`);
        continue;
      }

      const json = await response.json();
      if (!json || !Array.isArray(json.elements)) {
        lastError = new Error(`Unexpected Overpass payload from ${endpoint}`);
        continue;
      }
      return json;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError ?? new Error('Overpass request failed');
}

function memberWayGeometry(member) {
  if (member.type !== 'way' || !Array.isArray(member.geometry) || member.geometry.length < 2) {
    return null;
  }

  // Skip obvious non-drivable / sea connectors when tagged on the member role/tags isn't available;
  // geometry-only export still includes ferry ways that are part of the relation.
  const points = member.geometry.map((node) => /** @type {[number, number]} */ ([node.lat, node.lon]));
  return points;
}

/**
 * Stitch unordered/ordered way polylines into longer runs by endpoint proximity.
 * @param {Array<Array<[number, number]>>} segments
 */
export function stitchSegments(segments, joinToleranceDegrees = 0.0008) {
  const remaining = segments
    .map((segment) => simplifyPolyline(segment))
    .filter((segment) => segment.length >= 2)
    .map((segment) => [...segment]);

  if (remaining.length === 0) {
    return [];
  }

  const lines = [];
  let current = remaining.shift();

  while (remaining.length > 0) {
    const currentStart = current[0];
    const currentEnd = current[current.length - 1];
    let bestIndex = -1;
    let bestDist = joinToleranceDegrees;
    let bestMode = null;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const start = candidate[0];
      const end = candidate[candidate.length - 1];
      const options = [
        { dist: pointDistance(currentEnd, start), mode: 'append' },
        { dist: pointDistance(currentEnd, end), mode: 'append-reverse' },
        { dist: pointDistance(currentStart, end), mode: 'prepend' },
        { dist: pointDistance(currentStart, start), mode: 'prepend-reverse' },
      ];
      for (const option of options) {
        if (option.dist <= bestDist) {
          bestDist = option.dist;
          bestIndex = i;
          bestMode = option.mode;
        }
      }
    }

    if (bestIndex < 0 || !bestMode) {
      lines.push(simplifyPolyline(current));
      current = remaining.shift();
      continue;
    }

    const [next] = remaining.splice(bestIndex, 1);
    if (bestMode === 'append') {
      current = current.concat(next.slice(1));
    } else if (bestMode === 'append-reverse') {
      current = current.concat([...next].reverse().slice(1));
    } else if (bestMode === 'prepend') {
      current = next.slice(0, -1).concat(current);
    } else {
      current = [...next].reverse().slice(0, -1).concat(current);
    }
  }

  lines.push(simplifyPolyline(current));
  return lines.filter((line) => line.length >= 2);
}

/**
 * Convert Overpass relation elements into simplified multi-line geometries keyed by ref.
 * @param {{ elements?: any[] }} overpassJson
 */
export function relationsToRouteGeometries(overpassJson, {
  simplifyToleranceDegrees = 0.00015,
} = {}) {
  /** @type {Record<string, { osmRelationIds: number[], lines: Array<Array<[number, number]>>, pointCount: number, fromJa: string | null, toJa: string | null }>} */
  const routes = {};

  for (const element of overpassJson.elements ?? []) {
    if (element.type !== 'relation') {
      continue;
    }

    const refRaw = element.tags?.ref;
    const ref = Number(refRaw);
    if (!Number.isFinite(ref)) {
      continue;
    }

    const segments = [];
    for (const member of element.members ?? []) {
      const geometry = memberWayGeometry(member);
      if (geometry) {
        segments.push(geometry);
      }
    }

    // Prefer member order first (often sequential for JP:national), then stitch leftovers.
    const ordered = [];
    for (const segment of segments) {
      ordered.push(simplifyPolyline(segment, simplifyToleranceDegrees));
    }
    const lines = stitchSegments(ordered);

    const key = String(ref);
    if (!routes[key]) {
      routes[key] = {
        osmRelationIds: [],
        lines: [],
        pointCount: 0,
        fromJa: null,
        toJa: null,
      };
    }

    const tags = element.tags ?? {};
    const fromJa = typeof tags.from === 'string' && tags.from.trim() ? tags.from.trim() : null;
    const toJa = typeof tags.to === 'string' && tags.to.trim() ? tags.to.trim() : null;
    const name = typeof tags.name === 'string' ? tags.name : '';
    // Prefer mainline 国道N号 relation for endpoints when multiple relations share a ref.
    const isMainline = name === `国道${ref}号` || name.includes(`国道${ref}号`);
    if ((fromJa || toJa) && (isMainline || (!routes[key].fromJa && !routes[key].toJa))) {
      routes[key].fromJa = fromJa ?? routes[key].fromJa;
      routes[key].toJa = toJa ?? routes[key].toJa;
    }

    routes[key].osmRelationIds.push(element.id);
    routes[key].lines.push(...lines);
    routes[key].pointCount = routes[key].lines.reduce((sum, line) => sum + line.length, 0);
  }

  // Re-stitch if a ref had multiple relations (rare) or fragmented imports.
  for (const key of Object.keys(routes)) {
    routes[key].lines = stitchSegments(routes[key].lines);
    routes[key].pointCount = routes[key].lines.reduce((sum, line) => sum + line.length, 0);
    routes[key].osmRelationIds = [...new Set(routes[key].osmRelationIds)].sort((a, b) => a - b);
  }

  return routes;
}
