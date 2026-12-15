import type {
  Episode,
  EpisodeOrder,
  EpisodeProgress,
  LibraryData,
  Show,
  StoredEpisodeFile,
} from '../types/podcast';

export const DEFAULT_AUTO_DOWNLOAD_COUNT = 3;
export const MAX_AUTO_DOWNLOAD_COUNT = 20;

export function clampAutoDownloadCount(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_AUTO_DOWNLOAD_COUNT;
  return Math.max(0, Math.min(MAX_AUTO_DOWNLOAD_COUNT, Math.floor(value)));
}

function publishedTime(episode: Episode): number | null {
  if (!episode.publishedAt) return null;
  const time = Date.parse(episode.publishedAt);
  return Number.isNaN(time) ? null : time;
}

export function sortedEpisodes(episodes: readonly Episode[], order: EpisodeOrder): Episode[] {
  const dated = episodes.some((episode) => publishedTime(episode) != null);
  if (!dated) return order === 'oldest' ? [...episodes].reverse() : [...episodes];

  return episodes
    .map((episode, index) => ({ episode, index, time: publishedTime(episode) }))
    .sort((left, right) => {
      if (left.time == null && right.time == null) return left.index - right.index;
      if (left.time == null) return 1;
      if (right.time == null) return -1;
      if (left.time === right.time) return left.index - right.index;
      return order === 'oldest' ? left.time - right.time : right.time - left.time;
    })
    .map((item) => item.episode);
}

export function isHeard(progress: EpisodeProgress | undefined): boolean {
  return progress?.completed === true;
}

/** First unheard episode in the show's listen order, or null if none remain. */
export function nextUnheardEpisode(
  show: Show,
  progressByEpisode: Record<string, EpisodeProgress>,
): Episode | null {
  return (
    sortedEpisodes(show.episodes, show.episodeOrder).find(
      (episode) => !isHeard(progressByEpisode[episode.id]),
    ) ?? null
  );
}

/** Next unheard episode after `episodeId` in listen order (may not be downloaded yet). */
export function nextUnheardAfterEpisode(
  show: Show,
  episodeId: string,
  progressByEpisode: Record<string, EpisodeProgress>,
): Episode | null {
  const ordered = sortedEpisodes(show.episodes, show.episodeOrder);
  const index = ordered.findIndex((episode) => episode.id === episodeId);
  const start = index < 0 ? 0 : index + 1;
  for (let i = start; i < ordered.length; i += 1) {
    if (!isHeard(progressByEpisode[ordered[i].id])) return ordered[i];
  }
  return null;
}

/**
 * Next or previous unheard episode that already has a file on the phone,
 * relative to `episodeId` in the show's listen order. Used by CarPlay / lock-screen
 * track buttons (offline-safe).
 */
export function adjacentDownloadedEpisode(
  show: Show,
  episodeId: string,
  progressByEpisode: Record<string, EpisodeProgress>,
  filesByEpisode: Record<string, StoredEpisodeFile>,
  direction: 'next' | 'previous',
): Episode | null {
  const playable = sortedEpisodes(show.episodes, show.episodeOrder).filter(
    (episode) => Boolean(filesByEpisode[episode.id]) && !isHeard(progressByEpisode[episode.id]),
  );
  const index = playable.findIndex((episode) => episode.id === episodeId);
  if (index < 0) {
    return direction === 'next' ? (playable[0] ?? null) : null;
  }
  return playable[direction === 'next' ? index + 1 : index - 1] ?? null;
}

export function wantedEpisodeIds(
  episodes: readonly Episode[],
  order: EpisodeOrder,
  count: number,
  progressByEpisode: Record<string, EpisodeProgress>,
): string[] {
  const limit = clampAutoDownloadCount(count);
  if (limit === 0) return [];
  return sortedEpisodes(episodes, order)
    .filter((episode) => !isHeard(progressByEpisode[episode.id]))
    .slice(0, limit)
    .map((episode) => episode.id);
}

