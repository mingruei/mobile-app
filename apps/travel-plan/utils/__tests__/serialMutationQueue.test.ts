import { createSerialMutationQueue } from '../serialMutationQueue';

describe('createSerialMutationQueue', () => {
  it('runs overlapping mutations in order so later writes see earlier results', async () => {
    const enqueue = createSerialMutationQueue();
    const log: string[] = [];
    let stops = ['A'];

    const addStop = (name: string, delayMs: number) =>
      enqueue(async () => {
        const snapshot = [...stops];
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        stops = [...snapshot, name];
        log.push(stops.join(','));
      });

    await Promise.all([addStop('B', 30), addStop('C', 1)]);

    expect(stops).toEqual(['A', 'B', 'C']);
    expect(log).toEqual(['A,B', 'A,B,C']);
  });

  it('continues the queue after a mutation throws', async () => {
    const enqueue = createSerialMutationQueue();
    const seen: number[] = [];

    const first = enqueue(async () => {
      seen.push(1);
      throw new Error('boom');
    });
    const second = enqueue(async () => {
      seen.push(2);
      return 'ok';
    });

    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toBe('ok');
    expect(seen).toEqual([1, 2]);
  });
});
