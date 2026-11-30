import { withTimeout } from '../waitForNativePicker';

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
