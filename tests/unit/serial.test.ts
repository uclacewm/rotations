import { describe, expect, it } from 'vitest';
import { serialQueue } from '../../src/lib/serial';

const tick = () => new Promise(r => setTimeout(r, 1));

describe('serialQueue', () => {
  it('keeps both of two quick read-modify-write saves', async () => {
    // A fake stored record whose reads and writes take time, like a database round trip.
    let stored: Record<string, string> = {};
    const save = async (key: string, value: string) => {
      const current = { ...stored }; await tick();
      stored = { ...current, [key]: value }; await tick();
    };
    const run = serialQueue();
    await Promise.all([run(() => save('a', 'waiting')), run(() => save('b', 'skipped'))]);
    expect(stored).toEqual({ a: 'waiting', b: 'skipped' });
  });
  it('runs the next job after a failed one and passes the failure to its caller', async () => {
    const run = serialQueue();
    const failed = run(async () => { throw new Error('offline'); });
    const next = run(async () => 'saved');
    await expect(failed).rejects.toThrow('offline');
    await expect(next).resolves.toBe('saved');
  });
});
