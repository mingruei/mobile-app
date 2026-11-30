import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  hydrateShareCloudSyncSettings,
  isShareCloudSyncEnabled,
  setShareCloudSyncEnabled,
  SHARE_CLOUD_SYNC_STORAGE_KEY,
} from '../shareCloudSyncSettings';

describe('shareCloudSyncSettings', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await setShareCloudSyncEnabled(false);
  });

  it('defaults to off and persists toggle', async () => {
    await hydrateShareCloudSyncSettings();
    expect(isShareCloudSyncEnabled()).toBe(false);

    await setShareCloudSyncEnabled(true);
    expect(isShareCloudSyncEnabled()).toBe(true);

    const raw = await AsyncStorage.getItem(SHARE_CLOUD_SYNC_STORAGE_KEY);
    expect(raw).toContain('"enabled":true');

    await hydrateShareCloudSyncSettings();
    expect(isShareCloudSyncEnabled()).toBe(true);
  });
});
