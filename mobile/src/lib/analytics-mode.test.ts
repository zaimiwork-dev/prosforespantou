import { describe, expect, it } from 'vitest';
import { analyticsMode } from './analytics-mode';

describe('analyticsMode', () => {
  it('is identified once the shopper accepted, whatever the switch says', () => {
    expect(analyticsMode('accepted', false)).toBe('identified');
    expect(analyticsMode('accepted', true)).toBe('identified');
  });
  it('is anonymous without consent only while the server switch is on', () => {
    expect(analyticsMode('rejected', true)).toBe('anonymous');
    expect(analyticsMode(null, true)).toBe('anonymous');
  });
  it('sends nothing without consent when the switch is off or unknown', () => {
    expect(analyticsMode('rejected', false)).toBe('off');
    expect(analyticsMode(null, false)).toBe('off');
  });
});
