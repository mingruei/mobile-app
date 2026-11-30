import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { getInfoAsync } from 'expo-file-system/legacy';
import { strToU8, zipSync } from 'fflate';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { unzip as unzipNativeArchive } from 'react-native-zip-archive';

import {
  COLLECTIBLE_BACKUP_MANIFEST_NAME,
  COLLECTIBLE_BACKUP_PROGRESS_NAME,
  COLLECTIBLE_BACKUP_VERSION,
  COLLECTIBLE_BACKUP_ZIP_PREFIX,
  type CollectibleBackupEntry,
  type CollectibleBackupManifest,
  type CollectibleImportMode,
  type CollectibleImportResult,
} from '../types/collectibleBackup';
import { COLLECTIBLE_PROGRESS_FIELD, isCollectibleKind, type CollectibleKind } from '../types/routeCollectible';
import {
  EMPTY_ROUTE_PROGRESS_ENTRY,
  ROUTE_PROGRESS_FIELDS,
  withFieldUpdate,
  type RouteProgressField,
  type RouteProgressMap,
} from '../types/routeProgress';
import {
  getCollectibleZipPath,
  getRouteCollectibleDirectory,
  listAllCollectibles,
} from './routeCollectibleStorage';
import {
  copySourceUriToFile,
  fileHasContent,
  fileLikelyHasContent,
  isDirectoryEntry,
  isFileEntry,
  readSourceBytes,
} from './collectibleFileIO';
import { loadProgressMap, saveProgressMap } from './routeProgressStorage';
import { normalizeZipEntryPath, validateManifest } from './collectibleBackupManifest';
import {
  mergeProgressMaps,
  mergeProgressMapsPatch,
  normalizeProgressMap,
  serializeProgressMap,
} from './mergeProgressMap';
import { normalizeFileUri } from './normalizeFileUri';
import { waitForNativePicker } from './waitForNativePicker';

const ZIP_MIME_TYPE = 'application/zip';

const ZIP_PICKER_TYPES =
  Platform.OS === 'ios'
    ? (['public.zip-archive', 'com.pkzip-archive', 'application/zip'] as const)
    : (['application/zip', 'application/x-zip-compressed', '*/*'] as const);

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, Platform.OS === 'android' ? 16 : 0);
  });
}

function hasExportableProgress(progressMap: RouteProgressMap): boolean {
  return Object.values(progressMap).some((entry) =>
    ROUTE_PROGRESS_FIELDS.some((field) => entry[field]),
  );
}

function countProgressRoutes(progressMap: RouteProgressMap): number {
  return Object.keys(progressMap).length;
}

