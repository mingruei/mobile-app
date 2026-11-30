import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { waitForNativePicker } from './waitForNativePicker';

export class MediaPickError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaPickError';
  }
}

export type PickedMediaFile = {
  uri: string;
  mimeType: string | null;
  name: string | null;
};

type ImagePickerPermission = {
  granted: boolean;
  status: string;
  accessPrivileges?: 'all' | 'limited' | 'none';
};

type ImagePickerModule = {
  getMediaLibraryPermissionsAsync: () => Promise<ImagePickerPermission>;
  requestMediaLibraryPermissionsAsync: () => Promise<ImagePickerPermission>;
  requestCameraPermissionsAsync: () => Promise<ImagePickerPermission>;
  launchImageLibraryAsync: (options: Record<string, unknown>) => Promise<{
    canceled: boolean;
    assets?: Array<{
      uri: string;
      mimeType?: string | null;
      fileName?: string | null;
    }> | null;
  }>;
  launchCameraAsync: (options: Record<string, unknown>) => Promise<{
    canceled: boolean;
    assets?: Array<{
      uri: string;
      mimeType?: string | null;
      fileName?: string | null;
    }> | null;
  }>;
};

type DocumentPickerModule = {
  getDocumentAsync: (options: Record<string, unknown>) => Promise<{
    canceled: boolean;
    assets?: Array<{
      uri: string;
      mimeType?: string | null;
      name?: string | null;
    }> | null;
  }>;
};

type MediaSource = 'photos' | 'camera' | 'files';

function loadImagePickerModule(): ImagePickerModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-image-picker') as ImagePickerModule & {
    default?: ImagePickerModule;
  };
  const picker =
    typeof mod.launchImageLibraryAsync === 'function' ? mod : mod.default;
  if (
    !picker ||
    typeof picker.launchImageLibraryAsync !== 'function' ||
    typeof picker.launchCameraAsync !== 'function'
  ) {
    throw new MediaPickError(
      '找不到照片／相機模組。請用 Xcode 重新 build（需連結 ExpoImagePicker）。',
    );
  }
  return picker;
}

function loadDocumentPickerModule(): DocumentPickerModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-document-picker') as DocumentPickerModule & {
    default?: DocumentPickerModule;
  };
  const picker = typeof mod.getDocumentAsync === 'function' ? mod : mod.default;
  if (!picker || typeof picker.getDocumentAsync !== 'function') {
    throw new MediaPickError(
      '找不到檔案選擇模組。請用 Xcode 重新 build（需連結 ExpoDocumentPicker）。',
    );
  }
  return picker;
}

async function waitForSheetDismiss(): Promise<void> {
  await waitForNativePicker();
  await new Promise<void>((resolve) => setTimeout(resolve, Platform.OS === 'ios' ? 700 : 250));
}

function chooseDocumentSource(): Promise<MediaSource | null> {
  return new Promise((resolve) => {
    const finish = (source: MediaSource | null) => resolve(source);

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: '選擇檔案來源',
          options: ['取消', '從照片匯入', '掃描（相機）', '從檔案（PDF／電子簽證）'],
          cancelButtonIndex: 0,
        },
        (index) => {
          if (index === 1) finish('photos');
          else if (index === 2) finish('camera');
          else if (index === 3) finish('files');
          else finish(null);
        },
      );
      return;
    }

    Alert.alert('選擇來源', '請選擇檔案來源', [
      { text: '從照片匯入', onPress: () => finish('photos') },
      { text: '掃描（相機）', onPress: () => finish('camera') },
      { text: '從檔案（PDF／電子簽證）', onPress: () => finish('files') },
      { text: '取消', style: 'cancel', onPress: () => finish(null) },
    ]);
  });
}

function canUsePhotoLibrary(permission: ImagePickerPermission): boolean {
  if (permission.granted) return true;
  return permission.accessPrivileges === 'limited' || permission.status === 'limited';
}

export async function pickFromPhotos(): Promise<PickedMediaFile | null> {
  const picker = loadImagePickerModule();

  if (Platform.OS === 'android') {
    const permission = await picker.requestMediaLibraryPermissionsAsync();
    if (!canUsePhotoLibrary(permission)) {
      throw new MediaPickError('需要照片圖庫權限才能從照片匯入');
    }
  } else {
    try {
      const current = await picker.getMediaLibraryPermissionsAsync();
      if (!canUsePhotoLibrary(current) && current.status !== 'denied') {
        await picker.requestMediaLibraryPermissionsAsync();
      } else if (current.status === 'denied') {
        throw new MediaPickError('照片權限已關閉。請到系統設定開啟後再試。');
      }
    } catch (error) {
      if (error instanceof MediaPickError) throw error;
    }
  }

  const result = await picker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  });

  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (!asset?.uri) throw new MediaPickError('無法讀取所選照片');
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? 'image/jpeg',
    name: asset.fileName ?? 'photo.jpg',
  };
}

export async function pickFromCamera(): Promise<PickedMediaFile | null> {
  const picker = loadImagePickerModule();
  const permission = await picker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new MediaPickError('需要相機權限才能掃描');
  }

  const result = await picker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1,
    exif: false,
  });

  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (!asset?.uri) throw new MediaPickError('無法讀取掃描結果');
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? 'image/jpeg',
    name: asset.fileName ?? `scan-${Date.now()}.jpg`,
  };
}

async function pickFromFiles(): Promise<PickedMediaFile | null> {
  const picker = loadDocumentPickerModule();
  await waitForNativePicker();
  const result = await picker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (!asset?.uri) throw new MediaPickError('無法讀取所選檔案');
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? null,
    name: asset.name ?? 'document',
  };
}

/**
 * Photos, camera, or Files (PDF / electronic visa).
 * Uses sync require() for native modules — avoids dynamic import() bundle errors.
 */
export async function pickPrivateDocumentFile(): Promise<PickedMediaFile | null> {
  const source = await chooseDocumentSource();
  if (!source) return null;
  await waitForSheetDismiss();
  if (source === 'photos') return pickFromPhotos();
  if (source === 'camera') return pickFromCamera();
  return pickFromFiles();
}

/** @deprecated Prefer pickPrivateDocumentFile (includes Files). */
export async function pickMediaFile(): Promise<PickedMediaFile | null> {
  return pickPrivateDocumentFile();
}
