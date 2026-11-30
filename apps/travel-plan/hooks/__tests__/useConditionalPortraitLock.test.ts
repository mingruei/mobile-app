import { renderHook, waitFor } from '@testing-library/react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Platform } from 'react-native';

import { useConditionalPortraitLock } from '../useConditionalPortraitLock';

jest.mock('expo-screen-orientation', () => ({
  unlockAsync: jest.fn(async () => undefined),
  lockAsync: jest.fn(async () => undefined),
  OrientationLock: { PORTRAIT_UP: 1 },
}));

const mockedUnlock = ScreenOrientation.unlockAsync as jest.MockedFunction<
  typeof ScreenOrientation.unlockAsync
>;
const mockedLock = ScreenOrientation.lockAsync as jest.MockedFunction<
  typeof ScreenOrientation.lockAsync
>;

describe('useConditionalPortraitLock', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  });

  it('unlocks orientation on iOS instead of locking portrait', async () => {
    renderHook(() => useConditionalPortraitLock());

    await waitFor(() => {
      expect(mockedUnlock).toHaveBeenCalled();
    });
    expect(mockedLock).not.toHaveBeenCalled();
  });

  it('does not change orientation on Android', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    renderHook(() => useConditionalPortraitLock());

    await waitFor(() => {
      expect(mockedLock).not.toHaveBeenCalled();
      expect(mockedUnlock).not.toHaveBeenCalled();
    });
  });
});
