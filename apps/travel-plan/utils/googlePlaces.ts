import type { PlaceRef, PlaceSuggestion } from '../types/place';
import { getGooglePlacesApiKey } from './googlePlacesConfig';
import { googleMapsRequestHeaders } from './googleMapsRequestHeaders';
import { trackTripApiUsage } from './tripApiUsageStorage';

const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const PLACES_BASE_URL = 'https://places.googleapis.com/v1/places';

type GoogleErrorBody = {
  error?: {
    message?: string;
    status?: string;
    details?: Array<{ reason?: string; metadata?: Record<string, string> }>;
  };
};

async function readGooglePlacesError(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as GoogleErrorBody;
    const message = payload.error?.message?.trim();
    const status = payload.error?.status?.trim();
    const reason = payload.error?.details?.find((item) => item.reason)?.reason;
    const invalidKey =
      status === 'API_KEY_INVALID' ||
      reason === 'API_KEY_INVALID' ||
      /API[_ ]KEY[_ ]INVALID/i.test(message ?? '');
    if (invalidKey) {
      // Keep ultra-short for DayScreen inline errors (long text gets clipped).
      return `${fallback}：API_KEY_INVALID（請到設定檢查 Key）`;
    }
    if (message) {
      const parts = [`${fallback} (${response.status})`, message];
      if (status) parts.push(status);
      if (reason) parts.push(reason);
      return parts.join(' — ');
    }
  } catch {
    // ignore non-JSON error bodies
  }
  return `${fallback} (${response.status})`;
}

type LocalizedText = {
  text?: string;
};

type AutocompletePlacePrediction = {
  placeId?: string;
  text?: LocalizedText;
  structuredFormat?: {
    mainText?: LocalizedText;
    secondaryText?: LocalizedText;
  };
};

type AutocompleteResponse = {
  suggestions?: Array<{
    placePrediction?: AutocompletePlacePrediction;
  }>;
};

type PlaceDetailsResponse = {
  id?: string;
  displayName?: LocalizedText;
  formattedAddress?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
};

export type PlaceSearchOptions = {
  includedRegionCodes?: string[];
  languageCode?: string;
};

export function createPlaceSessionToken(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function parsePlaceSuggestion(prediction: AutocompletePlacePrediction): PlaceSuggestion | null {
  const placeId = prediction.placeId?.trim();
  if (!placeId) {
    return null;
  }

  const primaryText =
    prediction.structuredFormat?.mainText?.text?.trim() ?? prediction.text?.text?.trim() ?? '';
  const secondaryText = prediction.structuredFormat?.secondaryText?.text?.trim() ?? '';
  const fullText =
    prediction.text?.text?.trim() ?? [primaryText, secondaryText].filter(Boolean).join('，');

  if (!fullText) {
    return null;
  }

  return {
    placeId,
    primaryText: primaryText || fullText,
    secondaryText,
    fullText,
  };
}

export async function fetchPlaceSuggestions(
  input: string,
  sessionToken: string,
  options: PlaceSearchOptions = {},
): Promise<PlaceSuggestion[]> {
  const apiKey = getGooglePlacesApiKey();
  const trimmedInput = input.trim();
  if (!apiKey || trimmedInput.length === 0) {
    return [];
  }

  const body: Record<string, unknown> = {
    input: trimmedInput,
    languageCode: options.languageCode ?? 'zh-TW',
    sessionToken,
  };
  if (options.includedRegionCodes && options.includedRegionCodes.length > 0) {
    body.includedRegionCodes = options.includedRegionCodes;
  }

  // Send key both as header and query — some restricted-key setups only accept one form.
  const autocompleteUrl = `${AUTOCOMPLETE_URL}?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(autocompleteUrl, {
    method: 'POST',
    headers: googleMapsRequestHeaders(apiKey, {
      'Content-Type': 'application/json',
      // Keep field mask explicit — invalid / overly broad masks can return HTTP 400.
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text',
    }),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await readGooglePlacesError(response, 'Place autocomplete failed'));
  }

  trackTripApiUsage('places_autocomplete');
  const payload = (await response.json()) as AutocompleteResponse;
  const suggestions = payload.suggestions ?? [];

  return suggestions
    .map((item) => (item.placePrediction ? parsePlaceSuggestion(item.placePrediction) : null))
    .filter((item): item is PlaceSuggestion => item != null);
}

export async function fetchSelectedPlace(
  placeId: string,
  sessionToken: string,
): Promise<PlaceRef> {
  const apiKey = getGooglePlacesApiKey();
  if (!apiKey) {
    throw new Error('Google Places API key is not configured');
  }

  const encodedPlaceId = encodeURIComponent(placeId);
  const url = `${PLACES_BASE_URL}/${encodedPlaceId}?sessionToken=${encodeURIComponent(sessionToken)}&key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    headers: googleMapsRequestHeaders(apiKey, {
      'X-Goog-FieldMask': 'id,displayName,formattedAddress,location',
    }),
  });

  if (!response.ok) {
    throw new Error(await readGooglePlacesError(response, 'Place details failed'));
  }

  trackTripApiUsage('places_details_essentials');
  const payload = (await response.json()) as PlaceDetailsResponse;
  const latitude = payload.location?.latitude;
  const longitude = payload.location?.longitude;
  if (latitude == null || longitude == null) {
    throw new Error('Place details did not include coordinates');
  }

  const label =
    payload.displayName?.text?.trim() ?? payload.formattedAddress?.trim() ?? placeId;

  return {
    placeId,
    label,
    formattedAddress: payload.formattedAddress?.trim() ?? null,
    latitude,
    longitude,
  };
}
