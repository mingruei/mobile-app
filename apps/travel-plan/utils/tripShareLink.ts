import { normalizeShareChecksum, isValidShareChecksum } from './tripShareChecksum';

/** Custom scheme already declared in app.config.ts */
export const TRIP_SHARE_URL_SCHEME = 'triplo';
export const TRIP_SHARE_URL_HOST = 'share';

/**
 * Deep link for installed-app open:
 *   triplo://share?c=<64-hex-checksum>
 */
export function buildTripShareDeepLink(checksum: string): string {
  const clean = normalizeShareChecksum(checksum);
  return `${TRIP_SHARE_URL_SCHEME}://${TRIP_SHARE_URL_HOST}?c=${encodeURIComponent(clean)}`;
}

function checksumFromQueryString(query: string): string | null {
  try {
    const params = new URLSearchParams(query.replace(/^\?/, ''));
    const fromQuery =
      params.get('c') ?? params.get('checksum') ?? params.get('code');
    if (!fromQuery) return null;
    const clean = normalizeShareChecksum(fromQuery);
    return isValidShareChecksum(clean) ? clean : null;
  } catch {
    return null;
  }
}

/** Extract checksum from a deep link or bare checksum paste. */
export function parseTripShareChecksumFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const bare = normalizeShareChecksum(trimmed);
  if (isValidShareChecksum(bare)) {
    return bare;
  }

  // Prefer regex — RN URL parsing of custom schemes varies by platform.
  const deepLinkMatch = trimmed.match(
    /^triplo:\/\/share\/?\?([^#\s]+)/i,
  );
  if (deepLinkMatch?.[1]) {
    return checksumFromQueryString(deepLinkMatch[1]);
  }

  try {
    const url = new URL(trimmed);
    const scheme = url.protocol.replace(/:$/, '').toLowerCase();
    if (scheme !== TRIP_SHARE_URL_SCHEME) {
      return null;
    }
    const host = (url.hostname || url.host || '').toLowerCase();
    const path = url.pathname.replace(/^\//, '').toLowerCase();
    if (host !== TRIP_SHARE_URL_HOST && path !== TRIP_SHARE_URL_HOST) {
      return null;
    }
    return checksumFromQueryString(url.search);
  } catch {
    return null;
  }
}

export function isTripShareDeepLink(url: string): boolean {
  return /^triplo:\/\/share\/?\?/i.test(url.trim());
}

/** Open the system mail composer with the share deep link prefilled. */
export function buildTripShareMailtoUrl(options: {
  deepLink: string;
  tripTitle?: string;
  expiredDt?: string;
}): string {
  const title = options.tripTitle?.trim() || '行程';
  const expiry = options.expiredDt
    ? new Date(options.expiredDt).toLocaleString()
    : '約 72 小時內';
  const subject = `旅伴分享：${title}`;
  const body = [
    `分享給你一個「旅伴」行程：${title}`,
    '',
    '若已安裝 App，點下列連結即可開啟並下載：',
    options.deepLink,
    '',
    `連結有效至：${expiry}`,
  ].join('\n');
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
