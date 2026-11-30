import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
  TripAttachmentSlot,
  TripSharedDocument,
  TripSharedDocumentsState,
} from '../types/tripSharedDocuments';
import { createId } from './id';

export const TRIP_SHARED_DOCUMENTS_STORAGE_KEY = '@travel-plan/trip-shared-documents/v1';
export const TRIP_SHARED_DOCUMENTS_DIR_NAME = 'travel-plan-shared-docs';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseSlot(value: unknown): TripAttachmentSlot {
  const record = asRecord(value);
  if (!record || typeof record.kind !== 'string') {
    return { kind: 'general' };
  }
  switch (record.kind) {
    case 'flightOutbound':
    case 'flightReturn':
    case 'flightBoth':
    case 'carRental':
    case 'general':
      return { kind: record.kind };
    case 'dayLodging':
      if (typeof record.dayId === 'string' && record.dayId.length > 0) {
        return { kind: 'dayLodging', dayId: record.dayId };
      }
      return { kind: 'general' };
    default:
      return { kind: 'general' };
  }
}

function parseDocument(value: unknown): TripSharedDocument | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string' || typeof record.tripId !== 'string') return null;
  if (typeof record.title !== 'string' || typeof record.storedFileName !== 'string') return null;
  return {
    id: record.id,
    tripId: record.tripId,
    slot: parseSlot(record.slot),
    title: record.title,
    storedFileName: record.storedFileName,
    mimeType: typeof record.mimeType === 'string' ? record.mimeType : null,
    originalName: typeof record.originalName === 'string' ? record.originalName : null,
    previewText: typeof record.previewText === 'string' ? record.previewText : null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  };
}

export function normalizeTripSharedDocumentsState(value: unknown): TripSharedDocumentsState {
  const record = asRecord(value);
  const raw = Array.isArray(record?.documents) ? record.documents : [];
  return {
    documents: raw
      .map(parseDocument)
      .filter((doc): doc is TripSharedDocument => doc != null),
  };
}

export async function loadTripSharedDocumentsState(): Promise<TripSharedDocumentsState> {
  try {
    const raw = await AsyncStorage.getItem(TRIP_SHARED_DOCUMENTS_STORAGE_KEY);
    if (!raw) return { documents: [] };
    return normalizeTripSharedDocumentsState(JSON.parse(raw) as unknown);
  } catch {
    return { documents: [] };
  }
}

export async function saveTripSharedDocumentsState(
  state: TripSharedDocumentsState,
): Promise<void> {
  const normalized = normalizeTripSharedDocumentsState(state);
  await AsyncStorage.setItem(TRIP_SHARED_DOCUMENTS_STORAGE_KEY, JSON.stringify(normalized));
}

async function getSharedDocsDirectory(): Promise<{
  File: typeof import('expo-file-system').File;
  dir: InstanceType<typeof import('expo-file-system').Directory>;
}> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const dir = new Directory(Paths.document, TRIP_SHARED_DOCUMENTS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return { File, dir };
}

export async function resolveTripSharedDocumentUri(
  storedFileName: string | null,
): Promise<string | null> {
  if (!storedFileName) return null;
  try {
    const { File, dir } = await getSharedDocsDirectory();
    const file = new File(dir, storedFileName);
    if (!file.exists) return null;
    return file.uri;
  } catch {
    return null;
  }
}

function extensionForShare(mimeType: string | null, originalName: string | null): string {
  if (originalName) {
    const match = /\.([a-z0-9]+)$/i.exec(originalName);
    if (match?.[1]) return match[1].toLowerCase();
  }
  const mime = (mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) {
    if (mime.includes('png')) return 'png';
    if (mime.includes('heic')) return 'heic';
    if (mime.includes('webp')) return 'webp';
    return 'jpg';
  }
  if (mime.startsWith('text/')) return 'txt';
  return 'bin';
}

