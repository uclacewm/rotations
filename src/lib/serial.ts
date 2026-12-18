// Runs async jobs one after another, in the order they were queued. Used for
// read-modify-write saves: two quick edits must not both read the old record,
// or the second save would undo the first. Pure; no Supabase.

/** Returns a queue: each job starts only after the previous one has finished (or failed). */
export function serialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function run<T>(job: () => Promise<T>): Promise<T> {
    const result = tail.then(job, job);
    tail = result.catch(() => undefined);
    return result;
  };
}
