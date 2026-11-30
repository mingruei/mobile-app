import { Linking } from 'react-native';

import { waitForNativePicker } from './waitForNativePicker';

const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|heic|heif|bmp|tif{1,2})(\?|#|$)/i;

export function mimeTypeFromFileName(fileName: string | null | undefined): string | null {
  if (!fileName) return null;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (/\.jpe?g(\?|#|$)/i.test(lower) || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  return null;
}

export function isLikelyImageFile(options?: {
  mimeType?: string | null;
  uri?: string | null;
  fileName?: string | null;
}): boolean {
  const mime = options?.mimeType?.toLowerCase() ?? '';
  if (mime.startsWith('image/')) return true;
  if (mime === 'image') return true;
  const candidates = [options?.fileName, options?.uri].filter(Boolean).join(' ');
  return IMAGE_EXT_RE.test(candidates);
}

export async function browseLocalFile(uri: string): Promise<void> {
  const canOpen = await Linking.canOpenURL(uri).catch(() => true);
  if (!canOpen) {
    throw new Error('此裝置無法直接開啟此檔案');
  }
  await Linking.openURL(uri);
}

export async function shareLocalFile(
  uri: string,
  dialogTitle = '分享檔案',
): Promise<void> {
  const Sharing = await import('expo-sharing');
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('此裝置不支援分享');
  }
  await waitForNativePicker();
  await Sharing.shareAsync(uri, { dialogTitle });
}

/**
 * Open for browsing immediately (no action sheet).
 * Images use in-app preview when onBrowseImage is provided; PDFs use the system viewer.
 */
export async function openLocalFile(
  uri: string,
  options?: {
    mimeType?: string | null;
    fileName?: string | null;
    onBrowseImage?: (uri: string) => void;
  },
): Promise<void> {
  const resolvedMime =
    options?.mimeType ??
    mimeTypeFromFileName(options?.fileName) ??
    mimeTypeFromFileName(uri);

  if (
    options?.onBrowseImage &&
    isLikelyImageFile({ mimeType: resolvedMime, uri, fileName: options.fileName })
  ) {
    options.onBrowseImage(uri);
    return;
  }

  try {
    await browseLocalFile(uri);
  } catch (error) {
    // iOS often cannot Linking-open sandboxed file:// URIs; fall back to share sheet.
    try {
      await shareLocalFile(uri, '用其他 App 開啟');
    } catch {
      throw error instanceof Error ? error : new Error('無法開啟檔案');
    }
  }
}
