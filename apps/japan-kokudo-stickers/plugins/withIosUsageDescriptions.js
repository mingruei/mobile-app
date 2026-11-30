const { withInfoPlist } = require('@expo/config-plugins');
const messages = require('./permissionMessages');

function withIosUsageDescriptions(config) {
  return withInfoPlist(config, (config) => {
    config.modResults.NSLocationWhenInUseUsageDescription = messages.location;
    config.modResults.NSLocationAlwaysUsageDescription = messages.location;
    config.modResults.NSLocationAlwaysAndWhenInUseUsageDescription = messages.location;
    config.modResults.NSPhotoLibraryUsageDescription = messages.photo;
    config.modResults.NSCameraUsageDescription = messages.camera;
    // App does not use the microphone; remove any placeholder string that
    // dependencies (e.g. expo-image-picker defaults) may have injected.
    delete config.modResults.NSMicrophoneUsageDescription;
    // LSMinimumSystemVersion is a macOS-only key. Expo/Xcode may copy the iOS
    // deployment target (e.g. 16.4) into it; App Store Connect rejects that gap
    // (must be <16.0 or >=26.0 under the post-Tahoe versioning). iOS minimum OS
    // comes from IPHONEOS_DEPLOYMENT_TARGET → MinimumOSVersion instead.
    delete config.modResults.LSMinimumSystemVersion;
    return config;
  });
}

module.exports = withIosUsageDescriptions;
