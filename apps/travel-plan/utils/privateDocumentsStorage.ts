import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
  PrivateDocument,
  PrivateDocumentKind,
  PrivateDocumentsState,
} from '../types/privateDocuments';
import { createId } from './id';

/** Metadata only — binary files live under the app document directory. */
export const PRIVATE_DOCUMENTS_STORAGE_KEY = '@travel-plan/private-documents/v1';

/** Subfolder under Paths.document; never included in trip JSON backup/share. */
export const PRIVATE_DOCUMENTS_DIR_NAME = 'travel-plan-private-docs';

/**
 * Marker for future trip share / backup pipelines:
 * private document binaries + this metadata must stay out of shared trip packages.
 */
export const PRIVATE_DATA_EXCLUDED_FROM_TRIP_SHARE = true;

const ACCEPTED_MIME_PREFIXES = ['image/', 'application/pdf'] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function createPassportDocument(): PrivateDocument {
  return {
    id: createId('pdoc'),
    kind: 'passport',
    label: '護照',
    storedFileName: null,
    mimeType: null,
    originalName: null,
    updatedAt: null,
  };
}

export function createCustomPrivateDocument(label = ''): PrivateDocument {
  return {
    id: createId('pdoc'),
    kind: 'custom',
    label,
    storedFileName: null,
    mimeType: null,
    originalName: null,
    updatedAt: null,
  };
}

export function createDefaultPrivateDocumentsState(): PrivateDocumentsState {
  return { documents: [createPassportDocument()] };
}

function parseDocument(value: unknown): PrivateDocument | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string' || record.id.length === 0) {
    return null;
  }
  const kind: PrivateDocumentKind = record.kind === 'passport' ? 'passport' : 'custom';
  return {
    id: record.id,
    kind,
    label:
      typeof record.label === 'string' && record.label.trim().length > 0
        ? record.label.trim()
        : kind === 'passport'
          ? '護照'
          : '未命名證件',
    storedFileName:
      typeof record.storedFileName === 'string' && record.storedFileName.length > 0
        ? record.storedFileName
        : null,
    mimeType: typeof record.mimeType === 'string' ? record.mimeType : null,
    originalName: typeof record.originalName === 'string' ? record.originalName : null,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
  };
}

export function normalizePrivateDocumentsState(value: unknown): PrivateDocumentsState {
  const record = asRecord(value);
  const rawDocs = Array.isArray(record?.documents) ? record.documents : [];
  const documents = rawDocs
    .map((item) => parseDocument(item))
    .filter((item): item is PrivateDocument => item != null);

  if (!documents.some((doc) => doc.kind === 'passport')) {
    return { documents: [createPassportDocument(), ...documents] };
  }
  return { documents };
}

export async function loadPrivateDocumentsState(): Promise<PrivateDocumentsState> {
  try {
    const raw = await AsyncStorage.getItem(PRIVATE_DOCUMENTS_STORAGE_KEY);
    if (!raw) {
      return createDefaultPrivateDocumentsState();
    }
    return normalizePrivateDocumentsState(JSON.parse(raw) as unknown);
  } catch {
    return createDefaultPrivateDocumentsState();
  }
}

export async function savePrivateDocumentsState(state: PrivateDocumentsState): Promise<void> {
  const normalized = normalizePrivateDocumentsState(state);
  await AsyncStorage.setItem(PRIVATE_DOCUMENTS_STORAGE_KEY, JSON.stringify(normalized));
}

export function isAcceptedPrivateDocumentMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  const lower = mimeType.toLowerCase();
  return ACCEPTED_MIME_PREFIXES.some(
    (prefix) => lower === prefix.replace(/\/$/, '') || lower.startsWith(prefix),
  );
}

export function extensionForMime(mimeType: string | null | undefined, originalName?: string | null): string {
  if (originalName) {
    const match = /\.([a-z0-9]+)$/i.exec(originalName);
    if (match?.[1]) {
      return match[1].toLowerCase();
    }
  }
  const lower = (mimeType ?? '').toLowerCase();
  if (lower === 'application/pdf') return 'pdf';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'jpg';
  if (lower === 'image/png') return 'png';
  if (lower === 'image/heic') return 'heic';
  if (lower === 'image/webp') return 'webp';
  if (lower.startsWith('image/')) return 'jpg';
  return 'bin';
}

async function getPrivateDocumentsDirectory(): Promise<{
  Directory: typeof import('expo-file-system').Directory;
  File: typeof import('expo-file-system').File;
  Paths: typeof import('expo-file-system').Paths;
  dir: InstanceType<typeof import('expo-file-system').Directory>;
}> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const dir = new Directory(Paths.document, PRIVATE_DOCUMENTS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return { Directory, File, Paths, dir };
}