function countChangedProgressRoutes(before: RouteProgressMap, after: RouteProgressMap): number {
  const ids = new Set([...Object.keys(before), ...Object.keys(after)].map(Number));
  let changed = 0;

  for (const routeId of ids) {
    const previous = before[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
    const next = after[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;

    if (
      ROUTE_PROGRESS_FIELDS.some(
        (field) =>
          previous[field] !== next[field] || previous.updatedAt[field] !== next.updatedAt[field],
      )
    ) {
      changed += 1;
    }
  }

  return changed;
}

async function stageImportArchive(sourceUri: string): Promise<File> {
  const importDir = new Directory(Paths.cache, 'collectible-import');
  if (!importDir.exists) {
    importDir.create({ idempotent: true });
  }

  const cachedZip = new File(importDir, `import-${Date.now()}.zip`);
  if (cachedZip.exists) {
    cachedZip.delete();
  }

  try {
    await copySourceUriToFile(sourceUri, cachedZip);
  } catch {
    throw new Error('collectible-backup-read-failed');
  }

  await yieldToMainThread();

  if (fileLikelyHasContent(cachedZip) || (await fileHasContent(cachedZip))) {
    return cachedZip;
  }

  for (const uri of [normalizeFileUri(cachedZip.uri), cachedZip.uri]) {
    try {
      const info = await getInfoAsync(uri);
      if (info.exists && (info.size ?? 0) > 0) {
        return cachedZip;
      }
    } catch {
      // Try the next URI format.
    }
  }

  throw new Error('collectible-backup-read-failed');
}

function getFilesystemPath(uri: string): string {
  const normalized = normalizeFileUri(uri);
  if (normalized.startsWith('file://')) {
    return decodeURI(normalized.slice('file://'.length));
  }

  return normalized;
}

function getExtractedEntryFile(extractDir: Directory, zipPath: string): File {
  const parts = normalizeZipEntryPath(zipPath).split('/');
  let currentDir = extractDir;

  for (let index = 0; index < parts.length - 1; index += 1) {
    currentDir = new Directory(currentDir, parts[index]);
  }

  return new File(currentDir, parts[parts.length - 1] ?? '');
}

function buildManifestFromExtractedDirectory(
  extractDir: Directory,
): CollectibleBackupManifest | null {
  const root = new Directory(extractDir, COLLECTIBLE_BACKUP_ZIP_PREFIX);
  if (!root.exists) {
    return null;
  }

  const collectibles: CollectibleBackupEntry[] = [];

  for (const routeEntry of root.list()) {
    if (!isDirectoryEntry(routeEntry)) {
      continue;
    }

    const routeId = Number(routeEntry.name);
    if (!Number.isFinite(routeId) || routeId <= 0) {
      continue;
    }

    for (const kindEntry of routeEntry.list()) {
      if (!isDirectoryEntry(kindEntry)) {
        continue;
      }

      const kind = kindEntry.name;
      if (!isCollectibleKind(kind)) {
        continue;
      }

      for (const fileEntry of kindEntry.list()) {
        if (!isFileEntry(fileEntry)) {
          continue;
        }

        collectibles.push({
          routeId,
          kind,
          filename: fileEntry.name,
          mimeType: fileEntry.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
          createdAt: Date.now(),
          zipPath: getCollectibleZipPath(routeId, kind, fileEntry.name),
        });
      }
    }
  }

  if (collectibles.length === 0) {
    return null;
  }

  return {
    version: COLLECTIBLE_BACKUP_VERSION,
    exportedAt: Date.now(),
    collectibles,
  };
}

async function readManifestFromExtractDir(
  extractDir: Directory,
): Promise<CollectibleBackupManifest> {
  const progressFile = new File(extractDir, COLLECTIBLE_BACKUP_PROGRESS_NAME);
  const allowEmptyCollectibles = progressFile.exists;
  const manifestFile = new File(extractDir, COLLECTIBLE_BACKUP_MANIFEST_NAME);
  if (manifestFile.exists) {
    try {
      let text = await manifestFile.text();
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
      }

      return validateManifest(JSON.parse(text), { allowEmptyCollectibles });
    } catch {
      // Fall back to scanning extracted files.
    }
  }

  const rebuilt = buildManifestFromExtractedDirectory(extractDir);
  if (rebuilt) {
    return rebuilt;
  }

  if (allowEmptyCollectibles) {
    return {
      version: COLLECTIBLE_BACKUP_VERSION,
      exportedAt: Date.now(),
      collectibles: [],
    };
  }

  throw new Error('collectible-backup-invalid-manifest');
}

async function extractArchiveOnDevice(zipFile: File): Promise<Directory> {
  const importRoot = new Directory(Paths.cache, 'collectible-import');
  if (!importRoot.exists) {
    importRoot.create({ idempotent: true });
  }

  const extractDir = new Directory(importRoot, `extracted-${Date.now()}`);
  if (extractDir.exists) {
    extractDir.delete();
  }
  extractDir.create({ idempotent: true });

  try {
    await unzipNativeArchive(getFilesystemPath(zipFile.uri), getFilesystemPath(extractDir.uri));
  } catch {
    throw new Error('collectible-backup-invalid-archive');
  }

  const manifestFile = new File(extractDir, COLLECTIBLE_BACKUP_MANIFEST_NAME);
  const progressFile = new File(extractDir, COLLECTIBLE_BACKUP_PROGRESS_NAME);
  const collectiblesRoot = new Directory(extractDir, COLLECTIBLE_BACKUP_ZIP_PREFIX);
  if (!manifestFile.exists && !collectiblesRoot.exists && !progressFile.exists) {
    throw new Error('collectible-backup-invalid-archive');
  }

  return extractDir;
}

function cleanupImportArtifacts(stagedZip: File, extractDir: Directory | null): void {
  try {
    if (stagedZip.exists) {
      stagedZip.delete();
    }
  } catch {
    // Best-effort cleanup only.
  }

  if (!extractDir?.exists) {
    return;
  }

  try {
    extractDir.delete();
  } catch {
    // Best-effort cleanup only.
  }
}

async function readImportedProgress(extractDir: Directory): Promise<RouteProgressMap | null> {
  const progressFile = new File(extractDir, COLLECTIBLE_BACKUP_PROGRESS_NAME);
  if (!progressFile.exists) {
    return null;
  }

  let text = await progressFile.text();
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const importedProgress = normalizeProgressMap(JSON.parse(text));
  if (!hasExportableProgress(importedProgress)) {
    return null;
  }

  return importedProgress;
}

function applyImportedProgress(
  localProgress: RouteProgressMap,
  importedProgress: RouteProgressMap,
  mode: CollectibleImportMode,
): RouteProgressMap {
  if (mode === 'replace') {
    return mergeProgressMapsPatch(localProgress, importedProgress);
  }

  return mergeProgressMaps(importedProgress, localProgress);
}

async function mergeImportedProgress(
  extractDir: Directory,
  mode: CollectibleImportMode,
): Promise<number> {
  let importedProgress: RouteProgressMap;
  try {
    const parsed = await readImportedProgress(extractDir);
    if (!parsed) {
      return 0;
    }

    importedProgress = parsed;
  } catch {
    throw new Error('collectible-backup-invalid-progress');
  }

  const localProgress = await loadProgressMap();
  const mergedProgress = applyImportedProgress(localProgress, importedProgress, mode);
  const changedRoutes = countChangedProgressRoutes(localProgress, mergedProgress);

  if (changedRoutes === 0) {
    return 0;
  }

  await saveProgressMap(mergedProgress);
  return changedRoutes;
}

async function importFileHasContent(destination: File): Promise<boolean> {
  if (!destination.exists) {
    return false;
  }

  if (fileLikelyHasContent(destination)) {
    return true;
  }

  return fileHasContent(destination);
}

async function markImportedCollectibles(importedKeys: Set<string>): Promise<number> {
  if (importedKeys.size === 0) {
    return 0;
  }

  const progressMap = await loadProgressMap();
  const updatedRouteIds = new Set<number>();

  for (const key of importedKeys) {
    const [routeIdRaw, kindRaw] = key.split(':');
    const routeId = Number(routeIdRaw);
    const kind = kindRaw as CollectibleKind;
    const progressField = COLLECTIBLE_PROGRESS_FIELD[kind] as RouteProgressField;

    if (!Number.isFinite(routeId) || routeId <= 0 || !isCollectibleKind(kind)) {
      continue;
    }

    const previous = progressMap[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
    if (previous[progressField]) {
      continue;
    }

    progressMap[routeId] = withFieldUpdate(previous, progressField, true);
    updatedRouteIds.add(routeId);
  }

  await saveProgressMap(progressMap);
  return updatedRouteIds.size;
}

async function importCollectiblesFromDirectory(
  extractDir: Directory,
  mode: CollectibleImportMode,
): Promise<CollectibleImportResult> {
  const progressMerged = await mergeImportedProgress(extractDir, mode);
  const manifest = await readManifestFromExtractDir(extractDir);
  let imported = 0;
  let skipped = 0;
  const importedKeys = new Set<string>();

  for (const entry of manifest.collectibles) {
    await yieldToMainThread();

    const sourceFile = getExtractedEntryFile(extractDir, entry.zipPath);
    if (!sourceFile.exists) {
      skipped += 1;
      continue;
    }

    const destination = new File(
      getRouteCollectibleDirectory(entry.routeId, entry.kind),
      entry.filename,
    );

    if (destination.exists) {
      if (mode === 'merge-newer') {
        skipped += 1;
        continue;
      }

      destination.delete();
    }

    try {
      await copySourceUriToFile(sourceFile.uri, destination);
    } catch {
      skipped += 1;
      continue;
    }

    if (!(await importFileHasContent(destination))) {
      if (destination.exists) {
        destination.delete();
      }
      skipped += 1;
      continue;
    }

    imported += 1;
    importedKeys.add(`${entry.routeId}:${entry.kind}`);
  }

  const hasBackupCollectibles = manifest.collectibles.length > 0;
  let hasBackupProgress = false;
  try {
    hasBackupProgress = (await readImportedProgress(extractDir)) !== null;
  } catch {
    throw new Error('collectible-backup-invalid-progress');
  }

  if (imported === 0 && progressMerged === 0) {
    if (!hasBackupCollectibles && !hasBackupProgress) {
      throw new Error('collectible-backup-invalid-manifest');
    }

    if (mode === 'merge-newer') {
      throw new Error('collectible-backup-import-nothing-new');
    }
  }

  const routesUpdated = await markImportedCollectibles(importedKeys);

  return {
    imported,
    skipped,
    routesUpdated,
    progressMerged,
  };
}

function buildManifest(collectibles: ReturnType<typeof listAllCollectibles>): CollectibleBackupManifest {
  return {
    version: COLLECTIBLE_BACKUP_VERSION,
    exportedAt: Date.now(),
    collectibles: collectibles.map((item) => ({
      routeId: item.routeId,
      kind: item.kind,
      filename: item.filename,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
      zipPath: getCollectibleZipPath(item.routeId, item.kind, item.filename),
    })),
  };
}

async function writeZipArchive(
  manifest: CollectibleBackupManifest,
  progressMap: RouteProgressMap,
): Promise<File> {
  const archiveEntries: Record<string, Uint8Array> = {
    [COLLECTIBLE_BACKUP_MANIFEST_NAME]: strToU8(JSON.stringify(manifest, null, 2)),
  };

  if (hasExportableProgress(progressMap)) {
    archiveEntries[COLLECTIBLE_BACKUP_PROGRESS_NAME] = strToU8(
      JSON.stringify(serializeProgressMap(progressMap), null, 2),
    );
  }

  for (const entry of manifest.collectibles) {
    await yieldToMainThread();

    const directory = getRouteCollectibleDirectory(entry.routeId, entry.kind);
    const source = new File(directory, entry.filename);
    if (!source.exists) {
      continue;
    }

    archiveEntries[entry.zipPath] = await readSourceBytes(source.uri);
  }

  await yieldToMainThread();
  const zipped = zipSync(archiveEntries, { level: 6 });
  const exportDir = new Directory(Paths.cache, 'collectible-export');
  if (!exportDir.exists) {
    exportDir.create({ idempotent: true });
  }

  const zipFile = new File(exportDir, `japan-kokudo-stickers-backup-${Date.now()}.zip`);
  if (zipFile.exists) {
    zipFile.delete();
  }

  zipFile.write(zipped);
  if (!(await fileHasContent(zipFile))) {
    throw new Error('collectible-backup-export-failed');
  }

  return zipFile;
}

async function shareZipFile(zipFile: File): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('collectible-backup-share-unavailable');
  }

  await Sharing.shareAsync(zipFile.uri, {
    mimeType: ZIP_MIME_TYPE,
    UTI: 'com.pkzip-archive',
  });
}

