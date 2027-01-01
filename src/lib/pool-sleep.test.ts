import { EventEmitter } from 'node:events';
import type { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeBeforeSleep } from './pool-sleep';

const KEY = Symbol.for('@vercel/request-context');
const world = globalThis as Record<symbol, unknown>;
const over: boolean[] = []; // one for each promise the server was asked to stay awake for
const waitUntil = (p: Promise<unknown>) => { const i = over.push(false) - 1; p.then(() => { over[i] = true; }); };

beforeEach(() => { vi.useFakeTimers(); over.length = 0; world[KEY] = { get: () => ({ waitUntil }) }; });
afterEach(() => { vi.useRealTimers(); delete world[KEY]; });

describe('closeBeforeSleep', () => {
  it('the server stays awake until the idle connections are closed, counted from the last question', async () => {
    const pool = new EventEmitter();
    closeBeforeSleep(pool as unknown as Pool, 2000);
    pool.emit('release');
    await vi.advanceTimersByTimeAsync(1500);
    expect(over).toEqual([false]);
    pool.emit('release');
    await vi.advanceTimersByTimeAsync(2000);
    expect(over).toEqual([true, false]); // the second one keeps it awake now
    await vi.advanceTimersByTimeAsync(100);
    expect(over).toEqual([true, true]);
  });
  it('does nothing away from Vercel, or outside a request', () => {
    for (const nothing of [undefined, {}, { get: () => undefined }, { get: () => ({}) }]) {
      world[KEY] = nothing;
      const pool = new EventEmitter();
      closeBeforeSleep(pool as unknown as Pool, 2000);
      expect(() => pool.emit('release')).not.toThrow();
    }
    expect(over).toHaveLength(0);
  });
});