async function copyUriIntoStore(sourceUri: string, destFileName: string): Promise<void> {
  const { File, dir } = await getSharedDocsDirectory();
  const dest = new File(dir, destFileName);
  if (dest.exists) dest.delete();
  const source = new File(sourceUri);
  source.copy(dest);
}

async function writeTextIntoStore(contents: string, destFileName: string): Promise<void> {
  const { File, dir } = await getSharedDocsDirectory();
  const dest = new File(dir, destFileName);
  if (dest.exists) dest.delete();
  dest.create({ intermediates: true });
  dest.write(contents);
}

export type IncomingSharePayload = {
  title?: string | null;
  text?: string | null;
  webUrl?: string | null;
  files?: Array<{
    path: string;
    mimeType?: string | null;
    fileName?: string | null;
  }> | null;
};

/**
 * Persist one share into a trip section. Prefers files; otherwise saves text/url as .txt.
 */
export async function saveShareIntentToTrip(
  tripId: string,
  payload: IncomingSharePayload,
  slot: TripAttachmentSlot = { kind: 'general' },
  options?: { caption?: string },
): Promise<TripSharedDocument[]> {
  const state = await loadTripSharedDocumentsState();
  const created: TripSharedDocument[] = [];
  const now = new Date().toISOString();
  const caption = options?.caption?.trim() ?? '';

  const files = payload.files?.filter((file) => Boolean(file?.path)) ?? [];
  if (files.length > 0) {
    for (const file of files) {
      const originalName = file.fileName ?? null;
      const mimeType = file.mimeType ?? null;
      const ext = extensionForShare(mimeType, originalName);
      const id = createId('sdoc');
      const storedFileName = `${id}.${ext}`;
      await copyUriIntoStore(file.path, storedFileName);
      const doc: TripSharedDocument = {
        id,
        tripId,
        slot,
        title: (
          caption ||
          payload.title?.trim() ||
          '附件'
        ).slice(0, 120),
        storedFileName,
        mimeType,
        originalName,
        previewText: null,
        createdAt: now,
      };
      created.push(doc);
    }
  } else {
    const textParts = [payload.title, payload.text, payload.webUrl]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part && part.length > 0));
    if (textParts.length === 0) {
      throw new Error('沒有可儲存的分享內容');
    }
    const body = textParts.join('\n\n');
    const id = createId('sdoc');
    const storedFileName = `${id}.txt`;
    await writeTextIntoStore(body, storedFileName);
    created.push({
      id,
      tripId,
      slot,
      title: (caption || payload.title?.trim() || payload.webUrl || '分享文字').slice(
        0,
        120,
      ),
      storedFileName,
      mimeType: 'text/plain',
      originalName: 'share.txt',
      previewText: body.slice(0, 2000),
      createdAt: now,
    });
  }

  const next: TripSharedDocumentsState = {
    documents: [...created, ...state.documents],
  };
  await saveTripSharedDocumentsState(next);
  return created;
}

export async function listTripSharedDocuments(tripId: string): Promise<TripSharedDocument[]> {
  const state = await loadTripSharedDocumentsState();
  return state.documents.filter((doc) => doc.tripId === tripId);
}

export async function updateTripSharedDocumentSlot(
  documentId: string,
  slot: TripAttachmentSlot,
): Promise<void> {
  const state = await loadTripSharedDocumentsState();
  await saveTripSharedDocumentsState({
    documents: state.documents.map((doc) =>
      doc.id === documentId ? { ...doc, slot } : doc,
    ),
  });
}

export async function deleteTripSharedDocument(documentId: string): Promise<void> {
  const state = await loadTripSharedDocumentsState();
  const target = state.documents.find((doc) => doc.id === documentId);
  if (!target) return;
  try {
    const { File, dir } = await getSharedDocsDirectory();
    const file = new File(dir, target.storedFileName);
    if (file.exists) file.delete();
  } catch {
    // best-effort
  }
  await saveTripSharedDocumentsState({
    documents: state.documents.filter((doc) => doc.id !== documentId),
  });
}