async function pickZipArchive(): Promise<string | null> {
  await waitForNativePicker();

  const result = await DocumentPicker.getDocumentAsync({
    type: [...ZIP_PICKER_TYPES],
    copyToCacheDirectory: Platform.OS !== 'android',
    multiple: false,
  });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }

  return result.assets[0]?.uri ?? null;
}

export async function pickCollectibleArchive(): Promise<string | null> {
  return pickZipArchive();
}

export async function processCollectibleImport(
  sourceUri: string,
  mode: CollectibleImportMode = 'merge-newer',
): Promise<CollectibleImportResult> {
  await yieldToMainThread();

  const stagedZip = await stageImportArchive(sourceUri);
  await yieldToMainThread();

  let extractDir: Directory | null = null;
  try {
    extractDir = await extractArchiveOnDevice(stagedZip);
    await yieldToMainThread();
    return await importCollectiblesFromDirectory(extractDir, mode);
  } finally {
    cleanupImportArtifacts(stagedZip, extractDir);
  }
}

export async function exportCollectibleArchive(): Promise<{
  fileCount: number;
  progressRoutes: number;
}> {
  const collectibles = listAllCollectibles();
  const progressMap = await loadProgressMap();
  const hasCollectibles = collectibles.length > 0;
  const hasProgress = hasExportableProgress(progressMap);

  if (!hasCollectibles && !hasProgress) {
    throw new Error('collectible-backup-nothing-to-export');
  }

  const manifest = buildManifest(collectibles);
  const zipFile = await writeZipArchive(manifest, progressMap);
  await shareZipFile(zipFile);

  return {
    fileCount: manifest.collectibles.length,
    progressRoutes: hasProgress ? countProgressRoutes(progressMap) : 0,
  };
}

export async function importCollectibleArchive(): Promise<CollectibleImportResult | null> {
  const sourceUri = await pickZipArchive();
  if (!sourceUri) {
    return null;
  }

  return processCollectibleImport(sourceUri);
}
