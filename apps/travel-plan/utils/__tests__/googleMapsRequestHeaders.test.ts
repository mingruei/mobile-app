import { Platform } from 'react-native';

import { googleMapsRequestHeaders } from '../googleMapsRequestHeaders';

describe('googleMapsRequestHeaders', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => originalOS,
    });
  });

  it('adds X-Ios-Bundle-Identifier on iOS', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'ios',
    });

    const headers = googleMapsRequestHeaders('AIzaTest', {
      'X-Goog-FieldMask': 'id',
    });

    expect(headers['X-Goog-Api-Key']).toBe('AIzaTest');
    expect(headers['X-Ios-Bundle-Identifier']).toBe('com.invisibleworkshop.triplo');
    expect(headers['X-Goog-FieldMask']).toBe('id');
    expect(headers['X-Android-Package']).toBeUndefined();
  });

  it('adds X-Android-Package on Android', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      get: () => 'android',
    });

    const headers = googleMapsRequestHeaders('AIzaTest');
    expect(headers['X-Android-Package']).toBe('com.invisibleworkshop.triplo');
    expect(headers['X-Ios-Bundle-Identifier']).toBeUndefined();
  });
});
