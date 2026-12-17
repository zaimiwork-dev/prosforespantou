import { describe, expect, it } from 'vitest';
import { shortBeyondTolerance } from './marketin-api.mjs';

describe('shortBeyondTolerance', () => {
  it('tolerates the 1-2 unreadable items seen on real nights', () => {
    expect(shortBeyondTolerance(346, 347)).toBe(false);
    expect(shortBeyondTolerance(114, 116)).toBe(false);
    expect(shortBeyondTolerance(541, 541)).toBe(false);
  });

  it('flags a real gap, and 1% on a large department', () => {
    expect(shortBeyondTolerance(98, 107)).toBe(true);
    expect(shortBeyondTolerance(0, 116)).toBe(true);
    expect(shortBeyondTolerance(495, 500)).toBe(false); // 5 of 500 = 1%
    expect(shortBeyondTolerance(494, 500)).toBe(true);
  });

  it('no stated total: nothing to compare', () => {
    expect(shortBeyondTolerance(10, null)).toBe(false);
  });
});
