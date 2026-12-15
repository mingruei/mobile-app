import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearGooglePlacesApiKey,
  loadGooglePlacesApiKey,
  saveGooglePlacesApiKey,
} from '../googlePlacesApiKeyStorage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const mockedGetItem = AsyncStorage.getItem as jest.MockedFunction<typeof AsyncStorage.getItem>;
const mockedSetItem = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>;
const mockedRemoveItem = AsyncStorage.removeItem as jest.MockedFunction<
  typeof AsyncStorage.removeItem
>;

describe('googlePlacesApiKeyStorage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads a trimmed stored key', async () => {
    mockedGetItem.mockResolvedValue('  test-key  ');
    await expect(loadGooglePlacesApiKey()).resolves.toBe('test-key');
    expect(mockedGetItem).toHaveBeenCalledWith('settings.googlePlacesApiKey');
  });

  it('returns null for missing or blank values', async () => {
    mockedGetItem.mockResolvedValue(null);
    await expect(loadGooglePlacesApiKey()).resolves.toBeNull();

    mockedGetItem.mockResolvedValue('   ');
    await expect(loadGooglePlacesApiKey()).resolves.toBeNull();
  });

  it('saves trimmed keys and clears blank input', async () => {
    await saveGooglePlacesApiKey('  abc  ');
    expect(mockedSetItem).toHaveBeenCalledWith('settings.googlePlacesApiKey', 'abc');

    await saveGooglePlacesApiKey('   ');
    expect(mockedRemoveItem).toHaveBeenCalledWith('settings.googlePlacesApiKey');
  });

  it('clears the stored key', async () => {
    await clearGooglePlacesApiKey();
    expect(mockedRemoveItem).toHaveBeenCalledWith('settings.googlePlacesApiKey');
  });
});
