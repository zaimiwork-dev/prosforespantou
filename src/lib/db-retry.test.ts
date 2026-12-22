import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNoConnection, retryNoConnection } from './db-retry';

// The messages as they appear in the failed GitHub runs of December 2026.
const BUSY = new Error('(ECHECKOUTTIMEOUT) unable to check out connection from the pool after 15000ms in Transaction mode');
const LOGIN = new Error('Failed to connect to database: authentication did not complete within 15000ms');

afterEach(() => vi.restoreAllMocks());

describe('retryNoConnection', () => {
  it('knows both messages, and nothing that may already have run', () => {
    expect([BUSY, LOGIN].every(isNoConnection)).toBe(true);
    expect(isNoConnection(new Error('canceling statement due to statement timeout'))).toBe(false);
    expect(isNoConnection(new Error('Unique constraint failed'))).toBe(false);
    expect(isNoConnection(new Error('Connection terminated unexpectedly'))).toBe(false);
  });

  it('asks again until a connection is free', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fn = vi.fn().mockRejectedValueOnce(BUSY).mockRejectedValueOnce(LOGIN).mockResolvedValue('ok');
    const waits: number[] = [];
    expect(await retryNoConnection('Discount.findMany', fn, async (ms) => waits.push(ms))).toBe('ok');
    expect(waits).toEqual([5_000, 10_000]);
  });

  it('gives up after five retries, and at once on any other error', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const busy = vi.fn().mockRejectedValue(BUSY);
    await expect(retryNoConnection('x', busy, async () => {})).rejects.toBe(BUSY);
    expect(busy).toHaveBeenCalledTimes(6);
    const other = vi.fn().mockRejectedValue(new Error('Unique constraint failed'));
    await expect(retryNoConnection('x', other, async () => {})).rejects.toThrow('Unique');
    expect(other).toHaveBeenCalledTimes(1);
  });
});
