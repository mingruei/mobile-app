import AsyncStorage from '@react-native-async-storage/async-storage';

const GOOGLE_PLACES_API_KEY_STORAGE_KEY = 'settings.googlePlacesApiKey';

export async function loadGooglePlacesApiKey(): Promise<string | null> {
  const value = await AsyncStorage.getItem(GOOGLE_PLACES_API_KEY_STORAGE_KEY);
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export async function saveGooglePlacesApiKey(apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await AsyncStorage.removeItem(GOOGLE_PLACES_API_KEY_STORAGE_KEY);
    return;
  }

  await AsyncStorage.setItem(GOOGLE_PLACES_API_KEY_STORAGE_KEY, trimmed);
}

export async function clearGooglePlacesApiKey(): Promise<void> {
  await AsyncStorage.removeItem(GOOGLE_PLACES_API_KEY_STORAGE_KEY);
}
