import { Platform } from 'react-native';

const IOS_PICKER_DELAY_MS = 450;
const RAF_FALLBACK_MS = 800;

/** Wait until the current UI frame settles before presenting a native picker. */
export function waitForNativePicker(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    // InteractionManager was removed from React Native core in 0.88+.
    // If a frame never arrives, still continue so export/share cannot hang.
    const fallback = setTimeout(finish, RAF_FALLBACK_MS);
    requestAnimationFrame(() => {
      if (Platform.OS === 'ios') {
        setTimeout(() => {
          clearTimeout(fallback);
          finish();
        }, IOS_PICKER_DELAY_MS);
        return;
      }
      clearTimeout(fallback);
      finish();
    });
  });
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label = 'timeout'): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
