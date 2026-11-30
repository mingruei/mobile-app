export type TransferHistoryKind = 'download' | 'watch-transfer';
export type TransferHistoryStatus = 'running' | 'ok' | 'failed';

export type TransferHistoryEntry = {
  id: string;
  kind: TransferHistoryKind;
  episodeId: string;
  episodeTitle: string;
  showTitle: string;
  startedAt: string;
  endedAt: string | null;
  status: TransferHistoryStatus;
  bytes: number | null;
  note: string | null;
};

export const TRANSFER_HISTORY_KEY = 'my-podcast.transfer-history.v1';
export const MAX_TRANSFER_HISTORY = 80;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asBytes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function parseEntry(value: unknown): TransferHistoryEntry | null {
  const record = asRecord(value);
  const id = asString(record?.id);
  const kind = record?.kind;
  const episodeId = asString(record?.episodeId);
  const startedAt = asString(record?.startedAt);
  if (!record || !id || !episodeId || !startedAt) return null;
  if (kind !== 'download' && kind !== 'watch-transfer') return null;
  const status = record.status;
  if (status !== 'running' && status !== 'ok' && status !== 'failed') return null;
  return {
    id,
    kind,
    episodeId,
    episodeTitle: asString(record.episodeTitle) ?? '未命名單集',
    showTitle: asString(record.showTitle) ?? '',
    startedAt,
    endedAt: asString(record.endedAt),
    status,
    bytes: asBytes(record.bytes),
    note: typeof record.note === 'string' ? record.note : null,
  };
}

export function parseTransferHistory(raw: string | null): TransferHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseEntry).filter((entry): entry is TransferHistoryEntry => entry !== null);
  } catch {
    return [];
  }
}

export function serializeTransferHistory(entries: readonly TransferHistoryEntry[]): string {
  return JSON.stringify(entries.slice(0, MAX_TRANSFER_HISTORY));
}

export function beginTransferHistoryEntry(
  entries: readonly TransferHistoryEntry[],
  input: {
    kind: TransferHistoryKind;
    episodeId: string;
    episodeTitle: string;
    showTitle: string;
    startedAt: string;
    id?: string;
  },
): { entries: TransferHistoryEntry[]; id: string } {
  const id = input.id ?? `${input.kind}:${input.episodeId}:${input.startedAt}`;
  const next: TransferHistoryEntry = {
    id,
    kind: input.kind,
    episodeId: input.episodeId,
    episodeTitle: input.episodeTitle,
    showTitle: input.showTitle,
    startedAt: input.startedAt,
    endedAt: null,
    status: 'running',
    bytes: null,
    note: null,
  };
  const withoutDup = entries.filter((entry) => entry.id !== id);
  return { entries: [next, ...withoutDup].slice(0, MAX_TRANSFER_HISTORY), id };
}

export function finishTransferHistoryEntry(
  entries: readonly TransferHistoryEntry[],
  id: string,
  input: {
    endedAt: string;
    status: Exclude<TransferHistoryStatus, 'running'>;
    bytes?: number | null;
    note?: string | null;
  },
): TransferHistoryEntry[] {
  return entries.map((entry) => {
    if (entry.id !== id) return entry;
    return {
      ...entry,
      endedAt: input.endedAt,
      status: input.status,
      bytes: input.bytes === undefined ? entry.bytes : input.bytes,
      note: input.note === undefined ? entry.note : input.note,
    };
  });
}

export function finishRunningTransferHistory(
  entries: readonly TransferHistoryEntry[],
  input: {
    kind: TransferHistoryKind;
    episodeId: string;
    endedAt: string;
    status: Exclude<TransferHistoryStatus, 'running'>;
    bytes?: number | null;
    note?: string | null;
  },
): TransferHistoryEntry[] {
  const index = entries.findIndex(
    (entry) => entry.kind === input.kind && entry.episodeId === input.episodeId && entry.status === 'running',
  );
  if (index < 0) return [...entries];
  return finishTransferHistoryEntry(entries, entries[index]!.id, input);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatHistoryClock(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatHistoryBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function historyEntrySummary(entry: TransferHistoryEntry): string {
  const kindLabel = entry.kind === 'download' ? '手機下載' : '傳到手表';
  const statusLabel =
    entry.status === 'running' ? '進行中' : entry.status === 'ok' ? '成功' : '失敗';
  const size = formatHistoryBytes(entry.bytes);
  const parts = [
    kindLabel,
    statusLabel,
    `開始 ${formatHistoryClock(entry.startedAt)}`,
    `結束 ${formatHistoryClock(entry.endedAt)}`,
  ];
  if (size) parts.push(size);
  if (entry.note) parts.push(entry.note);
  return parts.join(' · ');
}
