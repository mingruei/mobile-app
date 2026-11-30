import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const HOKKAIDO_MUNICIPALITIES_URL =
  'https://raw.githubusercontent.com/smartnews-smri/japan-topography/main/data/municipality/geojson/s0010/N03-21_01_210101.json';

/**
 * Build a display label for a Hokkaido municipality feature.
 * Wards become 札幌市中央区; towns/villages stay 長万部町 / 松前町.
 * @param {Record<string, unknown>} properties
 */
export function municipalityLabelFromProperties(properties) {
  const parent = typeof properties.N03_003 === 'string' ? properties.N03_003 : '';
  const name = typeof properties.N03_004 === 'string' ? properties.N03_004 : '';
  if (!name) {
    return null;
  }
  if (parent.endsWith('市') && name.endsWith('区')) {
    return `${parent}${name}`;
  }
  return name;
}

/** Strip leading 北海道 from OSM place strings for municipality-style display. */
export function stripHokkaidoPrefix(place) {
  if (typeof place !== 'string' || !place) {
    return place ?? null;
  }
  return place.startsWith('北海道') ? place.slice('北海道'.length) || place : place;
}

/**
 * Match a via-municipality label inside an OSM from/to string.
 * @param {string | null | undefined} place
 * @param {string[]} municipalities
 */
export function matchMunicipalityInPlace(place, municipalities) {
  if (!place || municipalities.length === 0) {
    return null;
  }
  const normalized = stripHokkaidoPrefix(place) ?? place;
  // Prefer longer labels first (札幌市中央区 before 中央区-like collisions).
  const sorted = [...municipalities].sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    if (normalized.includes(name) || place.includes(name)) {
      return name;
    }
  }
  return null;
}

/**
 * @param {string[]} places
 * @param {string | null | undefined} fromJa
 * @param {string | null | undefined} toJa
 */
export function orderMunicipalitiesByEndpoints(places, fromJa, toJa) {
  if (!Array.isArray(places) || places.length === 0) {
    return places ?? [];
  }
  const fromPlace = matchMunicipalityInPlace(fromJa, places);
  const toPlace = matchMunicipalityInPlace(toJa, places);
  if (!fromPlace && !toPlace) {
    return [...places];
  }
  if (fromPlace && toPlace && fromPlace === toPlace) {
    return [fromPlace, ...places.filter((name) => name !== fromPlace)];
  }
  if (fromPlace && toPlace) {
    const middle = places.filter((name) => name !== fromPlace && name !== toPlace);
    return [fromPlace, ...middle, toPlace];
  }
  if (fromPlace) {
    return [fromPlace, ...places.filter((name) => name !== fromPlace)];
  }
  return [...places.filter((name) => name !== toPlace), toPlace];
}

export async function ensureHokkaidoMunicipalitiesGeoJson(filePath) {
  if (existsSync(filePath)) {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  }

  mkdirSync(dirname(filePath), { recursive: true });
  console.log(`Downloading Hokkaido municipalities…\n  ${HOKKAIDO_MUNICIPALITIES_URL}`);
  const response = await fetch(HOKKAIDO_MUNICIPALITIES_URL, {
    headers: {
      'User-Agent': 'japan-kokudo-stickers/1.0 (hokkaido via places; local build script)',
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to download Hokkaido municipalities: HTTP ${response.status}`);
  }
  const body = await response.text();
  const json = JSON.parse(body);
  writeFileSync(filePath, body);
  return json;
}
