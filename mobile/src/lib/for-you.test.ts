import { describe, expect, it, vi } from 'vitest';
import type { DealCard, FeedSection } from './api';
import { SKIP_AFTER_DAYS, forYouSection, insertForYou, noteShown, noteTapped, skipIds } from './for-you';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const empty = { seen: {}, tapped: [] as string[] };
const card = (id: string) => ({ id }) as DealCard;
const sec = (id: string): FeedSection => ({ id, title: id, subtitle: null, seeAll: null, deals: [card(id)] });

describe('rail memory', () => {
  it('counts an offer once per app day', () => {
    let c = noteShown(empty, ['a'], '2026-12-01');
    c = noteShown(c, ['a'], '2026-12-01');
    expect(c.seen.a.days).toBe(1);
    c = noteShown(c, ['a'], '2026-12-02');
    expect(c.seen.a.days).toBe(2);
  });
  it('skips what was shown on 5 days and never opened', () => {
    let c = empty;
    for (let d = 1; d <= SKIP_AFTER_DAYS; d++) c = noteShown(c, ['a', 'b'], `2026-12-0${d}`);
    expect(skipIds(c).sort()).toEqual(['a', 'b']);
    expect(skipIds(noteTapped(c, 'a'))).toEqual(['b']);
  });
  it('four days is not enough', () => {
    let c = empty;
    for (let d = 1; d < SKIP_AFTER_DAYS; d++) c = noteShown(c, ['a'], `2026-12-0${d}`);
    expect(skipIds(c)).toEqual([]);
  });
});

describe('rail placement', () => {
  it('no deals, no rail', () => {
    expect(forYouSection([])).toBeNull();
    expect(insertForYou([sec('a')], null)).toHaveLength(1);
  });
  it('sits right after «Τα βασικά της εβδομάδας»', () => {
    const rail = forYouSection(Array.from({ length: 20 }, (_, i) => card(`x${i}`)))!;
    expect(rail.deals).toHaveLength(12);
    expect(rail.seeAll).toEqual({ screen: 'for-you' });
    const out = insertForYou([sec('popular'), sec('drops-staples'), sec('essentials'), sec('mine')], rail);
    expect(out.map((s) => s.id)).toEqual(['popular', 'drops-staples', 'essentials', 'for-you', 'mine']);
  });
  it('without «Τα βασικά» it follows the biggest savings, and a short rail has no «see more»', () => {
    const rail = forYouSection([card('a'), card('b')])!;
    expect(rail.seeAll).toBeNull();
    const out = insertForYou([sec('popular'), sec('drops-staples'), sec('mine')], rail);
    expect(out.map((s) => s.id)).toEqual(['popular', 'drops-staples', 'for-you', 'mine']);
  });
});
