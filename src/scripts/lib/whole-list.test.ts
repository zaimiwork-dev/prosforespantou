import { describe, expect, it } from 'vitest';
import { whyPartial } from './whole-list.mjs';

describe('whyPartial', () => {
  it('whole: as many as the store says, or more (some came while we read)', () => {
    expect(whyPartial({ read: 120, stated: 120 })).toEqual([]);
    expect(whyPartial({ read: 121, stated: 120 })).toEqual([]);
  });

  it('short of the stated number, but for the few that may sell out', () => {
    expect(whyPartial({ read: 70, stated: 400 })).toEqual(['Read 70 of the 400 products the store lists.']);
    expect(whyPartial({ read: 23, stated: 24, of: 'pages' })).toEqual(['Read 23 of the 24 pages the store lists.']);
    expect(whyPartial({ read: 118, stated: 120, mayMiss: 2 })).toEqual([]);
    expect(whyPartial({ read: 117, stated: 120, mayMiss: 2 })).toHaveLength(1);
  });

  it('a store that says no number proves nothing', () => {
    for (const stated of [null, undefined]) expect(whyPartial({ read: 1799, stated })[0]).toContain('did not say how many');
  });

  it('a limit is never the whole list, whatever was read', () => {
    expect(whyPartial({ read: 500, stated: 500, limit: 500 })).toEqual(['Stopped at LIMIT=500.']);
  });

  it('a page that did not come counts even when the numbers agree', () => {
    expect(whyPartial({ read: 120, stated: 120, problems: ['Page 3 failed.'] })).toEqual(['Page 3 failed.']);
  });
});