export async function resolvePrivateDocumentUri(
  storedFileName: string | null,
): Promise<string | null> {
  if (!storedFileName) return null;
  try {
    const { File, dir } = await getPrivateDocumentsDirectory();
    const file = new File(dir, storedFileName);
    if (!file.exists) return null;
    return file.uri;
  } catch {
    return null;
  }
}

/** Resolve the settings passport document file URI, if uploaded. */
export async function resolvePassportPrivateFileUri(): Promise<string | null> {
  const file = await resolvePassportPrivateFile();
  return file?.uri ?? null;
}

export async function resolvePassportPrivateFile(): Promise<{
  uri: string;
  mimeType: string | null;
  label: string;
} | null> {
  const state = await loadPrivateDocumentsState();
  const passport = state.documents.find((doc) => doc.kind === 'passport');
  if (!passport?.storedFileName) {
    return null;
  }
  const uri = await resolvePrivateDocumentUri(passport.storedFileName);
  if (!uri) return null;
  return {
    uri,
    mimeType: passport.mimeType,
    label: passport.label || '護照',
  };
}

export async function deletePrivateStoredFile(storedFileName: string | null): Promise<void> {
  if (!storedFileName) return;
  try {
    const { File, dir } = await getPrivateDocumentsDirectory();
    const file = new File(dir, storedFileName);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup.
  }
}

export async function storePrivateFileFromUri(
  sourceUri: string,
  destFileName: string,
): Promise<string> {
  return copyIntoPrivateStore(sourceUri, destFileName);
}

/**
 * Immediately copy a picker result into the private store so ImagePicker /
 * DocumentPicker temp URIs cannot vanish while the user types a caption.
 */
