import { requireOptionalNativeModule } from 'expo';

type PlaybackSubscription = { remove: () => void };

export type LocalRemoteCommand = 'next' | 'previous';

export type LocalPlaybackStatus = {
  playing: boolean;
  finished: boolean;
  positionMillis: number;
  durationMillis: number;
  filename?: string;
  remoteCommand?: LocalRemoteCommand;
  autoAdvanced?: boolean;
  autoAdvanceFailed?: boolean;
  episodeId?: string;
  showId?: string;
};

type PlaybackNative = {
  playLocal(uri: string, positionMillis: number, title: string, showTitle: string): Promise<unknown>;
  loadLocal(uri: string, positionMillis: number, title: string, showTitle: string): Promise<unknown>;
  pauseLocal(): LocalPlaybackStatus;
  resumeLocal(): LocalPlaybackStatus;
  seekLocal(positionMillis: number): LocalPlaybackStatus;
  stopLocal(): void;
  localStatus(): unknown;
  armNextLocal(options: {
    uri: string;
    positionMillis: number;
    title: string;
    showTitle: string;
    episodeId: string;
    showId: string;
  }): void;
  clearArmedNextLocal(): void;
  scheduleArmedNextLocal(delaySeconds: number): void;
  addListener(eventName: 'playback', listener: (payload: unknown) => void): PlaybackSubscription;
};

const native = requireOptionalNativeModule<PlaybackNative>('WatchTransfer');

export function parseLocalStatus(value: unknown): LocalPlaybackStatus | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const positionMillis = Number(record.positionMillis);
  const durationMillis = Number(record.durationMillis);
  if (!Number.isFinite(positionMillis) || !Number.isFinite(durationMillis)) return null;
  const filename = typeof record.filename === 'string' ? record.filename : undefined;
  const remote =
    record.remoteCommand === 'next' || record.remoteCommand === 'previous'
      ? record.remoteCommand
      : undefined;
  const episodeId = typeof record.episodeId === 'string' ? record.episodeId : undefined;
  const showId = typeof record.showId === 'string' ? record.showId : undefined;
  return {
    playing: record.playing === true,
    finished: record.finished === true,
    positionMillis,
    durationMillis,
    ...(filename ? { filename } : {}),
    ...(remote ? { remoteCommand: remote } : {}),
    ...(record.autoAdvanced === true ? { autoAdvanced: true } : {}),
    ...(record.autoAdvanceFailed === true ? { autoAdvanceFailed: true } : {}),
    ...(episodeId ? { episodeId } : {}),
    ...(showId ? { showId } : {}),
  };
}

function read(value: unknown): LocalPlaybackStatus {
  const status = parseLocalStatus(value);
  if (!status) throw new Error('播放器沒有回報狀態。');
  return status;
}

export async function playLocalFile(
  uri: string,
  positionMillis: number,
  title: string,
  showTitle: string,
): Promise<LocalPlaybackStatus> {
  if (!native) throw new Error('請重新安裝到 iPhone。');
  return read(await native.playLocal(uri, positionMillis, title, showTitle));
}

export async function loadLocalFile(
  uri: string,
  positionMillis: number,
  title: string,
  showTitle: string,
): Promise<LocalPlaybackStatus> {
  if (!native) throw new Error('請重新安裝到 iPhone。');
  return read(await native.loadLocal(uri, positionMillis, title, showTitle));
}

export function pauseLocalFile(): LocalPlaybackStatus {
  if (!native) throw new Error('請重新安裝到 iPhone。');
  return read(native.pauseLocal());
}

export function resumeLocalFile(): LocalPlaybackStatus {
  if (!native) throw new Error('請重新安裝到 iPhone。');
  return read(native.resumeLocal());
}

export function seekLocalFile(positionMillis: number): LocalPlaybackStatus {
  if (!native) throw new Error('請重新安裝到 iPhone。');
  return read(native.seekLocal(positionMillis));
}

export function stopLocalFile(): void {
  native?.stopLocal();
}

export function readLocalStatus(): LocalPlaybackStatus | null {
  if (!native) return null;
  return parseLocalStatus(native.localStatus());
}

export function armNextLocalFile(input: {
  uri: string;
  positionMillis: number;
  title: string;
  showTitle: string;
  episodeId: string;
  showId: string;
}): void {
  native?.armNextLocal(input);
}

export function clearArmedNextLocalFile(): void {
  native?.clearArmedNextLocal();
}

export function scheduleArmedNextLocalFile(delaySeconds: number): void {
  native?.scheduleArmedNextLocal(delaySeconds);
}

export function addLocalPlaybackListener(listener: (payload: unknown) => void): { remove: () => void } {
  if (!native) return { remove: () => undefined };
  const subscription = native.addListener('playback', listener);
  return { remove: () => subscription.remove() };
}
