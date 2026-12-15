import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  clearGooglePlacesApiKey as clearStoredGooglePlacesApiKey,
  loadGooglePlacesApiKey,
  saveGooglePlacesApiKey,
} from '../utils/googlePlacesApiKeyStorage';
import { setGooglePlacesApiKeyCache } from '../utils/googlePlacesConfig';

type GooglePlacesApiKeyContextValue = {
  apiKey: string | null;
  isConfigured: boolean;
  isReady: boolean;
  setApiKey: (apiKey: string) => Promise<void>;
  clearApiKey: () => Promise<void>;
};

const GooglePlacesApiKeyContext = createContext<GooglePlacesApiKeyContextValue | null>(null);

export function GooglePlacesApiKeyProvider({ children }: { children: ReactNode }) {
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let active = true;

    void loadGooglePlacesApiKey().then((stored) => {
      if (!active) {
        return;
      }

      setGooglePlacesApiKeyCache(stored);
      setApiKeyState(stored);
      setIsReady(true);
    });

    return () => {
      active = false;
    };
  }, []);

  const setApiKey = useCallback(async (nextKey: string) => {
    const trimmed = nextKey.trim();
    if (!trimmed) {
      await clearStoredGooglePlacesApiKey();
      setGooglePlacesApiKeyCache(null);
      setApiKeyState(null);
      return;
    }

    await saveGooglePlacesApiKey(trimmed);
    setGooglePlacesApiKeyCache(trimmed);
    setApiKeyState(trimmed);
  }, []);

  const clearApiKey = useCallback(async () => {
    await clearStoredGooglePlacesApiKey();
    setGooglePlacesApiKeyCache(null);
    setApiKeyState(null);
  }, []);

  const value = useMemo(
    () => ({
      apiKey,
      isConfigured: apiKey != null,
      isReady,
      setApiKey,
      clearApiKey,
    }),
    [apiKey, clearApiKey, isReady, setApiKey],
  );

  return (
    <GooglePlacesApiKeyContext.Provider value={value}>{children}</GooglePlacesApiKeyContext.Provider>
  );
}

export function useGooglePlacesApiKey(): GooglePlacesApiKeyContextValue {
  const context = useContext(GooglePlacesApiKeyContext);
  if (!context) {
    throw new Error('useGooglePlacesApiKey must be used within GooglePlacesApiKeyProvider');
  }
  return context;
}
