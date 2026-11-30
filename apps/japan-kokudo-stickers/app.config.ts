import type { ExpoConfig } from 'expo/config';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const permissionMessages = require('./plugins/permissionMessages') as {
  location: string;
  photo: string;
  camera: string;
};

const isProductionBuild = process.env.EAS_BUILD_PROFILE === 'production';

const config: ExpoConfig = {
  name: '日本國道貼紙收集帳',
  slug: 'japan-kokudo-stickers',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  scheme: 'japan-kokudo-stickers',
  plugins: [
    ...(isProductionBuild ? [] : (['expo-dev-client'] as const)),
    'expo-screen-orientation',
    [
      'expo-image-picker',
      {
        photosPermission: permissionMessages.photo,
        cameraPermission: permissionMessages.camera,
        microphonePermission: false,
      },
    ],
    [
      'react-native-document-scanner-plugin',
      {
        cameraPermission: permissionMessages.camera,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          compileSdkVersion: 36,
          targetSdkVersion: 36,
        },
        ios: {
          deploymentTarget: '16.4',
          buildReactNativeFromSource: true,
        },
      },
    ],
    './plugins/withFmtXcode26Fix.js',
    './plugins/withIosSceneLifecycle.js',
    './plugins/withIosUsageDescriptions.js',
    './plugins/withHermesDsym.js',
    './plugins/withAndroidReleaseFileName.js',
    './plugins/withAndroidReleaseSigning.js',
    './plugins/withAndroidPlayMediaCompliance.js',
  ],
  extra: {
    eas: {
      projectId: '54be36b6-784c-4d64-b33f-003135b39219',
    },
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.invisibleworkshop.japankokudo',
    buildNumber: '5',
    appleTeamId: 'VHX5NF3JWK',
    infoPlist: {
      CFBundleDisplayName: '日本國道貼紙收集帳',
      NSPhotoLibraryUsageDescription: permissionMessages.photo,
      NSCameraUsageDescription: permissionMessages.camera,
      LSApplicationQueriesSchemes: ['mailto'],
      ITSAppUsesNonExemptEncryption: false,
      // Scene manifest is also applied by ./plugins/withIosSceneLifecycle.js
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: true,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [
            {
              UISceneConfigurationName: 'Default Configuration',
              UISceneDelegateClassName: 'SceneDelegate',
            },
          ],
        },
      },
    },
  },
  android: {
    package: 'com.invisibleworkshop.japankokudo',
    versionCode: 1,
    allowBackup: true,
    edgeToEdgeEnabled: true,
    softwareKeyboardLayoutMode: 'resize',
    permissions: ['CAMERA'],
    blockedPermissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ],
    adaptiveIcon: {
      backgroundColor: '#EDF3F8',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
  },
};

export default config;
