import type { PlaceRef } from '../types/place';
import type { LegTravelMode, RouteLegCache } from '../types/trip';
import { getGooglePlacesApiKey } from './googlePlacesConfig';
import { googleMapsRequestHeaders } from './googleMapsRequestHeaders';
import { toGoogleRoutesTravelMode } from './legTravelMode';
import { trackTripApiUsage } from './tripApiUsageStorage';

const COMPUTE_ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

type ComputeRoutesResponse = {
  routes?: Array<{
    duration?: string;
    distanceMeters?: number;
  }>;
};

export class GoogleRoutesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleRoutesError';
  }
}

export type RouteEndpoint = {
  latitude: number;
  longitude: number;
};

function buildLatLng(location: RouteEndpoint) {
  return {
    location: {
      latLng: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
    },
  };
}

/** Parse Google duration string like "3723s" into seconds. */
export function parseDurationSeconds(duration: string | undefined): number | null {
  if (!duration) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? Math.round(value) : null;
}

export type RouteLegOptions = {
  travelMode?: LegTravelMode;
  avoidTolls?: boolean;
  /** ISO timestamp; used for TRANSIT departure. */
  departureTime?: string | null;
};

export async function fetchRouteLeg(
  origin: RouteEndpoint,
  destination: RouteEndpoint,
  options?: RouteLegOptions,
): Promise<RouteLegCache> {
  const apiKey = getGooglePlacesApiKey();
  if (!apiKey) {
    throw new GoogleRoutesError('Google API key is not configured');
  }

  const travelMode = options?.travelMode ?? 'drive';
  const googleMode = toGoogleRoutesTravelMode(travelMode);
  const avoidTolls = travelMode === 'drive' && options?.avoidTolls === true;

  const body: Record<string, unknown> = {
    origin: buildLatLng(origin),
    destination: buildLatLng(destination),
    travelMode: googleMode,
    computeAlternativeRoutes: false,
    languageCode: 'zh-TW',
    units: 'METRIC',
  };

  if (travelMode === 'drive') {
    body.routingPreference = 'TRAFFIC_UNAWARE';
    if (avoidTolls) {
      body.routeModifiers = { avoidTolls: true };
    }
  }

  if (travelMode === 'transit' && options?.departureTime) {
    body.departureTime = options.departureTime;
  }

  const routesUrl = `${COMPUTE_ROUTES_URL}?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(routesUrl, {
    method: 'POST',
    headers: googleMapsRequestHeaders(apiKey, {
      'Content-Type': 'application/json',
      'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
    }),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new GoogleRoutesError(`Routes API failed (${response.status})`);
  }

  trackTripApiUsage('routes_compute_essentials');
  const payload = (await response.json()) as ComputeRoutesResponse;
  const route = payload.routes?.[0];
  const durationSeconds = parseDurationSeconds(route?.duration);
  const distanceMeters = route?.distanceMeters;

  if (durationSeconds == null || typeof distanceMeters !== 'number') {
    throw new GoogleRoutesError('Routes API returned no route duration');
  }

  return {
    durationSeconds,
    distanceMeters,
    fetchedAt: new Date().toISOString(),
    travelMode,
    ...(avoidTolls ? { avoidTolls: true } : {}),
  };
}

/** @deprecated Prefer fetchRouteLeg — kept for call-site compatibility. */
export async function fetchDrivingRouteLeg(
  origin: RouteEndpoint,
  destination: RouteEndpoint,
  options?: { avoidTolls?: boolean },
): Promise<RouteLegCache> {
  return fetchRouteLeg(origin, destination, {
    travelMode: 'drive',
    avoidTolls: options?.avoidTolls,
  });
}

export async function fetchRouteLegFromPlaces(
  origin: PlaceRef,
  destination: PlaceRef,
  options?: RouteLegOptions,
): Promise<RouteLegCache> {
  return fetchRouteLeg(origin, destination, options);
}

export async function fetchDrivingRouteLegFromPlaces(
  origin: PlaceRef,
  destination: PlaceRef,
  options?: { avoidTolls?: boolean },
): Promise<RouteLegCache> {
  return fetchRouteLegFromPlaces(origin, destination, {
    travelMode: 'drive',
    avoidTolls: options?.avoidTolls,
  });
}