export async function stagePickedPrivateFile(asset: {
  uri: string;
  mimeType?: string | null;
  name?: string | null;
}): Promise<{
  uri: string;
  mimeType: string | null;
  name: string | null;
  stagedFileName: string;
}> {
  const mimeType = asset.mimeType ?? null;
  const ext = extensionForMime(mimeType, asset.name);
  const stagedFileName = `staging-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const uri = await copyIntoPrivateStore(asset.uri, stagedFileName);
  return {
    uri,
    mimeType:
      mimeType ??
      (ext === 'pdf' ? 'application/pdf' : 'image/jpeg'),
    name: asset.name ?? stagedFileName,
    stagedFileName,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

async function writeBytesToDest(
  dest: InstanceType<typeof import('expo-file-system').File>,
  bytes: Uint8Array,
): Promise<void> {
  if (dest.exists) {
    dest.delete();
  }
  dest.create({ intermediates: true, overwrite: true });
  dest.write(bytes);
}

/**
 * Copy any picker / share URI into the private docs folder.
 * ImagePicker temp files and non-file:// schemes often break File.copy — fall back
 * through bytes / fetch / legacy copyAsync.
 */
async function copyIntoPrivateStore(
  sourceUri: string,
  destFileName: string,
): Promise<string> {
  if (!sourceUri?.trim()) {
    throw new Error('無法儲存證件檔案（沒有來源路徑）');
  }

  const { File, dir } = await getPrivateDocumentsDirectory();
  const dest = new File(dir, destFileName);
  if (dest.exists) {
    dest.delete();
  }

  const attempts: string[] = [];

  try {
    const source = new File(sourceUri);
    if (source.exists) {
      source.copy(dest);
      if (dest.exists) return dest.uri;
      attempts.push('copy: completed but destination missing');
    } else {
      attempts.push('copy: source missing');
    }
  } catch (error) {
    attempts.push(`copy: ${errorMessage(error)}`);
  }

  try {
    const source = new File(sourceUri);
    const bytes = await source.bytes();
    if (bytes.byteLength > 0) {
      await writeBytesToDest(dest, bytes);
      if (dest.exists) return dest.uri;
    }
    attempts.push('bytes: empty or destination missing');
  } catch (error) {
    attempts.push(`bytes: ${errorMessage(error)}`);
  }

  try {
    const response = await fetch(sourceUri);
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('empty body');
    }
    await writeBytesToDest(dest, new Uint8Array(buffer));
    if (dest.exists) return dest.uri;
    attempts.push('fetch: destination missing');
  } catch (error) {
    attempts.push(`fetch: ${errorMessage(error)}`);
  }

  try {
    const legacy = await import('expo-file-system/legacy');
    await legacy.copyAsync({ from: sourceUri, to: dest.uri });
    if (dest.exists) return dest.uri;
    attempts.push('legacy: destination missing');
  } catch (error) {
    attempts.push(`legacy: ${errorMessage(error)}`);
  }

  throw new Error(`無法儲存證件檔案（${attempts.join(' · ')}）`);
}

export type AttachPrivateDocumentResult = {
  state: PrivateDocumentsState;
  document: PrivateDocument;
};

export async function attachFileToPrivateDocument(
  state: PrivateDocumentsState,
  documentId: string,
  asset: {
    uri: string;
    mimeType?: string | null;
    name?: string | null;
  },
): Promise<AttachPrivateDocumentResult> {
  const current = state.documents.find((doc) => doc.id === documentId);
  if (!current) {
    throw new Error('找不到證件項目');
  }

  const mimeType = asset.mimeType ?? null;
  if (mimeType && !isAcceptedPrivateDocumentMime(mimeType)) {
    throw new Error('僅支援 PDF 或圖檔');
  }
  if (!mimeType) {
    const ext = extensionForMime(null, asset.name);
    if (ext !== 'pdf' && !['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif'].includes(ext)) {
      throw new Error('僅支援 PDF 或圖檔');
    }
  }

  const inferredMime =
    mimeType ??
    (extensionForMime(null, asset.name) === 'pdf' ? 'application/pdf' : 'image/jpeg');
  const ext = extensionForMime(inferredMime, asset.name);
  const storedFileName = `${documentId}.${ext}`;

  await deletePrivateStoredFile(current.storedFileName);
  await copyIntoPrivateStore(asset.uri, storedFileName);

  const nextDoc: PrivateDocument = {
    ...current,
    storedFileName,
    mimeType: inferredMime,
    originalName: asset.name ?? current.originalName,
    updatedAt: new Date().toISOString(),
  };
  const nextState: PrivateDocumentsState = {
    documents: state.documents.map((doc) => (doc.id === documentId ? nextDoc : doc)),
  };
  await savePrivateDocumentsState(nextState);
  return { state: nextState, document: nextDoc };
}

export async function updatePrivateDocumentLabel(
  state: PrivateDocumentsState,
  documentId: string,
  label: string,
): Promise<PrivateDocumentsState> {
  const nextState: PrivateDocumentsState = {
    documents: state.documents.map((doc) =>
      doc.id === documentId
        ? {
            ...doc,
            label: label.trim().length > 0 ? label.trim() : doc.kind === 'passport' ? '護照' : '未命名證件',
          }
        : doc,
    ),
  };
  await savePrivateDocumentsState(nextState);
  return nextState;
}

export async function addCustomPrivateDocument(
  state: PrivateDocumentsState,
  label = '',
): Promise<PrivateDocumentsState> {
  const nextState: PrivateDocumentsState = {
    documents: [...state.documents, createCustomPrivateDocument(label)],
  };
  await savePrivateDocumentsState(nextState);
  return nextState;
}

export async function removePrivateDocument(
  state: PrivateDocumentsState,
  documentId: string,
): Promise<PrivateDocumentsState> {
  const target = state.documents.find((doc) => doc.id === documentId);
  if (!target) return state;
  if (target.kind === 'passport') {
    throw new Error('護照項目不可刪除，可改為清除檔案或更換');
  }
  await deletePrivateStoredFile(target.storedFileName);
  const nextState: PrivateDocumentsState = {
    documents: state.documents.filter((doc) => doc.id !== documentId),
  };
  await savePrivateDocumentsState(nextState);
  return nextState;
}

export async function clearPrivateDocumentFile(
  state: PrivateDocumentsState,
  documentId: string,
): Promise<PrivateDocumentsState> {
  const target = state.documents.find((doc) => doc.id === documentId);
  if (!target) return state;
  await deletePrivateStoredFile(target.storedFileName);
  const nextState: PrivateDocumentsState = {
    documents: state.documents.map((doc) =>
      doc.id === documentId
        ? {
            ...doc,
            storedFileName: null,
            mimeType: null,
            originalName: null,
            updatedAt: null,
          }
        : doc,
    ),
  };
  await savePrivateDocumentsState(nextState);
  return nextState;
}

export function privateDocumentFileSummary(doc: PrivateDocument): string {
  if (!doc.storedFileName) {
    return '尚未上傳檔案';
  }
  if (doc.mimeType?.startsWith('image/')) return '已上傳圖檔';
  if (doc.mimeType === 'application/pdf') return '已上傳 PDF';
  return '已上傳檔案';
}
