import { getAppVersionInfo } from '../appVersion';

describe('getAppVersionInfo', () => {
  it('reads version and build from expo config', () => {
    const info = getAppVersionInfo();
    expect(info.version).toBe('1.0.0');
    expect(info.build.length).toBeGreaterThan(0);
  });
});
