import { describe, expect, it } from 'vitest';
import { rememberedAddress, shortAddress } from './alert-address';

describe('the remembered address on the page', () => {
  it('is enough to recognise and never the whole address', () => {
    expect(['maria.p@example.gr', 'maria@b.gr', 'abc@b.gr', 'a@b.gr'].map(shortAddress))
      .toEqual(['mar…@example.gr', 'ma…@b.gr', 'a…@b.gr', 'a…@b.gr']);
  });

  it('is read from the cookies of the page, also when they are broken', () => {
    const set = `x=1; pp-alerts-to=${encodeURIComponent('mar…@example.gr')}; y=2`;
    expect(rememberedAddress(set)).toBe('mar…@example.gr');
    for (const none of ['', 'x=1', 'pp-alerts-to=', 'pp-alerts-to=%E0%A4%A', 'other-pp-alerts-to=a']) expect(rememberedAddress(none)).toBeNull();
  });
});
