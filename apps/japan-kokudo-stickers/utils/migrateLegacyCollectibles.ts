import { Directory, File } from 'expo-file-system';

import {
  CANONICAL_COLLECTIBLE_KIND,
  LEGACY_COLLECTIBLE_KINDS,
} from '../types/routeCollectible';
import { isDirectoryEntry, isFileEntry } from './collectibleFileIO';
import {
  getCollectibleRootDirectory,
  getRouteCollectibleDirectory,
} from './routeCollectibleStorage';
import { loadProgressMap, saveProgressMap } from './routeProgressStorage';

function uniqueDestinationName(directory: Directory, filename: string): string {
  const existing = new File(directory, filename);
  if (!existing.exists) {
    return filename;
  }

  const dot = filename.lastIndexOf('.');
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : '';
  let index = 1;
  while (true) {
    const candidate = `${stem}-merged-${index}${ext}`;
    if (!new File(directory, candidate).exists) {
      return candidate;
    }
    index += 1;
  }
}

/**
 * Moves pre-merge sticker folders into the single `kokudo-sticker` bucket and
 * rewrites progress so any legacy collected flag counts as collected.
 */
export async function migrateLegacyCollectiblesAndProgress(): Promise<void> {
  const root = getCollectibleRootDirectory();
  if (root.exists) {
    for (const routeEntry of root.list()) {
      if (!isDirectoryEntry(routeEntry)) {
        continue;
      }

      const routeId = Number(routeEntry.name);
      if (!Number.isFinite(routeId) || routeId <= 0) {
        continue;
      }

      const destination = getRouteCollectibleDirectory(routeId, CANONICAL_COLLECTIBLE_KIND);

      for (const legacyKind of LEGACY_COLLECTIBLE_KINDS) {
        const legacyDir = new Directory(routeEntry, legacyKind);
        if (!legacyDir.exists) {
          continue;
        }

        for (const entry of legacyDir.list()) {
          if (!isFileEntry(entry)) {
            continue;
          }

          const targetName = uniqueDestinationName(destination, entry.name);
          const target = new File(destination, targetName);
          try {
            entry.move(target);
          } catch {
            try {
              entry.copy(target);
              entry.delete();
            } catch {
              // Best-effort; listing still normalizes legacy paths until next launch.
            }
          }
        }

        try {
          if (legacyDir.exists && legacyDir.list().length === 0) {
            legacyDir.delete();
          }
        } catch {
          // Ignore cleanup failures.
        }
      }
    }
  }

  // Persist collapsed progress shape so later saves don't reintroduce legacy fields.
  const progressMap = await loadProgressMap();
  await saveProgressMap(progressMap);
}
