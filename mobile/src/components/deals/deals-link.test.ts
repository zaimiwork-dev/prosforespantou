import { describe, expect, it } from 'vitest';
import { chainsOf, dealsLink, linkKey } from './deals-link';

describe('chainsOf', () => {
  // The header read «ab,lidl» and no store was ticked in the filters.
  it('several stores in one link are several stores', () => {
    expect(chainsOf('ab,lidl')).toEqual(['ab', 'lidl']);
    expect(chainsOf('lidl')).toEqual(['lidl']);
    expect(chainsOf(undefined)).toEqual([]);
  });
});

describe('dealsLink', () => {
  it('the same store tapped twice is two links; the same link seen again is one', () => {
    const first = dealsLink({ chain: 'lidl' }, 1000).params;
    const second = dealsLink({ chain: 'lidl' }, 2000).params;
    const key = (p: typeof first) => linkKey({ ...p, place: '' });
    expect(key(first)).not.toBe(key(second));
    expect(key(first)).toBe(key({ ...first }));
  });
  it('keeps what it was given', () => {
    expect(dealsLink({ category: 'Κάβα', sort: 'expiring' }, 5)).toEqual({ pathname: '/deals', params: { category: 'Κάβα', sort: 'expiring', t: '5' } });
  });
});
