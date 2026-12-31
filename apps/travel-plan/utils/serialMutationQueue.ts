/** Serializes async trip writes so overlapping read-modify-write calls cannot drop stops. */
export function createSerialMutationQueue() {
  let tail: Promise<unknown> = Promise.resolve();

  return function enqueueMutation<T>(work: () => Promise<T>): Promise<T> {
    const run = tail.then(work, work);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
