import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Do not lock orientation on iOS.
 *
 * iPhone Duo (and iOS 27 resizable windows) can break when apps force portrait:
 * the outer/cover display and hinge poses are not classic phone orientations.
 * Android already defers to system orientation for large-screen compliance.
 */
export function useConditionalPortraitLock() {
  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return undefined;
    }

    void ScreenOrientation.unlockAsync().catch(() => undefined);

    return () => {
      void ScreenOrientation.unlockAsync().catch(() => undefined);
    };
  }, []);
}
