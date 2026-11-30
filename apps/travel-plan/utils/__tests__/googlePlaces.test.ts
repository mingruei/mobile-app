import {
  describeGoogleMapsApiKeyProblem,
  looksLikeGoogleMapsApiKey,
  normalizeUserApiKeys,
} from '../userApiKeysStorage';

describe('google places key paste hygiene', () => {
  it('strips quotes and whitespace from pasted Google API keys', () => {
    expect(
      normalizeUserApiKeys({
        googleMaps: '  "AIzaSyExampleKeyWithEnoughChars01"  ',
        aeroDataBox: '',
        openAi: '',
        supabaseUrl: '',
        supabaseAnonKey: '',
      }).googleMaps,
    ).toBe('AIzaSyExampleKeyWithEnoughChars01');
  });

  it('strips newlines and zero-width characters from pasted keys', () => {
    expect(
      normalizeUserApiKeys({
        googleMaps: 'AIza\u200BSyExampleKeyWithEnoughChars01',
        aeroDataBox: '',
        openAi: '',
        supabaseUrl: '',
        supabaseAnonKey: '',
      }).googleMaps,
    ).toBe('AIzaSyExampleKeyWithEnoughChars01');
  });

  it('rejects OpenAI keys pasted into the Google field', () => {
    expect(looksLikeGoogleMapsApiKey('sk-proj-abc123Oj0A')).toBe(false);
    expect(describeGoogleMapsApiKeyProblem('sk-proj-abc123Oj0A')).toMatch(/OpenAI/);
    expect(looksLikeGoogleMapsApiKey('AIzaSyAMPf6WNkcTYOSvzT_RgS3pJ7EQQl_yRbQ')).toBe(true);
  });
});

