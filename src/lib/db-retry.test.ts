import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNoConnection, retryNoConnection } from './db-retry';

// The messages as they appear in the failed GitHub runs of December 2026.
const BUSY = new Error('(ECHECKOUTTIMEOUT) unable to check out connection from the pool after 15000ms in Transaction mode');
const LOGIN = new Error('Failed to connect to database: authentication did not complete within 15000ms');
const FULL = new Error('(EMAXCONN) max client connections reached, limit: 200');

afterEach(() => vi.restoreAllMocks());

describe('retryNoConnection', () => {
  it('knows the three messages, and nothing that may already have run', () => {
    expect([BUSY, LOGIN, FULL].every(isNoConnection)).toBe(true);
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

  it('a page asks twice more, quickly, and only when it was turned away at once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const waits: number[] = [];
    const wait = async (ms: number) => waits.push(ms);
    expect(await retryNoConnection('x', vi.fn().mockRejectedValueOnce(FULL).mockResolvedValue('ok'), wait, true)).toBe('ok');
    const full = vi.fn().mockRejectedValue(FULL);
    await expect(retryNoConnection('x', full, wait, true)).rejects.toBe(FULL);
    expect(waits).toEqual([300, 300, 900]);
    const busy = vi.fn().mockRejectedValue(BUSY); // has waited 15 s already
    await expect(retryNoConnection('x', busy, wait, true)).rejects.toBe(BUSY);
    expect(busy).toHaveBeenCalledTimes(1);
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
