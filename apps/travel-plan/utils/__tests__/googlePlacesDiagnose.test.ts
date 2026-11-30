import { formatGooglePlacesDiagnose, type GooglePlacesDiagnoseResult } from '../googlePlacesDiagnose';

describe('formatGooglePlacesDiagnose', () => {
  it('includes attempt status and google message', () => {
    const result: GooglePlacesDiagnoseResult = {
      keyMeta: '目前使用：自備（長度 39，尾碼 …yRbQ）',
      keySource: 'user',
      keyLength: 39,
      keyPrefix: 'AIzaSyAM',
      keySuffix: 'yRbQ',
      bundleId: 'com.invisibleworkshop.triplo',
      platform: 'ios',
      attempts: [
        {
          label: 'header-only',
          httpStatus: 400,
          ok: false,
          googleStatus: 'API_KEY_INVALID',
          googleMessage: 'API key not valid. Please pass a valid API key.',
          reason: 'API_KEY_INVALID',
          suggestionCount: 0,
        },
      ],
    };

    const text = formatGooglePlacesDiagnose(result);
    expect(text).toContain('API_KEY_INVALID');
    expect(text).toContain('API key not valid');
    expect(text).toContain('header-only');
    expect(text).toContain('com.invisibleworkshop.triplo');
  });
});
