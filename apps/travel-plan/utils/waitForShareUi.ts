import { AppState, type AppStateStatus } from 'react-native';

const RETURN_SETTLE_MS = 400;

/**
 * Wait until a native share/save sheet finishes.
 * iOS Files sometimes writes the JSON but never resolves Sharing.shareAsync,
 * so also complete when the app returns to the foreground.
 */
export function awaitShareUi(sharePromise: Promise<unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let leftForeground = AppState.currentState != null && AppState.currentState !== 'active';

    const finish = (error?: unknown) => {
      if (finished) return;
      finished = true;
      subscription.remove();
      if (error) reject(error);
      else resolve();
    };

    const onChange = (next: AppStateStatus) => {
      if (next !== 'active') {
        leftForeground = true;
        return;
      }
      if (!leftForeground) return;
      setTimeout(() => finish(), RETURN_SETTLE_MS);
    };

    const subscription = AppState.addEventListener('change', onChange);

    sharePromise.then(
      () => finish(),
      (error) => {
        if (leftForeground && AppState.currentState === 'active') {
          finish();
          return;
        }
        finish(error);
      },
    );
  });
}
