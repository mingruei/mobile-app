jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_algo: string, value: string) => {
    // Deterministic fake digest for unit tests (64 hex chars).
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
    }
    return hash.toString(16).padStart(8, '0').repeat(8);
  }),
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => 'mock-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: {
    DATE: 'date',
    CALENDAR: 'calendar',
  },
}));

jest.mock('expo-screen-orientation', () => ({
  unlockAsync: jest.fn(async () => undefined),
  lockAsync: jest.fn(async () => undefined),
  OrientationLock: { PORTRAIT_UP: 1 },
}));

const mockExpoContactsLegacy = {
  presentContactPickerAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getContactsAsync: jest.fn(async () => ({ data: [] })),
  Fields: { PhoneNumbers: 'phoneNumbers', Name: 'name' },
  SortTypes: { FirstName: 'firstName' },
};
jest.mock('expo-contacts', () => mockExpoContactsLegacy);
jest.mock('expo-contacts/legacy', () => mockExpoContactsLegacy);

jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef(() => null),
  };
});

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { version: '1.0.0', ios: { buildNumber: '1' } },
    nativeAppVersion: '1.0.0',
    nativeBuildVersion: '1',
  },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock('react-native/Libraries/Share/Share', () => ({
  share: jest.fn(async () => ({ action: 'sharedAction' })),
  sharedAction: 'sharedAction',
  dismissedAction: 'dismissedAction',
}), { virtual: true });

jest.mock('expo-image-picker', () => ({
  getMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock('expo-share-intent', () => ({
  ShareIntentProvider: ({ children }: { children: unknown }) => children,
  useShareIntent: () => ({
    hasShareIntent: false,
    shareIntent: null,
    resetShareIntent: jest.fn(),
    error: null,
  }),
  useShareIntentContext: () => ({
    hasShareIntent: false,
    shareIntent: null,
    resetShareIntent: jest.fn(),
    error: null,
  }),
}));

jest.mock('expo-file-system', () => {
  class FakeFile {
    uri: string;
    exists = false;
    constructor(...parts: unknown[]) {
      this.uri = String(parts[parts.length - 1] ?? '');
    }
    delete() {}
    create() {
      this.exists = true;
    }
    async write() {
      this.exists = true;
    }
    copy(dest: { exists: boolean; uri: string }) {
      dest.exists = true;
    }
    async text() {
      return '';
    }
  }
  class FakeDirectory {
    uri: string;
    exists = false;
    constructor(...parts: unknown[]) {
      this.uri = String(parts.join('/'));
    }
    create() {
      this.exists = true;
    }
  }
  return {
    File: FakeFile,
    Directory: FakeDirectory,
    Paths: { cache: 'file:///cache', document: 'file:///document' },
  };
});
