import { describe, expect, it } from 'vitest';
import { isQuietHour } from './quiet-hours';

describe('the quiet hours', () => {
  it('are 01:00–05:00 in Athens, winter and summer', () => {
    const quiet = (iso: string) => isQuietHour(new Date(iso));
    // Winter: UTC+2.
    expect([quiet('2026-12-23T22:59:00Z'), quiet('2026-12-23T23:00:00Z'), quiet('2026-12-24T02:59:00Z'), quiet('2026-12-24T03:00:00Z')]).toEqual([false, true, true, false]);
    // Summer: UTC+3.
    expect([quiet('2026-07-01T21:59:00Z'), quiet('2026-07-01T22:00:00Z'), quiet('2026-07-02T01:59:00Z'), quiet('2026-07-02T02:00:00Z')]).toEqual([false, true, true, false]);
  });
});
