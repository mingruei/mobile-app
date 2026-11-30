import * as Contacts from 'expo-contacts/legacy';
import { Linking, Platform } from 'react-native';

import {
  ensureContactsPermission,
  isIosAppOnMac,
  loadContactOptions,
  openAppSettingsDeferred,
} from '../pickContact';

describe('pickContact', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ensureContactsPermission returns false when permanently denied without Alert', async () => {
    jest.mocked(Contacts.getPermissionsAsync).mockResolvedValue({
      status: 'denied',
      granted: false,
      canAskAgain: false,
      expires: 'never',
    } as Awaited<ReturnType<typeof Contacts.getPermissionsAsync>>);

    await expect(ensureContactsPermission()).resolves.toBe(false);
    expect(Contacts.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('loadContactOptions reports permission denial without throwing', async () => {
    jest.mocked(Contacts.getPermissionsAsync).mockResolvedValue({
      status: 'denied',
      granted: false,
      canAskAgain: false,
      expires: 'never',
    } as Awaited<ReturnType<typeof Contacts.getPermissionsAsync>>);

    await expect(loadContactOptions()).resolves.toEqual({
      contacts: [],
      permissionGranted: false,
    });
  });

  it('loadContactOptions maps contacts with phone numbers', async () => {
    jest.mocked(Contacts.getPermissionsAsync).mockResolvedValue({
      status: 'granted',
      granted: true,
      canAskAgain: true,
      expires: 'never',
    } as Awaited<ReturnType<typeof Contacts.getPermissionsAsync>>);
    jest.mocked(Contacts.getContactsAsync).mockResolvedValue({
      data: [
        {
          id: '1',
          name: '阿明',
          phoneNumbers: [{ number: '0912345678', isPrimary: true }],
        },
        { id: '2', name: '沒電話', phoneNumbers: [] },
      ],
    } as Awaited<ReturnType<typeof Contacts.getContactsAsync>>);

    await expect(loadContactOptions()).resolves.toEqual({
      permissionGranted: true,
      contacts: [{ id: '1', name: '阿明', phone: '0912345678' }],
    });
  });

  it('openAppSettingsDeferred opens settings after a short delay', () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined as never);

    openAppSettingsDeferred();
    expect(openSettings).not.toHaveBeenCalled();
    jest.advanceTimersByTime(400);
    expect(openSettings).toHaveBeenCalled();
  });

  it('isIosAppOnMac detects macOS systemName on ios platform', () => {
    const original = Platform.OS;
    const originalConstants = Platform.constants;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    Object.defineProperty(Platform, 'constants', {
      configurable: true,
      get: () => ({ ...originalConstants, systemName: 'macOS' }),
    });
    expect(isIosAppOnMac()).toBe(true);
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => original });
    Object.defineProperty(Platform, 'constants', {
      configurable: true,
      get: () => originalConstants,
    });
  });
});