/**
 * In-memory Places/Routes API key used by sync call sites.
 * Hydrated and updated by GooglePlacesApiKeyProvider — never read from env.
 */
let cachedApiKey: string | null = null;

export function setGooglePlacesApiKeyCache(apiKey: string | null): void {
  const trimmed = apiKey?.trim() ?? '';
  cachedApiKey = trimmed.length > 0 ? trimmed : null;
}

export function getGooglePlacesApiKey(): string | null {
  return cachedApiKey;
}

export function isGooglePlacesConfigured(): boolean {
  return getGooglePlacesApiKey() != null;
}
