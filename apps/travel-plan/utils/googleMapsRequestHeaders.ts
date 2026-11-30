import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Keep in sync with app.config.ts */
const IOS_BUNDLE_ID = 'com.invisibleworkshop.triplo';
const ANDROID_PACKAGE = 'com.invisibleworkshop.triplo';

type ExtraWithAndroidCert = {
  googleMapsAndroidCertSha1?: string | null;
};

/**
 * Headers required when a Google API key uses Application restrictions.
 * iOS-restricted keys need X-Ios-Bundle-Identifier; without it Google often
 * returns API_KEY_INVALID / REQUEST_DENIED for REST Places/Routes calls.
 */
export function googleMapsRequestHeaders(
  apiKey: string,
  extraHeaders: Record<string, string> = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Goog-Api-Key': apiKey,
    ...extraHeaders,
  };

  if (Platform.OS === 'ios') {
    // Hardcode fallback: expoConfig can be missing in some release embeds.
    headers['X-Ios-Bundle-Identifier'] =
      Constants.expoConfig?.ios?.bundleIdentifier?.trim() || IOS_BUNDLE_ID;
  } else if (Platform.OS === 'android') {
    headers['X-Android-Package'] =
      Constants.expoConfig?.android?.package?.trim() || ANDROID_PACKAGE;
    const cert = (Constants.expoConfig?.extra as ExtraWithAndroidCert | undefined)
      ?.googleMapsAndroidCertSha1?.trim();
    if (cert) {
      // Google expects lowercase hex without colons.
      headers['X-Android-Cert'] = cert.replace(/:/g, '').toLowerCase();
    }
  }

  return headers;
}
