import { describe, expect, it, vi } from 'vitest';
import { checkConnectionWith, connectionWorks, onPhotoRound, photoGaveUp, photoRound } from './photo-retry';

describe('photos that failed without a signal (persona test r9)', () => {
  it('are asked for again once, when something arrives from the server', () => {
    const heard = vi.fn();
    const stop = onPhotoRound(heard);
    const before = photoRound();
    connectionWorks();
    expect(heard).not.toHaveBeenCalled(); // nothing failed: an ordinary answer changes nothing
    photoGaveUp();
    photoGaveUp();
    connectionWorks();
    connectionWorks();
    expect(photoRound()).toBe(before + 1);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    photoGaveUp();
    connectionWorks();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('come back while the shopper only looks at the screen: we ask by ourselves, ever more seldom', async () => {
    vi.useFakeTimers();
    let signal = false;
    const ask = vi.fn(() => (signal ? Promise.resolve() : Promise.reject(new Error('no signal'))));
    checkConnectionWith(ask);
    const before = photoRound();
    photoGaveUp();
    photoGaveUp();
    await vi.advanceTimersByTimeAsync(4000);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(8000);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(photoRound()).toBe(before);
    signal = true;
    await vi.advanceTimersByTimeAsync(16_000);
    expect(photoRound()).toBe(before + 1);
    // Nothing waits any more: no more requests.
    await vi.advanceTimersByTimeAsync(600_000);
    expect(ask).toHaveBeenCalledTimes(3);
    // An hour without a signal: once a minute, not more.
    signal = false;
    ask.mockClear();
    photoGaveUp();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(ask.mock.calls.length).toBeLessThanOrEqual(64);
    // Something else got through first: the photos start over, and the checks stop.
    connectionWorks();
    ask.mockClear();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(ask).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
