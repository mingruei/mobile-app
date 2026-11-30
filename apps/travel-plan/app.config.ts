import type { ExpoConfig } from 'expo/config';

const isProductionBuild = process.env.EAS_BUILD_PROFILE === 'production';

const config: ExpoConfig = {
  /** App Store / home-screen display name. */
  name: '旅伴 Triplo',
  slug: 'travel-plan',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  scheme: 'triplo',
  owner: 'mingrua',
  extra: {
    eas: {
      projectId: '4a873be6-e0a9-4276-8e8a-04c2b6d2c6f6',
    },
    // Baked at prebuild/bundle time so release builds can use built-in cloud
    // even when process.env is empty at runtime.
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? null,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? null,
    googlePlacesApiKey: process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ?? null,
    aeroDataBoxRapidApiKey:
      process.env.EXPO_PUBLIC_AERODATABOX_RAPIDAPI_KEY ??
      process.env.EXPO_PUBLIC_RAPIDAPI_KEY ??
      null,
  },
  plugins: [
    ...(isProductionBuild ? [] : (['expo-dev-client'] as const)),
    [
      'expo-splash-screen',
      {
        image: './assets/icon.png',
        backgroundColor: '#E2F4FE',
      },
    ],
    [
      'expo-share-intent',
      {
        iosActivationRules: {
          NSExtensionActivationSupportsText: true,
          NSExtensionActivationSupportsWebURLWithMaxCount: 1,
          NSExtensionActivationSupportsWebPageWithMaxCount: 1,
          NSExtensionActivationSupportsImageWithMaxCount: 5,
          NSExtensionActivationSupportsFileWithMaxCount: 5,
        },
        iosAppGroupIdentifier: 'group.com.invisibleworkshop.triplo',
        iosShareExtensionName: 'TravelPlanShare',
        androidIntentFilters: ['text/*', 'image/*', 'application/pdf', '*/*'],
        androidMultiIntentFilters: ['image/*', 'application/pdf', '*/*'],
      },
    ],
    'expo-screen-orientation',
    [
      'expo-contacts',
      {
        contactsPermission: '用於選擇親朋接送的連絡人姓名與電話。',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: '用於從照片圖庫匯入護照、簽證等證件影像。',
        cameraPermission: '用於掃描護照、簽證或 Visit Japan Web QR Code。',
      },
    ],
    [
      'expo-notifications',
      {
        sounds: ['./assets/alarm.wav'],
        mode: isProductionBuild ? 'production' : 'development',
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          '用於「開始行程」時依目前位置對應行程中的景點。',
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          // Expo SDK 58 modules require compileSdk 37+.
          compileSdkVersion: 37,
          targetSdkVersion: 36,
        },
        ios: {
          // SDK 58 ships UIKit scene lifecycle for iOS 27; no enableSceneSupport needed.
          deploymentTarget: '16.4',
          // Prebuilt React.framework has no App Store dSYMs; SYMBOLICATE embeds
          // dSYMs inside the .app (ITMS reject). Build from source instead.
          buildReactNativeFromSource: true,
        },
      },
    ],
    './plugins/withFmtXcode26Fix.js',
    './plugins/withShareExtensionDisplayName.js',
    './plugins/withHermesDsym.js',
    './plugins/withAndroidReleaseFileName.js',
    './plugins/withAndroidReleaseSigning.js',
  ],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.invisibleworkshop.triplo',
    buildNumber: '6',
    appleTeamId: 'VHX5NF3JWK',
    infoPlist: {
      CFBundleDisplayName: '旅伴 Triplo',
      NSContactsUsageDescription: '用於選擇親朋接送的連絡人姓名與電話。',
      NSPhotoLibraryUsageDescription: '用於從照片圖庫匯入護照、簽證等證件影像。',
      NSPhotoLibraryAddUsageDescription: '用於將掃描的證件影像儲存到照片圖庫（如需要）。',
      NSCameraUsageDescription: '用於掃描護照、簽證或 Visit Japan Web QR Code。',
      NSLocationWhenInUseUsageDescription:
        '用於「開始行程」時依目前位置對應行程中的景點。',
      ITSAppUsesNonExemptEncryption: false,
      LSApplicationQueriesSchemes: ['comgooglemaps', 'comgooglemapsurl'],
    },
  },
  android: {
    package: 'com.invisibleworkshop.triplo',
    versionCode: 1,
    softwareKeyboardLayoutMode: 'resize',
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    adaptiveIcon: {
      foregroundImage: './assets/icon.png',
      backgroundColor: '#E2F4FE',
    },
  },
};

export default config;
