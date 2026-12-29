import { waitForNativePicker, withTimeout } from '../waitForNativePicker';

describe('withTimeout', () => {
  it('resolves when the promise finishes in time', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 100)).resolves.toBe('ok');
  });

  it('rejects when the promise exceeds the limit', async () => {
    await expect(
      withTimeout(new Promise(() => undefined), 20, 'too-slow'),
    ).rejects.toThrow('too-slow');
  });
});

describe('waitForNativePicker', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves even if requestAnimationFrame never fires', async () => {
    jest.useFakeTimers();
    const originalRaf = global.requestAnimationFrame;
    global.requestAnimationFrame = (() => 0) as typeof requestAnimationFrame;
    try {
      const pending = waitForNativePicker();
      jest.advanceTimersByTime(800);
      await expect(pending).resolves.toBeUndefined();
    } finally {
      global.requestAnimationFrame = originalRaf;
    }
  });
});
