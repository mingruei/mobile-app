import geometries from '../assets/route-geometries.json';

export type RouteGeometryEntry = {
  osmRelationIds?: number[];
  /** Preferred: one or more polylines as [lat, lng][]. */
  lines?: [number, number][][];
  /** Legacy single polyline. */
  coordinates?: [number, number][];
};

type GeometryBundle = {
  version: number;
  attribution?: string;
  routes: Record<string, RouteGeometryEntry>;
};

const bundle = geometries as unknown as GeometryBundle;

export function getRouteGeometryAttribution(): string {
  return bundle.attribution ?? '© OpenStreetMap contributors (ODbL 1.0)';
}

/** Returns one or more Leaflet-ready polylines ([lat, lng][]). */
export function getRouteLines(ref: number): [number, number][][] {
  const entry = bundle.routes[String(ref)];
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

/** @deprecated Prefer getRouteLines for multi-segment routes. */
export function getRouteCoordinates(ref: number): [number, number][] {
  const lines = getRouteLines(ref);
  return lines[0] ?? [];
}
