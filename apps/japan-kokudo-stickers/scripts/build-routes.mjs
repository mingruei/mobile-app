#!/usr/bin/env node
/**
 * Generate the national-highway catalog skeleton.
 * Prefecture lists for non-seed routes are filled by:
 *   node scripts/build-route-prefectures.mjs
 * (requires assets/route-geometries.json).
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const missing = new Set();
for (let i = 59; i <= 100; i++) missing.add(i);
[109, 110, 111, 214, 215, 216].forEach((n) => missing.add(n));

const hokkaidoRefs = new Set([
  5, 12, 36, 37, 38, 39, 40, 44, 227, 228, 229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240,
  241, 242, 243, 244, 272, 273, 274, 275, 276, 277, 278, 279, 280, 333, 334, 335, 336, 337, 338, 391,
  392, 393, 450, 451, 452, 453,
]);

const routes = [];
for (let ref = 1; ref <= 507; ref++) {
  if (missing.has(ref)) continue;
  const isHokkaido = hokkaidoRefs.has(ref);
  routes.push({
    id: ref,
    ref,
    nameJa: `国道${ref}号`,
    nameZh: `國道${ref}號`,
    fromJa: null,
    toJa: null,
    prefectures: isHokkaido ? ['北海道'] : [],
    viaPlaces: [],
    supportsHokkaidoKokudoSticker: isHokkaido,
  });
}

const out = join(__dirname, '../assets/routes.json');
writeFileSync(out, `${JSON.stringify(routes, null, 2)}\n`);
console.log(`Wrote ${routes.length} routes to ${out}`);
console.log('Next: build:route-prefectures, build:route-endpoints, build:route-hokkaido-via');
