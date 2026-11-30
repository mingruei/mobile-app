#!/usr/bin/env node
/**
 * Fill routes.json prefectures[] by intersecting OSM route polylines with
 * Japan prefecture boundaries (dataofjapan/land japan.geojson).
 *
 * Prerequisites:
 *   - assets/route-geometries.json (from build-route-geometries.mjs)
 *   - data-source/japan-prefectures.geojson (auto-downloaded if missing)
 *
 * Usage:
 *   node scripts/build-route-prefectures.mjs
 *   node scripts/build-route-prefectures.mjs --step=5
 *   node scripts/build-route-prefectures.mjs --refs=1,5,38
 *
 * Prefecture names are Japanese (e.g. 東京都). Order is first-seen along
 * the stitched OSM geometry (approximate travel order).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findPrefectureName, indexPrefectureFeatures } from './lib/point-in-polygon.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = join(__dirname, '..');
const routesPath = join(appRoot, 'assets/routes.json');
const geometriesPath = join(appRoot, 'assets/route-geometries.json');
const dataSourceDir = join(appRoot, 'data-source');
const prefecturesPath = join(dataSourceDir, 'japan-prefectures.geojson');
const reportPath = join(dataSourceDir, 'route-prefecture-import-report.json');

const PREFECTURES_URL =
  'https://raw.githubusercontent.com/dataofjapan/land/master/japan.geojson';

function parseArgs(argv) {
  const options = {
    refs: null,
    /** Sample every Nth vertex along each polyline (1 = all points). */
    step: 5,
  };

  for (const arg of argv) {
    if (arg.startsWith('--refs=')) {
      options.refs = new Set(
        arg
          .slice('--refs='.length)
          .split(',')
          .map((value) => Number(value.trim()))
          .filter((value) => Number.isFinite(value)),
      );
    } else if (arg.startsWith('--step=')) {
      options.step = Math.max(1, Number(arg.slice('--step='.length)) || 5);
    }
  }

  return options;
}

async function ensurePrefectureGeoJson() {
  if (existsSync(prefecturesPath)) {
    return;
  }

  mkdirSync(dataSourceDir, { recursive: true });
  console.log(`Downloading prefecture boundaries…\n  ${PREFECTURES_URL}`);
  const response = await fetch(PREFECTURES_URL, {
    headers: {
      'User-Agent': 'japan-kokudo-stickers/1.0 (prefecture enrichment; local build script)',
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to download prefecture GeoJSON: HTTP ${response.status}`);
  }
  const body = await response.text();
  JSON.parse(body); // validate before writing
  writeFileSync(prefecturesPath, body);
  console.log(`Wrote ${prefecturesPath}`);
}

/** @param {{ lines?: [number, number][][], coordinates?: [number, number][] } | undefined} entry */
function getLines(entry) {
  if (!entry) {
    return [];
  }
  if (Array.isArray(entry.lines) && entry.lines.length > 0) {
    return entry.lines.filter((line) => Array.isArray(line) && line.length >= 2);
  }
  if (Array.isArray(entry.coordinates) && entry.coordinates.length >= 2) {
    return [entry.coordinates];
  }
  return [];
}

/**
 * Walk polylines in order; collect prefectures in first-seen order.
 * @param {ReturnType<typeof indexPrefectureFeatures>} indexed
 * @param {Array<Array<[number, number]>>} lines
 * @param {number} step
 */
function prefecturesAlongLines(indexed, lines, step) {
  const ordered = [];
  const seen = new Set();
  let last = null;

  for (const line of lines) {
    for (let i = 0; i < line.length; i += step) {
      const [lat, lng] = line[i];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      const name = findPrefectureName(indexed, lng, lat);
      if (!name || name === last) {
        continue;
      }
      last = name;
      if (!seen.has(name)) {
        seen.add(name);
        ordered.push(name);
      }
    }

    // Always sample the last vertex of each segment
    const end = line[line.length - 1];
    if (end) {
      const [lat, lng] = end;
      const name = findPrefectureName(indexed, lng, lat);
      if (name && name !== last && !seen.has(name)) {
        seen.add(name);
        ordered.push(name);
        last = name;
      }
    }
  }

  return ordered;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await ensurePrefectureGeoJson();

  const routes = JSON.parse(readFileSync(routesPath, 'utf8'));
  const geometries = JSON.parse(readFileSync(geometriesPath, 'utf8'));
  const prefectureCollection = JSON.parse(readFileSync(prefecturesPath, 'utf8'));
  const indexed = indexPrefectureFeatures(prefectureCollection);

  if (indexed.length !== 47) {
    console.warn(`Expected 47 prefectures, indexed ${indexed.length}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    step: options.step,
    updated: 0,
    unchanged: 0,
    skippedNoGeometry: [],
    emptyAfterIntersect: [],
    samples: {},
  };

  for (const route of routes) {
    if (options.refs && !options.refs.has(route.ref)) {
      continue;
    }

    const lines = getLines(geometries.routes?.[String(route.ref)]);
    if (lines.length === 0) {
      report.skippedNoGeometry.push(route.ref);
      continue;
    }

    const prefectures = prefecturesAlongLines(indexed, lines, options.step);
    if (prefectures.length === 0) {
      report.emptyAfterIntersect.push(route.ref);
      continue;
    }

    const before = JSON.stringify(route.prefectures ?? []);
    const after = JSON.stringify(prefectures);
    route.prefectures = prefectures;
    if (before === after) {
      report.unchanged += 1;
    } else {
      report.updated += 1;
    }

    if (route.ref <= 5 || route.ref === 38 || route.supportsHokkaidoKokudoSticker) {
      report.samples[String(route.ref)] = prefectures;
    }
  }

  writeFileSync(routesPath, `${JSON.stringify(routes, null, 2)}\n`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    `Updated prefectures for ${report.updated} routes (${report.unchanged} unchanged).`,
  );
  console.log(`No geometry: ${report.skippedNoGeometry.length}`);
  console.log(`Empty intersect: ${report.emptyAfterIntersect.length}`);
  console.log(`Wrote ${routesPath}`);
  console.log(`Report ${reportPath}`);
  if (report.samples['1']) {
    console.log(`Route 1 sample: ${report.samples['1'].join('・')}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
