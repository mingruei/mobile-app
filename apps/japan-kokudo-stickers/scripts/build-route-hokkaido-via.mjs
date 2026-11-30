#!/usr/bin/env node
/**
 * Fill viaPlaces[] for Hokkaido national routes by intersecting OSM polylines
 * with Hokkaido municipality boundaries (市区町村 / 区).
 *
 * Usage:
 *   node scripts/build-route-hokkaido-via.mjs
 *   node scripts/build-route-hokkaido-via.mjs --step=4
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ensureHokkaidoMunicipalitiesGeoJson,
  matchMunicipalityInPlace,
  municipalityLabelFromProperties,
  orderMunicipalitiesByEndpoints,
  stripHokkaidoPrefix,
} from './lib/hokkaido-municipality.mjs';
import { findPrefectureName, indexNamedPolygonFeatures } from './lib/point-in-polygon.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = join(__dirname, '..');
const routesPath = join(appRoot, 'assets/routes.json');
const geometriesPath = join(appRoot, 'assets/route-geometries.json');
const municipalitiesPath = join(appRoot, 'data-source/hokkaido-municipalities.geojson');
const reportPath = join(appRoot, 'data-source/route-hokkaido-via-import-report.json');

function parseArgs(argv) {
  const options = { step: 4 };
  for (const arg of argv) {
    if (arg.startsWith('--step=')) {
      options.step = Math.max(1, Number(arg.slice('--step='.length)) || 4);
    }
  }
  return options;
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

function placesAlongLines(indexed, lines, step) {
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
  const routes = JSON.parse(readFileSync(routesPath, 'utf8'));
  const geometries = JSON.parse(readFileSync(geometriesPath, 'utf8'));
  const collection = await ensureHokkaidoMunicipalitiesGeoJson(municipalitiesPath);
  const indexed = indexNamedPolygonFeatures(collection, municipalityLabelFromProperties);

  const report = {
    generatedAt: new Date().toISOString(),
    step: options.step,
    updated: 0,
    empty: [],
    skippedNotHokkaido: 0,
    samples: {},
  };

  for (const route of routes) {
    if (!route.supportsHokkaidoKokudoSticker) {
      if (Array.isArray(route.viaPlaces) && route.viaPlaces.length > 0) {
        route.viaPlaces = [];
        report.updated += 1;
      } else if (!Array.isArray(route.viaPlaces)) {
        route.viaPlaces = [];
      }
      report.skippedNotHokkaido += 1;
      continue;
    }

    const lines = getLines(geometries.routes?.[String(route.ref)]);
    let viaPlaces = placesAlongLines(indexed, lines, options.step);

    // Always include OSM endpoint municipalities even if sampling missed the ward/city.
    const knownNames = indexed.map((item) => item.name);
    for (const endpoint of [route.fromJa, route.toJa]) {
      const matched = matchMunicipalityInPlace(endpoint, knownNames);
      const fallback = stripHokkaidoPrefix(endpoint);
      const name = matched ?? (fallback && knownNames.includes(fallback) ? fallback : null);
      if (name && !viaPlaces.includes(name)) {
        viaPlaces.push(name);
      }
    }

    viaPlaces = orderMunicipalitiesByEndpoints(viaPlaces, route.fromJa, route.toJa);

    if (viaPlaces.length === 0) {
      report.empty.push(route.ref);
    }

    if (JSON.stringify(route.viaPlaces ?? []) !== JSON.stringify(viaPlaces)) {
      report.updated += 1;
    }
    route.viaPlaces = viaPlaces;

    if (route.ref <= 5 || route.ref === 12 || route.ref === 38) {
      report.samples[String(route.ref)] = viaPlaces;
    }
  }

  writeFileSync(routesPath, `${JSON.stringify(routes, null, 2)}\n`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Updated Hokkaido viaPlaces for ${report.updated} routes.`);
  console.log(`Empty: ${report.empty.length} (${report.empty.join(',') || 'none'})`);
  console.log(`Wrote ${routesPath}`);
  if (report.samples['5']) {
    console.log(`Route 5 sample: ${report.samples['5'].join('・')}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
