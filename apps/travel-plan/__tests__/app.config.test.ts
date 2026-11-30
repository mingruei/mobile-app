import config from '../app.config';

describe('app.config', () => {
  it('uses travel-plan identifiers', () => {
    expect(config.name).toBe('旅伴 Triplo');
    expect(config.slug).toBe('travel-plan');
    expect(config.ios?.bundleIdentifier).toBe('com.invisibleworkshop.triplo');
    expect(config.android?.package).toBe('com.invisibleworkshop.triplo');
  });

  it('uses Duo-friendly orientation and contacts plugins', () => {
    expect(config.orientation).toBe('default');
    expect(config.plugins).toEqual(
      expect.arrayContaining([
        'expo-screen-orientation',
        expect.arrayContaining(['expo-contacts']),
      ]),
    );
    expect(config.plugins).not.toEqual(
      expect.arrayContaining(['./plugins/withIosSceneLifecycle.js']),
    );
    expect(config.ios?.infoPlist?.NSContactsUsageDescription).toContain('連絡人');
    expect(config.ios?.supportsTablet).toBe(true);
  });
});
