import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { describeResolvedApiKey, getApiKeyStatus, resolveApiKey } from './apiAccess';
import { googleMapsRequestHeaders } from './googleMapsRequestHeaders';

const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';

export type GooglePlacesProbeAttempt = {
  label: string;
  httpStatus: number;
  ok: boolean;
  googleStatus: string | null;
  googleMessage: string | null;
  reason: string | null;
  suggestionCount: number;
};

export type GooglePlacesDiagnoseResult = {
  keyMeta: string;
  keySource: string;
  keyLength: number;
  keyPrefix: string;
  keySuffix: string;
  bundleId: string;
  platform: string;
  attempts: GooglePlacesProbeAttempt[];
};

function summarizeKey(key: string) {
  return {
    keyLength: key.length,
    keyPrefix: key.slice(0, 8),
    keySuffix: key.length >= 4 ? key.slice(-4) : key,
  };
}

async function probeOnce(
  label: string,
  apiKey: string,
  headers: Record<string, string>,
  useQueryKey: boolean,
): Promise<GooglePlacesProbeAttempt> {
  const url = useQueryKey
    ? `${AUTOCOMPLETE_URL}?key=${encodeURIComponent(apiKey)}`
    : AUTOCOMPLETE_URL;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        input: 'Tokyo Station',
        languageCode: 'zh-TW',
      }),
    });
    const raw = await response.text();
    let googleStatus: string | null = null;
    let googleMessage: string | null = null;
    let reason: string | null = null;
    let suggestionCount = 0;
    try {
      const payload = JSON.parse(raw) as {
        error?: {
          message?: string;
          status?: string;
          details?: Array<{ reason?: string }>;
        };
        suggestions?: unknown[];
      };
      googleStatus = payload.error?.status?.trim() ?? null;
      googleMessage = payload.error?.message?.trim() ?? null;
      reason = payload.error?.details?.find((item) => item.reason)?.reason ?? null;
      suggestionCount = Array.isArray(payload.suggestions) ? payload.suggestions.length : 0;
    } catch {
      googleMessage = raw.slice(0, 180) || null;
    }
    return {
      label,
      httpStatus: response.status,
      ok: response.ok,
      googleStatus,
      googleMessage,
      reason,
      suggestionCount,
    };
  } catch (error) {
    return {
      label,
      httpStatus: 0,
      ok: false,
      googleStatus: 'NETWORK_ERROR',
      googleMessage: error instanceof Error ? error.message : 'network failed',
      reason: null,
      suggestionCount: 0,
    };
  }
}

/** Run several Places Autocomplete probes and return raw Google diagnostics for Settings. */
export async function diagnoseGooglePlacesKey(): Promise<GooglePlacesDiagnoseResult> {
  const apiKey = resolveApiKey('googleMaps');
  const bundleId =
    Platform.OS === 'ios'
      ? Constants.expoConfig?.ios?.bundleIdentifier?.trim() ||
        'com.invisibleworkshop.triplo'
      : Constants.expoConfig?.android?.package?.trim() ||
        'com.invisibleworkshop.triplo';
  const status = getApiKeyStatus('googleMaps');

  if (!apiKey) {
    return {
      keyMeta: describeResolvedApiKey('googleMaps'),
      keySource: status.source,
      keyLength: 0,
      keyPrefix: '',
      keySuffix: '',
      bundleId,
      platform: Platform.OS,
      attempts: [
        {
          label: 'no-key',
          httpStatus: 0,
          ok: false,
          googleStatus: 'NO_KEY',
          googleMessage: '沒有可用的 Google Key（自備空白且未啟用內建）',
          reason: null,
          suggestionCount: 0,
        },
      ],
    };
  }

  const keyBits = summarizeKey(apiKey);
  const fieldMask =
    'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text';

  const withBundle = googleMapsRequestHeaders(apiKey, {
    'Content-Type': 'application/json',
    'X-Goog-FieldMask': fieldMask,
  });
  const headerOnly: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': apiKey,
    'X-Goog-FieldMask': fieldMask,
  };

  const attempts = await Promise.all([
    probeOnce('header+bundle', apiKey, withBundle, false),
    probeOnce('header-only', apiKey, headerOnly, false),
    probeOnce('query+bundle', apiKey, withBundle, true),
    probeOnce('query-only', apiKey, headerOnly, true),
  ]);

  return {
    keyMeta: describeResolvedApiKey('googleMaps'),
    keySource: status.source,
    ...keyBits,
    bundleId,
    platform: Platform.OS,
    attempts,
  };
}

export function formatGooglePlacesDiagnose(result: GooglePlacesDiagnoseResult): string {
  const lines = [
    result.keyMeta,
    `source=${result.keySource} platform=${result.platform}`,
    `len=${result.keyLength} ${result.keyPrefix}…${result.keySuffix}`,
    `bundle=${result.bundleId}`,
    '',
  ];
  for (const attempt of result.attempts) {
    lines.push(`【${attempt.label}】 HTTP ${attempt.httpStatus}${attempt.ok ? ' OK' : ''}`);
    if (attempt.ok) {
      lines.push(`  suggestions=${attempt.suggestionCount}`);
    } else {
      lines.push(
        `  ${attempt.googleStatus ?? '—'} ${attempt.reason ? `(${attempt.reason})` : ''}`.trimEnd(),
      );
      if (attempt.googleMessage) {
        lines.push(`  ${attempt.googleMessage}`);
      }
    }
  }
  return lines.join('\n');
}
