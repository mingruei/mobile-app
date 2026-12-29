import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { awaitShareUi } from './waitForShareUi';

import type { Trip } from '../types/trip';
import {
  TripBackupError,
  backupFileName,
  buildTripBackupDocument,
  parseTripBackupJson,
  serializeTripBackup,
} from './tripBackupFormat';
import { waitForNativePicker } from './waitForNativePicker';

export {
  TripBackupError,
  TRIP_BACKUP_BUNDLE_ID,
  TRIP_BACKUP_FORMAT_VERSION,
  backupFileName,
  buildTripBackupDocument,
  parseTripBackupJson,
  serializeTripBackup,
} from './tripBackupFormat';

export type TripBackupExportPhase = 'preparing' | 'sharing';

function ensureFileUri(uri: string): string {
  if (uri.startsWith('file://') || uri.startsWith('content://')) {
    return uri;
  }
  return `file://${uri}`;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function writeBackupFile(payload: string, fileName: string): Promise<string> {
  const exportDir = new Directory(Paths.cache, 'travel-plan-export');
  if (!exportDir.exists) {
    exportDir.create({ idempotent: true, intermediates: true });
  }

  const file = new File(exportDir, fileName);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true });
  // File.write is async in Expo 58; sharing before it finishes can stall or share an empty file.
  await file.write(payload);

  if (!file.exists) {
    throw new TripBackupError('無法寫入備份檔');
  }
  return ensureFileUri(file.uri);
}

async function shareViaExpoSharing(uri: string): Promise<boolean> {
  try {
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      return false;
    }
    await waitForNativePicker();
    await awaitShareUi(
      Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
        dialogTitle: '匯出旅伴 JSON',
      }),
    );
    return true;
  } catch {
    return false;
  }
}

async function shareViaSystemShare(
  uri: string | null,
  fileName: string,
  payload: string,
): Promise<void> {
  await waitForNativePicker();
  if (uri) {
    await awaitShareUi(
      Share.share(
        Platform.OS === 'ios'
          ? { url: uri, title: fileName }
          : { url: uri, title: fileName, message: fileName },
      ),
    );
    return;
  }
  await awaitShareUi(
    Share.share({
      message: payload,
      title: fileName,
    }),
  );
}

export async function exportTripsBackup(
  trips: Trip[],
  options?: { onProgress?: (phase: TripBackupExportPhase) => void },
): Promise<{ tripCount: number; fileName: string }> {
  if (trips.length === 0) {
    throw new TripBackupError('目前沒有行程可匯出');
  }

  options?.onProgress?.('preparing');
  await yieldToUi();

  const document = buildTripBackupDocument(trips);
  const payload = serializeTripBackup(document);
  const fileName = backupFileName();

  let uri: string | null = null;
  try {
    uri = await writeBackupFile(payload, fileName);
  } catch {
    // Native file-system may be missing until a rebuild; fall back to text share.
    uri = null;
  }

  options?.onProgress?.('sharing');
  await yieldToUi();

  if (uri) {
    const shared = await shareViaExpoSharing(uri);
    if (shared) {
      return { tripCount: trips.length, fileName };
    }
  }

  try {
    await shareViaSystemShare(uri, fileName, payload);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '分享面板無法開啟';
    throw new TripBackupError(
      `無法分享 JSON 檔：${detail}。若剛安裝此功能，請用 Xcode 重新 build 一次。`,
    );
  }

  return { tripCount: trips.length, fileName };
}

function readTextFromUri(uri: string): string {
  const file = new File(uri);
  if (!file.exists) {
    throw new TripBackupError('找不到選取的檔案');
  }
  return file.textSync();
}

/**
 * Pick a travel-plan JSON backup from Files / Drive.
 */
export async function pickAndReadTripBackup(): Promise<Trip[] | null> {
  try {
    await waitForNativePicker();
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'public.json', 'text/json', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]?.uri) {
      return null;
    }
    const raw = readTextFromUri(result.assets[0].uri);
    return parseTripBackupJson(raw);
  } catch (error) {
    if (error instanceof TripBackupError) throw error;
    const detail = error instanceof Error ? error.message : '無法讀取檔案';
    // Metro "unknown module" / missing native binary after dependency change.
    if (/unknown module|Native module|cannot find/i.test(detail)) {
      throw new TripBackupError(
        '檔案選擇器尚未載入完成。請完全關閉 App 後重開，或在 Xcode 重新 Run；必要時對 Metro 執行 npx expo start -c。',
      );
    }
    throw new TripBackupError(
      `無法匯入 JSON：${detail}。若剛加入檔案選擇器，請用 Xcode 重新 build 一次。`,
    );
  }
}
