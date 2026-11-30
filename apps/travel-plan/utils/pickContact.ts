import * as Contacts from 'expo-contacts/legacy';
import { Linking, Platform } from 'react-native';

import { waitForNativePicker, withTimeout } from './waitForNativePicker';

export type PickedContact = {
  name: string;
  phone: string;
};

export type DeviceContactOption = {
  id: string;
  name: string;
  phone: string;
};

export type ContactLoadResult = {
  contacts: DeviceContactOption[];
  permissionGranted: boolean;
};

function firstPhone(contact: Contacts.ExistingContact | Contacts.Contact): string {
  const numbers = contact.phoneNumbers ?? [];
  const preferred =
    numbers.find((item) => item.isPrimary)?.number ??
    numbers.find((item) => Boolean(item.number?.trim()))?.number;
  return preferred?.trim() ?? '';
}

function displayName(contact: Contacts.ExistingContact | Contacts.Contact): string {
  const name = contact.name?.trim();
  if (name) return name;
  const parts = [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim();
  return parts || '未命名連絡人';
}

/** iOS app running on Mac (Designed for iPad / Catalyst) — native picker is unreliable. */
export function isIosAppOnMac(): boolean {
  if (Platform.OS !== 'ios') {
    return false;
  }
  const constants = Platform.constants as { systemName?: string };
  const systemName = constants.systemName ?? '';
  return systemName === 'macOS' || systemName === 'Mac OS X';
}

export async function getContactsPermissionGranted(): Promise<boolean> {
  try {
    const current = await Contacts.getPermissionsAsync();
    return current.status === 'granted';
  } catch {
    return false;
  }
}

/** Request access when possible. Never shows Alert — UI should handle denial. */
export async function ensureContactsPermission(): Promise<boolean> {
  try {
    const current = await withTimeout(
      Contacts.getPermissionsAsync(),
      8_000,
      'contacts-get-permission-timeout',
    );
    if (current.status === 'granted') {
      return true;
    }
    if (current.status === 'denied' && current.canAskAgain === false) {
      return false;
    }
    const next = await withTimeout(
      Contacts.requestPermissionsAsync(),
      20_000,
      'contacts-request-permission-timeout',
    );
    return next.status === 'granted';
  } catch {
    return false;
  }
}

/** Open app settings after the current UI settles (avoids freeze on return). */
export function openAppSettingsDeferred(): void {
  setTimeout(() => {
    void Linking.openSettings().catch(() => {
      // Ignore — settings may be unavailable on some Mac Catalyst targets.
    });
  }, 400);
}

/**
 * Load a short list for the in-app picker.
 * Requires NSContactsUsageDescription in Info.plist; without it iOS aborts via TCC.
 */
export async function loadContactOptions(limit = 40): Promise<ContactLoadResult> {
  const allowed = await ensureContactsPermission();
  if (!allowed) {
    return { contacts: [], permissionGranted: false };
  }

  try {
    const { data } = await withTimeout(
      Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name],
        pageSize: 100,
        sort: Contacts.SortTypes.FirstName,
      }),
      15_000,
      'contacts-load-timeout',
    );

    const contacts = data
      .map((contact, index) => {
        const phone = firstPhone(contact);
        if (!phone) {
          return null;
        }
        return {
          id: contact.id ?? `contact-${index}`,
          name: displayName(contact),
          phone,
        };
      })
      .filter((item): item is DeviceContactOption => item != null)
      .slice(0, limit);

    return { contacts, permissionGranted: true };
  } catch {
    return { contacts: [], permissionGranted: true };
  }
}

/**
 * System contact picker. On iPhone/iPad this does not require Contacts permission.
 * Skip on Mac — it can present an invisible sheet and freeze the UI.
 */
export async function pickContactFromDevice(): Promise<PickedContact | null> {
  if (isIosAppOnMac()) {
    return null;
  }
  if (typeof Contacts.presentContactPickerAsync !== 'function') {
    return null;
  }

  await waitForNativePicker();

  try {
    const selected = await withTimeout(
      Contacts.presentContactPickerAsync(),
      60_000,
      'contact-picker-timeout',
    );
    if (!selected) {
      return null;
    }
    return {
      name: displayName(selected),
      phone: firstPhone(selected),
    };
  } catch {
    return null;
  }
}
