export type LatLng = { latitude: number; longitude: number };

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(a: LatLng, b: LatLng): number {
  const r = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type DriveEstimateParams = {
  /** Crow-flight equivalent speed (km/h). Default 40 absorbs some road winding. */
  speedKmh?: number;
  /** Extra fraction on each leg, e.g. 0.1 = +10%. */
  bufferRatio?: number;
};

export type DayLoadBreakdown = {
  driveMinutesRaw: number;
  driveMinutesBuffered: number;
  dwellMinutes: number;
  dayLoadMinutes: number;
};

export function estimateDriveMinutes(
  from: LatLng,
  to: LatLng,
  params: DriveEstimateParams = {},
): { raw: number; buffered: number } {
  const speedKmh = params.speedKmh ?? 40;
  const bufferRatio = params.bufferRatio ?? 0.1;
  const km = haversineKm(from, to);
  const raw = (km / Math.max(1, speedKmh)) * 60;
  const buffered = raw * (1 + Math.max(0, bufferRatio));
  return { raw, buffered };
}

/**
 * Estimate day load for waypoint chain (start → stops → end).
 * dwellMinutes length must match points (use 0 for anchors).
 */
export function estimateChainLoad(
  points: readonly LatLng[],
  dwellMinutes: readonly number[],
  params: DriveEstimateParams = {},
): DayLoadBreakdown {
  if (points.length === 0) {
    return {
      driveMinutesRaw: 0,
      driveMinutesBuffered: 0,
      dwellMinutes: 0,
      dayLoadMinutes: 0,
    };
  }
  if (dwellMinutes.length !== points.length) {
    throw new Error('dwellMinutes length must match points length');
  }

  let driveRaw = 0;
  let driveBuffered = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const leg = estimateDriveMinutes(points[i]!, points[i + 1]!, params);
    driveRaw += leg.raw;
    driveBuffered += leg.buffered;
  }
  const dwell = dwellMinutes.reduce((sum, m) => sum + Math.max(0, m), 0);
  return {
    driveMinutesRaw: Math.round(driveRaw),
    driveMinutesBuffered: Math.round(driveBuffered),
    dwellMinutes: Math.round(dwell),
    dayLoadMinutes: Math.round(driveBuffered + dwell),
  };
}

export function applyDriveBufferMinutes(
  driveMinutes: number,
  bufferRatio = 0.1,
): number {
  return driveMinutes * (1 + Math.max(0, bufferRatio));
}
