import { AppState, type AppStateStatus } from 'react-native';

import { awaitShareUi } from '../waitForShareUi';

describe('awaitShareUi', () => {
  const listeners: Array<(state: AppStateStatus) => void> = [];

  beforeEach(() => {
    listeners.length = 0;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
      listeners.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => 'active',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('resolves when the native share promise finishes', async () => {
    await expect(awaitShareUi(Promise.resolve())).resolves.toBeUndefined();
  });

  it('resolves after returning to the app even if shareAsync never settles', async () => {
    jest.useFakeTimers();
    const pending = awaitShareUi(new Promise(() => undefined));
    listeners[0]?.('inactive');
    listeners[0]?.('active');
    jest.advanceTimersByTime(400);
    await expect(pending).resolves.toBeUndefined();
  });
});
