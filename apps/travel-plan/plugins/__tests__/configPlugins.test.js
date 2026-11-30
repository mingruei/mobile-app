jest.mock('@expo/config-plugins', () => ({
  withDangerousMod: jest.fn((config, pair) => {
    const [, mod] = pair;
    return mod(config);
  }),
}));

const fs = require('fs');
const os = require('os');
const path = require('path');

const withFmtXcode26Fix = require('../withFmtXcode26Fix');
const withShareExtensionDisplayName = require('../withShareExtensionDisplayName');

describe('withShareExtensionDisplayName', () => {
  it('renames share extension CFBundleDisplayName to 旅伴 Triplo', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-ext-'));
    const extDir = path.join(tempDir, 'TravelPlanShare');
    fs.mkdirSync(extDir);
    const plistPath = path.join(extDir, 'ShareExtension-Info.plist');
    fs.writeFileSync(
      plistPath,
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<plist version="1.0"><dict>',
        '<key>CFBundleDisplayName</key>',
        '<string>TravelPlanShare</string>',
        '</dict></plist>',
      ].join('\n'),
    );

    await withShareExtensionDisplayName({
      name: 'test',
      slug: 'test',
      modRequest: { platformProjectRoot: tempDir },
    });

    const updated = fs.readFileSync(plistPath, 'utf8');
    expect(updated).toContain('<string>旅伴 Triplo</string>');
    expect(updated).not.toContain('<string>TravelPlanShare</string>');
  });
});

describe('withFmtXcode26Fix', () => {
  it('inserts fmt workaround and deployment target bump into Podfile post_install', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-fix-'));
    const podfilePath = path.join(tempDir, 'Podfile');
    fs.writeFileSync(
      podfilePath,
      [
        'post_install do |installer|',
        '  react_native_post_install(installer)',
        'end',
      ].join('\n'),
    );

    await withFmtXcode26Fix({
      name: 'test',
      slug: 'test',
      modRequest: { platformProjectRoot: tempDir },
    });

    const updated = fs.readFileSync(podfilePath, 'utf8');
    expect(updated).toContain('Xcode 26 workaround');
    expect(updated).toContain('FMT_USE_CONSTEVAL 0');
    expect(updated).toContain('IPHONEOS_DEPLOYMENT_TARGET');
    expect(updated).toContain('current.to_f < 15.0');
  });
});
