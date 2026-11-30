import {
  beginTransferHistoryEntry,
  finishRunningTransferHistory,
  finishTransferHistoryEntry,
  historyEntrySummary,
  parseTransferHistory,
  serializeTransferHistory,
} from '../transferHistory';

describe('transfer history', () => {
  it('starts and finishes a download entry', () => {
    const started = beginTransferHistoryEntry([], {
      kind: 'download',
      episodeId: 'ep_1',
      episodeTitle: '第一集',
      showTitle: '節目',
      startedAt: '2026-10-25T01:00:00.000Z',
      id: 'dl-1',
    });
    expect(started.entries[0]?.status).toBe('running');
    const finished = finishTransferHistoryEntry(started.entries, 'dl-1', {
      endedAt: '2026-10-25T01:01:00.000Z',
      status: 'ok',
      bytes: 1_048_576,
    });
    expect(finished[0]).toMatchObject({
      status: 'ok',
      bytes: 1_048_576,
      endedAt: '2026-10-25T01:01:00.000Z',
    });
    expect(historyEntrySummary(finished[0]!)).toContain('手機下載');
    expect(historyEntrySummary(finished[0]!)).toContain('成功');
  });

  it('finishes the running watch transfer for an episode', () => {
    const started = beginTransferHistoryEntry([], {
      kind: 'watch-transfer',
      episodeId: 'ep_2',
      episodeTitle: '第二集',
      showTitle: '節目',
      startedAt: '2026-10-25T02:00:00.000Z',
    });
    const finished = finishRunningTransferHistory(started.entries, {
      kind: 'watch-transfer',
      episodeId: 'ep_2',
      endedAt: '2026-10-25T02:05:00.000Z',
      status: 'failed',
      bytes: 0,
      note: '手表收到的音檔大小不對',
    });
    expect(finished[0]?.status).toBe('failed');
    expect(finished[0]?.bytes).toBe(0);
  });

  it('round-trips through JSON and drops corrupt rows', () => {
    const started = beginTransferHistoryEntry([], {
      kind: 'download',
      episodeId: 'ep_3',
      episodeTitle: '第三集',
      showTitle: '節目',
      startedAt: '2026-10-25T03:00:00.000Z',
      id: 'dl-3',
    });
    const raw = serializeTransferHistory(started.entries);
    expect(parseTransferHistory(raw)).toHaveLength(1);
    expect(parseTransferHistory('[{"id":1}]')).toEqual([]);
    expect(parseTransferHistory(null)).toEqual([]);
  });
});
