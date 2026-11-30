#!/usr/bin/env node
/**
 * Fill routes.json fromJa / toJa from cached Overpass relation tags,
 * and reorder prefectures[] to match from → to when possible.
 *
 * Usage:
 *   node scripts/build-route-endpoints.mjs
 *
 * Requires data-source/osm-overpass-cache/ (from build-route-geometries.mjs).
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  collectEndpointsFromOverpassCache,
  orderPrefecturesByEndpoints,
} from './lib/route-endpoints-from-cache.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = join(__dirname, '..');
const routesPath = join(appRoot, 'assets/routes.json');
const cacheDir = join(appRoot, 'data-source/osm-overpass-cache');
const reportPath = join(appRoot, 'data-source/route-endpoint-import-report.json');

function main() {
  if (!existsSync(cacheDir) || readdirSync(cacheDir).length === 0) {
    throw new Error(
      `Missing Overpass cache at ${cacheDir}. Run build-route-geometries.mjs first.`,
    );
  }

  const routes = JSON.parse(readFileSync(routesPath, 'utf8'));
  const endpoints = collectEndpointsFromOverpassCache(cacheDir);

  const report = {
    generatedAt: new Date().toISOString(),
    updatedEndpoints: 0,
    updatedPrefectureOrder: 0,
    missingEndpoints: [],
    samples: {},
  };

  for (const route of routes) {
    const hit = endpoints[route.ref];
    const fromJa = hit?.fromJa ?? null;
    const toJa = hit?.toJa ?? null;

    if (!fromJa && !toJa) {
      report.missingEndpoints.push(route.ref);
    }

    if (route.fromJa !== fromJa || route.toJa !== toJa) {
      report.updatedEndpoints += 1;
    }
    route.fromJa = fromJa;
    route.toJa = toJa;

    const nextPrefectures = orderPrefecturesByEndpoints(route.prefectures ?? [], fromJa, toJa);
    if (JSON.stringify(nextPrefectures) !== JSON.stringify(route.prefectures ?? [])) {
      report.updatedPrefectureOrder += 1;
      route.prefectures = nextPrefectures;
    }

    if (route.ref <= 5 || route.ref === 38) {
      report.samples[String(route.ref)] = {
        fromJa,
        toJa,
        prefectures: route.prefectures,
      };
    }
  }

  writeFileSync(routesPath, `${JSON.stringify(routes, null, 2)}\n`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    `Endpoints updated: ${report.updatedEndpoints}; prefecture order fixed: ${report.updatedPrefectureOrder}`,
  );
  console.log(`Missing from/to: ${report.missingEndpoints.length}`);
  console.log(`Wrote ${routesPath}`);
  if (report.samples['1']) {
    const sample = report.samples['1'];
    console.log(
      `Route 1: ${sample.fromJa} → ${sample.toJa} / ${sample.prefectures.join('・')}`,
    );
  }
}

main();
