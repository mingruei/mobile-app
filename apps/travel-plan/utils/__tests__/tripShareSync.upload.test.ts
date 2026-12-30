import { createTrip } from '../tripFactory';
import { buildTripSharePayload } from '../tripShareChecksum';
import {
  isMissingTripShareError,
  mergeAndPushSharedTrip,
  uploadTripShare,
  withShareRemoteId,
} from '../tripShareSync';

const STABLE = 'ab'.repeat(32);

const mockRpc = jest.fn();

jest.mock('../apiAccess', () => ({
  describeSupabaseAccessError: () => '尚未設定 Supabase',
  hydrateApiAccess: jest.fn(async () => undefined),
  resolveSupabaseConfig: () => ({
    source: 'builtin',
    configured: true,
    url: 'https://example.supabase.co',
    anonKey: 'anon-key',
  }),
}));

jest.mock('../supabaseClient', () => ({
  getSupabaseClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
  ensureSupabaseSession: jest.fn(async () => ({ userId: 'user-local' })),
}));

jest.mock('../shareCloudSyncSettings', () => ({
  isShareCloudSyncEnabled: () => true,
}));

function cloudRow(payload: unknown, uploaderId = 'user-remote') {
  return {
    checksum: STABLE,
    uploader_id: uploaderId,
    trip_id: (payload as { id: string }).id,
    payload,
    created_at: '2026-12-01T00:00:00.000Z',
    expired_dt: '2026-12-31T00:00:00.000Z',
  };
}

describe('trip share re-upload does not clobber cloud', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('detects a missing share error', () => {
    expect(isMissingTripShareError(new Error('找不到此分享碼（可能已過期或不存在）'))).toBe(
      true,
    );
    expect(isMissingTripShareError(new Error('下載失敗：timeout'))).toBe(false);
  });

  it('re-sharing an existing checksum republishes the cloud payload', async () => {
    const local = withShareRemoteId(createTrip('本機舊標題'), STABLE);
    const remote = createTrip('雲端新標題');
    remote.id = local.id;
    const remotePayload = buildTripSharePayload(remote);

    mockRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'fetch_trip_share') {
        return { data: cloudRow(remotePayload), error: null };
      }
      if (fn === 'publish_trip_share') {
        return {
          data: {
            checksum: args.p_checksum,
            trip_id: args.p_trip_id,
            uploader_id: 'user-local',
            expired_dt: '2026-12-31T15:59:59.000Z',
          },
          error: null,
        };
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    await uploadTripShare(local, { stableChecksum: STABLE, cloudSync: true });

    const publish = mockRpc.mock.calls.find((call) => call[0] === 'publish_trip_share');
    expect(publish).toBeTruthy();
    expect(publish?.[1].p_payload).toEqual(remotePayload);
    expect((publish?.[1].p_payload as { title: string }).title).toBe('雲端新標題');
  });

  it('explicit sync still publishes the local payload', async () => {
    const local = withShareRemoteId(createTrip('本機要同步'), STABLE);
    const localPayload = buildTripSharePayload(local);

    mockRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'publish_trip_share') {
        return {
          data: {
            checksum: args.p_checksum,
            trip_id: args.p_trip_id,
            uploader_id: 'user-local',
            expired_dt: '2026-12-31T15:59:59.000Z',
          },
          error: null,
        };
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    await uploadTripShare(local, {
      stableChecksum: STABLE,
      cloudSync: true,
      publishLocalPayload: true,
    });

    const publish = mockRpc.mock.calls.find((call) => call[0] === 'publish_trip_share');
    expect(publish?.[1].p_payload).toEqual(localPayload);
  });

  it('manual sync does not upload local when cloud download fails', async () => {
    const local = withShareRemoteId(createTrip('過期本機'), STABLE);

    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === 'fetch_trip_share') {
        return { data: null, error: { message: 'network timeout' } };
      }
      if (fn === 'publish_trip_share') {
        throw new Error('publish should not run after a failed download');
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    await expect(mergeAndPushSharedTrip(local)).rejects.toThrow(/下載失敗/);
    expect(mockRpc.mock.calls.some((call) => call[0] === 'publish_trip_share')).toBe(false);
  });
});
