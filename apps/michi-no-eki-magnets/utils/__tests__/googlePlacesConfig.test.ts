import {
  getGooglePlacesApiKey,
  isGooglePlacesConfigured,
  setGooglePlacesApiKeyCache,
} from '../googlePlacesConfig';

describe('googlePlacesConfig', () => {
  afterEach(() => {
    setGooglePlacesApiKeyCache(null);
  });

  it('starts unconfigured without a cached key', () => {
    setGooglePlacesApiKeyCache(null);
    expect(getGooglePlacesApiKey()).toBeNull();
    expect(isGooglePlacesConfigured()).toBe(false);
  });

  it('exposes a trimmed cached key', () => {
    setGooglePlacesApiKeyCache('  test-key  ');
    expect(getGooglePlacesApiKey()).toBe('test-key');
    expect(isGooglePlacesConfigured()).toBe(true);
  });

  it('treats blank cache values as unconfigured', () => {
    setGooglePlacesApiKeyCache('   ');
    expect(getGooglePlacesApiKey()).toBeNull();
    expect(isGooglePlacesConfigured()).toBe(false);
  });

  it('does not read EXPO_PUBLIC_GOOGLE_PLACES_API_KEY from env', () => {
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = 'env-key';
    setGooglePlacesApiKeyCache(null);
    expect(getGooglePlacesApiKey()).toBeNull();
    expect(isGooglePlacesConfigured()).toBe(false);
    delete process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
  });
});
