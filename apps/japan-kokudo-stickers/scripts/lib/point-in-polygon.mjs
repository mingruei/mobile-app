/**
 * Lightweight GeoJSON polygon helpers for offline prefecture lookup.
 * Coordinates are [lng, lat] (GeoJSON order).
 */

/** @param {number} lng @param {number} lat @param {number[][]} ring */
export function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/** @param {number[][]} coords */
export function bboxOfCoords(coords) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of coords) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

/**
 * @param {GeoJSON.Geometry} geometry
 * @returns {Array<{ outer: number[][], holes: number[][], bbox: number[] }>}
 */
export function polygonsFromGeometry(geometry) {
  const polys =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];

  return polys.map((poly) => ({
    outer: poly[0],
    holes: poly.slice(1),
    bbox: bboxOfCoords(poly[0]),
  }));
}

/**
 * @param {{ polygons: ReturnType<typeof polygonsFromGeometry>, bbox: number[] }} feature
 * @param {number} lng
 * @param {number} lat
 */
export function featureContains(feature, lng, lat) {
  const [minX, minY, maxX, maxY] = feature.bbox;
  if (lng < minX || lng > maxX || lat < minY || lat > maxY) {
    return false;
  }

  for (const poly of feature.polygons) {
    const [a, b, c, d] = poly.bbox;
    if (lng < a || lng > c || lat < b || lat > d) {
      continue;
    }
    if (!pointInRing(lng, lat, poly.outer)) {
      continue;
    }
    let inHole = false;
    for (const hole of poly.holes) {
      if (pointInRing(lng, lat, hole)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) {
      return true;
    }
  }
  return false;
}

/**
 * @param {{ features: Array<{ geometry: any, properties?: Record<string, unknown> }> }} collection
 * @param {(properties: Record<string, unknown>) => string | null | undefined} nameFromProperties
 */
export function indexNamedPolygonFeatures(collection, nameFromProperties) {
  return collection.features
    .map((feature) => {
      const name = nameFromProperties(feature.properties ?? {});
      if (!name) {
        return null;
      }
      const polygons = polygonsFromGeometry(feature.geometry);
      if (polygons.length === 0) {
        return null;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const poly of polygons) {
        const [a, b, c, d] = poly.bbox;
        if (a < minX) minX = a;
        if (b < minY) minY = b;
        if (c > maxX) maxX = c;
        if (d > maxY) maxY = d;
      }
      return { name, polygons, bbox: [minX, minY, maxX, maxY] };
    })
    .filter(Boolean);
}

/**
 * Index FeatureCollection features that expose `nam_ja`.
 * @param {{ features: Array<{ geometry: any, properties?: { nam_ja?: string } }> }} collection
 */
export function indexPrefectureFeatures(collection) {
  return indexNamedPolygonFeatures(collection, (properties) =>
    typeof properties.nam_ja === 'string' ? properties.nam_ja : null,
  );
}

/**
 * @param {ReturnType<typeof indexPrefectureFeatures>} indexed
 * @param {number} lng
 * @param {number} lat
 */
export function findPrefectureName(indexed, lng, lat) {
  for (const feature of indexed) {
    if (featureContains(feature, lng, lat)) {
      return feature.name;
    }
  }
  return null;
}
