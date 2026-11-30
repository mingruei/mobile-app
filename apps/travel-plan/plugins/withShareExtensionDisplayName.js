const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DISPLAY_NAME = '旅伴 Triplo';

/**
 * expo-share-intent uses iosShareExtensionName for both the Xcode target and
 * CFBundleDisplayName. Keep the ASCII target (TravelPlanShare) but show the
 * Chinese app name in the system share sheet (screenshots / Photos / Files).
 */
function withShareExtensionDisplayName(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const root = cfg.modRequest.platformProjectRoot;
      const candidates = [
        path.join(root, 'TravelPlanShare', 'ShareExtension-Info.plist'),
        path.join(root, 'ShareExtension', 'ShareExtension-Info.plist'),
      ];
      for (const plistPath of candidates) {
        if (!fs.existsSync(plistPath)) continue;
        let contents = fs.readFileSync(plistPath, 'utf8');
        if (!contents.includes('<key>CFBundleDisplayName</key>')) continue;
        contents = contents.replace(
          /(<key>CFBundleDisplayName<\/key>\s*<string>)([^<]*)(<\/string>)/,
          `$1${DISPLAY_NAME}$3`,
        );
        fs.writeFileSync(plistPath, contents);
      }
      return cfg;
    },
  ]);
}

module.exports = withShareExtensionDisplayName;
