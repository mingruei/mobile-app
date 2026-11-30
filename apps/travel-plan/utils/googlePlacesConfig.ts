import { resolveApiKey } from './apiAccess';

export function getGooglePlacesApiKey(): string | null {
  return resolveApiKey('googleMaps');
}

export function isGooglePlacesConfigured(): boolean {
  return getGooglePlacesApiKey() != null;
}
