import { Directory, File, Paths } from 'expo-file-system';

import {
  getDisplayImageUri,
  isDirectoryEntry,
  isFileEntry,
  fileHasContent,
  fileLikelyHasContent,
  writeSourceToNewFile,
} from './collectibleFileIO';
import { normalizeFileUri } from './normalizeFileUri';
import {
  isStoredCollectibleKind,
  normalizeCollectibleKind,
  COLLECTIBLE_KINDS,
  CANONICAL_COLLECTIBLE_KIND,
  type RouteCollectible,
  type CollectibleKind,
} from '../types/routeCollectible';

const ROOT_DIR_NAME = 'route-collectibles';

const MIME_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

function extensionFromMimeType(mimeType?: string | null): string | null {
  if (!mimeType) {
    return null;
  }

  const normalized = mimeType.trim().toLowerCase();
  return MIME_EXTENSION[normalized] ?? null;
}

function extensionFromUri(uri: string): string | null {
  const cleanUri = uri.split('?')[0] ?? uri;
  const match = cleanUri.match(/(\.[a-z0-9]{2,5})$/i);
  return match?.[1]?.toLowerCase() ?? null;
}

function ensureDirectory(path: Directory): Directory {
  if (!path.exists) {
    path.create({ idempotent: true });
  }
  return path;
}

export function getCollectibleRootDirectory(): Directory {
  return ensureDirectory(new Directory(Paths.document, ROOT_DIR_NAME));
}

export function getRouteCollectibleDirectory(
  routeId: number,
  kind: CollectibleKind,
): Directory {
  const root = getCollectibleRootDirectory();
  const castleDir = ensureDirectory(new Directory(root, String(routeId)));
  return ensureDirectory(new Directory(castleDir, kind));
}

function isCollectibleFile(entry: Directory | File): entry is File {
  return isFileEntry(entry);
}

function getStoredFileByteLength(file: File): number {
  const reportedSize = file.info().size ?? 0;
  if (reportedSize > 0) {
    return reportedSize;
  }

  try {
    return file.bytesSync().length;
  } catch {
    return 0;
  }
}

function getFileCreatedAt(file: File): number {
  const timestampMatch = file.name.match(/-(\d{10,})/);
  if (timestampMatch) {
    return Number(timestampMatch[1]);
  }

  try {
    const info = file.info();
    if (info.modificationTime != null && info.modificationTime > 0) {
      return info.modificationTime;
    }
  } catch {
    // Fall back to current time when metadata is unavailable.
  }

  return Date.now();
}

function parseCollectibleFile(
  routeId: number,
  kind: CollectibleKind,
  file: File,
): RouteCollectible | null {
  if (!file.exists) {
    return null;
  }

  if (!fileLikelyHasContent(file) && getStoredFileByteLength(file) <= 0) {
    return null;
  }

  const createdAt = getFileCreatedAt(file);

  return {
    id: file.name,
    routeId,
    kind,
    uri: getDisplayImageUri(file.uri),
    filename: file.name,
    mimeType: file.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
    createdAt,
  };
}

export function getCollectibleZipPath(
  routeId: number,
  kind: CollectibleKind,
  filename: string,
): string {
  return `route-collectibles/${routeId}/${kind}/${filename}`;
}

export function listAllCollectibles(): RouteCollectible[] {
  const root = getCollectibleRootDirectory();
  if (!root.exists) {
    return [];
  }

  const results: RouteCollectible[] = [];

  for (const castleEntry of root.list()) {
    if (!isDirectoryEntry(castleEntry)) {
      continue;
    }

    const routeId = Number(castleEntry.name);
    if (!Number.isFinite(routeId) || routeId <= 0) {
      continue;
    }

    for (const kindEntry of castleEntry.list()) {
      if (!isDirectoryEntry(kindEntry)) {
        continue;
      }

      const normalizedKind = normalizeCollectibleKind(kindEntry.name);
      if (!normalizedKind || !isStoredCollectibleKind(kindEntry.name)) {
        continue;
      }

      for (const fileEntry of kindEntry.list()) {
        if (!isCollectibleFile(fileEntry)) {
          continue;
        }

        const item = parseCollectibleFile(routeId, normalizedKind, fileEntry);
        if (item) {
          results.push(item);
        }
      }
    }
  }

  return results.sort((left, right) => right.createdAt - left.createdAt);
}

export function listCollectiblesForCastleIds(
  routeIds: readonly number[],
): RouteCollectible[] {
  const uniqueIds = [...new Set(routeIds)];
  const results: RouteCollectible[] = [];

  for (const routeId of uniqueIds) {
    for (const kind of COLLECTIBLE_KINDS) {
      results.push(...listRouteCollectibles(routeId, kind));
    }
  }

  return results;
}

export function listRouteCollectibles(
  routeId: number,
  kind: CollectibleKind,
): RouteCollectible[] {
  const directory = getRouteCollectibleDirectory(routeId, kind);
  if (!directory.exists) {
    return [];
  }

  return directory
    .list()
    .filter(isCollectibleFile)
    .map((file) => parseCollectibleFile(routeId, kind, file))
    .filter((item): item is RouteCollectible => item != null)
    .sort((left, right) => right.createdAt - left.createdAt);
}

export function clearRouteCollectibleDirectory(
  routeId: number,
  kind: CollectibleKind,
): void {
  const directory = getRouteCollectibleDirectory(routeId, kind);
  if (!directory.exists) {
    return;
  }

  for (const entry of directory.list()) {
    if (isCollectibleFile(entry)) {
      try {
        entry.delete();
      } catch {
        // Continue clearing remaining files.
      }
    }
  }
}

export async function saveRouteCollectibleFromUri(
  routeId: number,
  kind: CollectibleKind,
  sourceUri: string,
  mimeType?: string | null,
  options?: { base64Data?: string | null },
): Promise<RouteCollectible> {
  const directory = getRouteCollectibleDirectory(routeId, kind);
  const extension =
    extensionFromMimeType(mimeType) ?? extensionFromUri(sourceUri) ?? '.jpg';

  const filename = `${kind}-${Date.now()}${extension}`;
  const destination = await writeSourceToNewFile(
    sourceUri,
    directory,
    filename,
    { base64Data: options?.base64Data },
  );

  const collectible = parseCollectibleFile(routeId, kind, destination);
  if (!collectible || !(await fileHasContent(destination))) {
    if (destination.exists) {
      destination.delete();
    }
    throw new Error('Failed to save collectible');
  }

  return collectible;
}

export function getCollectibleDisplayUri(item: RouteCollectible): string {
  return getDisplayImageUri(item.uri);
}

export function deleteRouteCollectible(item: RouteCollectible): void {
  const file = new File(normalizeFileUri(item.uri));
  if (file.exists) {
    file.delete();
  }
}

export function isImageCollectible(item: RouteCollectible): boolean {
  return item.mimeType?.startsWith('image/') ?? !item.filename.endsWith('.pdf');
}
