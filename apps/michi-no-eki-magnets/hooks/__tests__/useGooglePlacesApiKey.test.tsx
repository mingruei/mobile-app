import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { GooglePlacesApiKeyProvider, useGooglePlacesApiKey } from '../useGooglePlacesApiKey';
import {
  clearGooglePlacesApiKey,
  loadGooglePlacesApiKey,
  saveGooglePlacesApiKey,
} from '../../utils/googlePlacesApiKeyStorage';
import { getGooglePlacesApiKey, setGooglePlacesApiKeyCache } from '../../utils/googlePlacesConfig';

jest.mock('../../utils/googlePlacesApiKeyStorage', () => ({
  loadGooglePlacesApiKey: jest.fn(async () => null),
  saveGooglePlacesApiKey: jest.fn(async () => undefined),
  clearGooglePlacesApiKey: jest.fn(async () => undefined),
}));

const mockedLoad = loadGooglePlacesApiKey as jest.MockedFunction<typeof loadGooglePlacesApiKey>;
const mockedSave = saveGooglePlacesApiKey as jest.MockedFunction<typeof saveGooglePlacesApiKey>;
const mockedClear = clearGooglePlacesApiKey as jest.MockedFunction<typeof clearGooglePlacesApiKey>;

function wrapper({ children }: { children: ReactNode }) {
  return <GooglePlacesApiKeyProvider>{children}</GooglePlacesApiKeyProvider>;
}

describe('useGooglePlacesApiKey', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setGooglePlacesApiKeyCache(null);
    mockedLoad.mockResolvedValue(null);
  });

  it('hydrates the cached key from storage', async () => {
    mockedLoad.mockResolvedValue('stored-key');

    const { result } = renderHook(() => useGooglePlacesApiKey(), { wrapper });

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    expect(result.current.apiKey).toBe('stored-key');
    expect(result.current.isConfigured).toBe(true);
    expect(getGooglePlacesApiKey()).toBe('stored-key');
  });

  it('persists and clears keys through the provider', async () => {
    const { result } = renderHook(() => useGooglePlacesApiKey(), { wrapper });

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    await act(async () => {
      await result.current.setApiKey('  new-key  ');
    });

    expect(mockedSave).toHaveBeenCalledWith('new-key');
    expect(result.current.apiKey).toBe('new-key');
    expect(getGooglePlacesApiKey()).toBe('new-key');

    await act(async () => {
      await result.current.clearApiKey();
    });

    expect(mockedClear).toHaveBeenCalled();
    expect(result.current.apiKey).toBeNull();
    expect(getGooglePlacesApiKey()).toBeNull();
  });
});
