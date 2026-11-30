#!/usr/bin/env node
/**
 * Import Japanese national highway geometries from OpenStreetMap (Overpass)
 * into assets/route-geometries.json for map polylines.
 *
 * Usage:
 *   node scripts/build-route-geometries.mjs
 *   node scripts/build-route-geometries.mjs --refs=1,5,38
 *   node scripts/build-route-geometries.mjs --batch-size=10 --delay-ms=2000
 *   node scripts/build-route-geometries.mjs --offline
 *
 * Data © OpenStreetMap contributors (ODbL 1.0).
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildNationalRouteQuery,
  fetchOverpassJson,
  relationsToRouteGeometries,
} from './lib/overpass-route-geometry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = join(__dirname, '..');
const routesPath = join(appRoot, 'assets/routes.json');
const outPath = join(appRoot, 'assets/route-geometries.json');
const cacheDir = join(appRoot, 'data-source/osm-overpass-cache');
const reportPath = join(appRoot, 'data-source/route-geometry-import-report.json');

function parseArgs(argv) {
  const options = {
    refs: null,
    batchSize: 8,
    delayMs: 1500,
    offline: false,
    merge: true,
    // ~25–30 m; keeps mobile JSON smaller while remaining map-readable
    simplify: 0.00025,
  };

  for (const arg of argv) {
    if (arg === '--offline') {
      options.offline = true;
    } else if (arg === '--no-merge') {
      options.merge = false;
    } else if (arg.startsWith('--refs=')) {
      options.refs = arg
        .slice('--refs='.length)
        .split(',')
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isFinite(value));
    } else if (arg.startsWith('--batch-size=')) {
      options.batchSize = Math.max(1, Number(arg.slice('--batch-size='.length)) || 8);
    } else if (arg.startsWith('--delay-ms=')) {
      options.delayMs = Math.max(0, Number(arg.slice('--delay-ms='.length)) || 0);
    } else if (arg.startsWith('--simplify=')) {
      options.simplify = Number(arg.slice('--simplify='.length)) || options.simplify;
    }
  }

  return options;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunk(items, size) {
  const batches = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

function cachePathForRefs(refs) {
  return join(cacheDir, `refs-${refs.join('-')}.json`);
}

function loadExistingBundle() {
  if (!existsSync(outPath)) {
    return {
      version: 1,
      attribution: '© OpenStreetMap contributors (ODbL 1.0)',
      generatedAt: null,
      routes: {},
    };
  }

  try {
    return JSON.parse(readFileSync(outPath, 'utf8'));
  } catch {
    return {
      version: 1,
      attribution: '© OpenStreetMap contributors (ODbL 1.0)',
      generatedAt: null,
      routes: {},
    };
  }
}

function roundCoord(value) {
  return Math.round(value * 1e5) / 1e5;
}

function compactRoutes(routes) {
  /** @type {Record<string, { osmRelationIds: number[], lines: Array<Array<[number, number]>> }>} */
  const compacted = {};
  for (const [ref, entry] of Object.entries(routes)) {
    compacted[ref] = {
      osmRelationIds: entry.osmRelationIds ?? [],
      lines: (entry.lines ?? []).map((line) =>
        line.map(([lat, lng]) => [roundCoord(lat), roundCoord(lng)]),
      ),
    };
  }
  return compacted;
}

async function loadBatch(refs, { offline, simplify }) {
  const cacheFile = cachePathForRefs(refs);
  if (existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, 'utf8'));
    return relationsToRouteGeometries(cached, { simplifyToleranceDegrees: simplify });
  }

  if (offline) {
    throw new Error(`Missing cache for refs ${refs.join(',')}: ${cacheFile}`);
  }

  const query = buildNationalRouteQuery(refs);
  const json = await fetchOverpassJson(query);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFile, `${JSON.stringify(json)}\n`);
  return relationsToRouteGeometries(json, { simplifyToleranceDegrees: simplify });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const catalog = JSON.parse(readFileSync(routesPath, 'utf8'));
  const catalogRefs = catalog.map((route) => route.ref);
  const targetRefs = options.refs?.length ? options.refs : catalogRefs;

  const unknown = targetRefs.filter((ref) => !catalogRefs.includes(ref));
  if (unknown.length > 0) {
    console.warn(`Warning: refs not in routes.json catalog: ${unknown.join(', ')}`);
  }

  const existing = options.merge ? loadExistingBundle() : {
    version: 1,
    attribution: '© OpenStreetMap contributors (ODbL 1.0)',
    generatedAt: null,
    routes: {},
  };

  /** @type {Record<string, any>} */
  const mergedRoutes = { ...(existing.routes ?? {}) };
  const batches = chunk(targetRefs, options.batchSize);
  const missing = [];
  const imported = [];

  console.log(
    `Importing ${targetRefs.length} route(s) in ${batches.length} batch(es)`
      + `${options.offline ? ' [offline cache]' : ''}…`,
  );

  for (let index = 0; index < batches.length; index += 1) {
    const refs = batches[index];
    process.stdout.write(`  [${index + 1}/${batches.length}] refs ${refs[0]}…${refs[refs.length - 1]} `);

    try {
      const batchRoutes = await loadBatch(refs, options);
      for (const ref of refs) {
        const key = String(ref);
        if (batchRoutes[key]?.lines?.length) {
          mergedRoutes[key] = batchRoutes[key];
          imported.push(ref);
        } else {
          missing.push(ref);
        }
      }
      console.log(`ok (${Object.keys(batchRoutes).length} relations)`);
    } catch (error) {
      console.log('failed');
      console.error(`    ${error instanceof Error ? error.message : String(error)}`);
      missing.push(...refs);
    }

    if (!options.offline && index < batches.length - 1 && options.delayMs > 0) {
      await sleep(options.delayMs);
    }
  }

  const compacted = compactRoutes(mergedRoutes);
  const bundle = {
    version: 1,
    attribution: '© OpenStreetMap contributors (ODbL 1.0)',
    source: 'Overpass API relation[network=JP:national][route=road]',
    generatedAt: new Date().toISOString(),
    routeCount: Object.keys(compacted).length,
    routes: compacted,
  };

  writeFileSync(outPath, `${JSON.stringify(bundle)}\n`);

  const report = {
    generatedAt: bundle.generatedAt,
    requested: targetRefs.length,
    imported: imported.length,
    missing,
    output: outPath,
    cacheDir,
  };
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Wrote ${bundle.routeCount} route geometries → ${outPath}`);
  if (missing.length > 0) {
    console.log(`Missing geometry for ${missing.length} ref(s): ${missing.slice(0, 30).join(', ')}${missing.length > 30 ? '…' : ''}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
