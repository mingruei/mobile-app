const { withAppBuildGradle } = require('@expo/config-plugins');

const R8_MARKER = 'android-r8-optimize-proguard';

/**
 * Play Console: use R8 full optimization profile (proguard-android-optimize.txt)
 * so release DEX reports higher obfuscation / optimization coverage.
 */
function withAndroidR8Optimize(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') {
      return config;
    }

    let contents = config.modResults.contents.replace(
      new RegExp(
        `\\n?\\/\\/ @generated begin ${R8_MARKER}[\\s\\S]*?\\/\\/ @generated end ${R8_MARKER}\\n?`,
        'g',
      ),
      '\n',
    );

    if (!contents.includes('proguard-android-optimize.txt')) {
      contents = contents.replace(
        /getDefaultProguardFile\("proguard-android\.txt"\)/g,
        'getDefaultProguardFile("proguard-android-optimize.txt")',
      );
    }

    config.modResults.contents = contents;
    return config;
  });
}

module.exports = withAndroidR8Optimize;