export function missingDownloadIds(
  show: Show,
  progressByEpisode: Record<string, EpisodeProgress>,
  filesByEpisode: Record<string, StoredEpisodeFile>,
): string[] {
  return wantedEpisodeIds(show.episodes, show.episodeOrder, show.autoDownloadCount, progressByEpisode).filter(
    (episodeId) => !filesByEpisode[episodeId],
  );
}

export function libraryAfterHeard(
  library: LibraryData,
  episodeId: string,
  nowIso: string,
): { library: LibraryData; filename: string | null } {
  const show = library.shows.find((item) => item.episodes.some((episode) => episode.id === episodeId));
  const episode = show?.episodes.find((item) => item.id === episodeId);
  if (!episode) return { library, filename: null };

  const previous = library.progressByEpisode[episodeId];
  const filename = library.filesByEpisode[episodeId]?.filename ?? null;
  const filesByEpisode = { ...library.filesByEpisode };
  delete filesByEpisode[episodeId];
  return {
    filename,
    library: {
      ...library,
      filesByEpisode,
      progressByEpisode: {
        ...library.progressByEpisode,
        [episodeId]: {
          positionMillis: previous?.positionMillis ?? episode.durationMillis ?? 0,
          durationMillis: previous?.durationMillis ?? episode.durationMillis,
          updatedAt: nowIso,
          completed: true,
        },
      },
    },
  };
}

export function libraryAfterUnheard(library: LibraryData, episodeId: string, nowIso: string): LibraryData {
  const previous = library.progressByEpisode[episodeId];
  const known = library.shows.some((show) => show.episodes.some((episode) => episode.id === episodeId));
  if (!known || !previous?.completed) return library;
  return {
    ...library,
    progressByEpisode: {
      ...library.progressByEpisode,
      [episodeId]: { ...previous, completed: false, updatedAt: nowIso },
    },
  };
}

export function heardDownloadedFilenames(library: LibraryData): string[] {
  return Object.entries(library.filesByEpisode).flatMap(([episodeId, file]) =>
    library.progressByEpisode[episodeId]?.completed === true ? [file.filename] : [],
  );
}

export function libraryWithoutHeardDownloads(library: LibraryData): LibraryData {
  const heard = new Set(
    Object.keys(library.filesByEpisode).filter((episodeId) => library.progressByEpisode[episodeId]?.completed === true),
  );
  if (heard.size === 0) return library;
  const filesByEpisode = { ...library.filesByEpisode };
  for (const episodeId of heard) delete filesByEpisode[episodeId];
  return { ...library, filesByEpisode };
}

/** Drop on-disk slots for a show that fall outside the current auto-download window. Never removes shows. */
export function pruneShowDownloads(
  library: LibraryData,
  showId: string,
): { library: LibraryData; episodeIds: string[]; filenames: string[] } {
  const show = library.shows.find((item) => item.id === showId);
  if (!show) return { library, episodeIds: [], filenames: [] };

  const wanted = new Set(
    wantedEpisodeIds(show.episodes, show.episodeOrder, show.autoDownloadCount, library.progressByEpisode),
  );
  const showEpisodeIds = new Set(show.episodes.map((episode) => episode.id));
  const filesByEpisode = { ...library.filesByEpisode };
  const episodeIds: string[] = [];
  const filenames: string[] = [];

  for (const [episodeId, file] of Object.entries(filesByEpisode)) {
    if (!showEpisodeIds.has(episodeId) || wanted.has(episodeId)) continue;
    episodeIds.push(episodeId);
    filenames.push(file.filename);
    delete filesByEpisode[episodeId];
  }

  if (episodeIds.length === 0) return { library, episodeIds: [], filenames: [] };
  return {
    library: { ...library, filesByEpisode },
    episodeIds,
    filenames,
  };
}
