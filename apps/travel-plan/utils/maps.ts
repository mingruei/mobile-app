import { Linking } from 'react-native';

import type { PlaceRef } from '../types/place';
import type { LegTravelMode } from '../types/trip';
import { toMapsTravelMode } from './legTravelMode';

export type MapsTravelMode = 'driving' | 'transit' | 'walking';

function encodeQuery(value: string): string {
  return encodeURIComponent(value);
}

function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude},${longitude}`;
}

export type MapsRouteOptions = {
  avoidTolls?: boolean;
};

/**
 * Only real Google Place IDs belong in Maps URLs.
 * Synthetic ids like `airport:CTS` must not be sent — they override lat/lng and can
 * send navigation to the wrong airport.
 */
export function isGoogleMapsPlaceId(placeId: string | null | undefined): boolean {
  const id = placeId?.trim() ?? '';
  if (!id) return false;
  if (id.startsWith('airport:')) return false;
  // Typical Places API ids (ChIJ…); reject other app-local prefixes with ':'.
  if (id.includes(':')) return false;
  return id.length >= 8;
}

function hasUsableCoordinates(place: PlaceRef): boolean {
  return (
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0)
  );
}

function placeSearchText(place: PlaceRef): string | null {
  const address = place.formattedAddress?.trim();
  if (address) return address;
  const label = place.label?.trim();
  if (label) return label;
  return null;
}

/**
 * Google Maps Directions (`/maps/dir/?api=1`) often fails on `label@lat,lng`
 * ("找不到地點"). Prefer place name / place_id; coordinates only as last resort.
 */
export function mapsEndpointParam(place: PlaceRef): string {
  if (isGoogleMapsPlaceId(place.placeId)) {
    // Text label helps the UI; place_id_* query params pin the place.
    const text = placeSearchText(place);
    if (text) return encodeQuery(text);
    return encodeQuery(`place_id:${place.placeId.trim()}`);
  }
  const text = placeSearchText(place);
  if (text) return encodeQuery(text);
  if (hasUsableCoordinates(place)) {
    return encodeQuery(formatCoordinates(place.latitude, place.longitude));
  }
  return encodeQuery('destination');
}

export function buildGoogleMapsRouteUrl(
  origin: PlaceRef,
  destination: PlaceRef,
  travelMode: MapsTravelMode = 'driving',
  options?: MapsRouteOptions,
): string {
  let url = `https://www.google.com/maps/dir/?api=1&origin=${mapsEndpointParam(origin)}&destination=${mapsEndpointParam(destination)}&travelmode=${travelMode}`;

  // Pair place_id with the text endpoint so Maps resolves the chosen place.
  if (isGoogleMapsPlaceId(origin.placeId)) {
    url += `&origin_place_id=${encodeQuery(origin.placeId.trim())}`;
  }
  if (isGoogleMapsPlaceId(destination.placeId)) {
    url += `&destination_place_id=${encodeQuery(destination.placeId.trim())}`;
  }
  if (travelMode === 'driving' && options?.avoidTolls) {
    url += '&avoid=tolls';
  }

  return url;
}

export function buildGoogleMapsDrivingRouteUrl(
  origin: PlaceRef,
  destination: PlaceRef,
  options?: MapsRouteOptions,
): string {
  return buildGoogleMapsRouteUrl(origin, destination, 'driving', options);
}

export function buildGoogleMapsPlaceUrl(place: PlaceRef): string {
  const text = placeSearchText(place);
  const query = encodeQuery(
    text ||
      (hasUsableCoordinates(place)
        ? formatCoordinates(place.latitude, place.longitude)
        : 'place'),
  );
  let url = `https://www.google.com/maps/search/?api=1&query=${query}`;
  if (isGoogleMapsPlaceId(place.placeId)) {
    url += `&query_place_id=${encodeQuery(place.placeId.trim())}`;
  }
  return url;
}

export async function openGoogleMapsDrivingLeg(
  origin: PlaceRef,
  destination: PlaceRef,
  options?: MapsRouteOptions,
): Promise<void> {
  const url = buildGoogleMapsDrivingRouteUrl(origin, destination, options);
  await Linking.openURL(url).catch(() => undefined);
}

export async function openGoogleMapsTransitLeg(
  origin: PlaceRef,
  destination: PlaceRef,
): Promise<void> {
  const url = buildGoogleMapsRouteUrl(origin, destination, 'transit');
  await Linking.openURL(url).catch(() => undefined);
}

export async function openGoogleMapsWalkingLeg(
  origin: PlaceRef,
  destination: PlaceRef,
): Promise<void> {
  const url = buildGoogleMapsRouteUrl(origin, destination, 'walking');
  await Linking.openURL(url).catch(() => undefined);
}

export async function openGoogleMapsLeg(
  origin: PlaceRef,
  destination: PlaceRef,
  travelMode: LegTravelMode = 'drive',
  options?: MapsRouteOptions,
): Promise<void> {
  const mapsMode = toMapsTravelMode(travelMode);
  const url = buildGoogleMapsRouteUrl(origin, destination, mapsMode, options);
  await Linking.openURL(url).catch(() => undefined);
}

export async function openGoogleMapsPlace(place: PlaceRef): Promise<void> {
  const url = buildGoogleMapsPlaceUrl(place);
  await Linking.openURL(url).catch(() => undefined);
}
