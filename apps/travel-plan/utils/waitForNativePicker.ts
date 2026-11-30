import { Platform } from 'react-native';

const IOS_PICKER_DELAY_MS = 450;

/** Wait until the current UI frame settles before presenting a native picker. */
export function waitForNativePicker(): Promise<void> {
  return new Promise((resolve) => {
    // InteractionManager was removed from React Native core in 0.88+.
    requestAnimationFrame(() => {
      if (Platform.OS === 'ios') {
        setTimeout(resolve, IOS_PICKER_DELAY_MS);
        return;
      }
      resolve();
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
