import { describe, expect, it, vi } from 'vitest';
import type { DealCard, FeedSection } from './api';
import {
  MAX_HIDDEN, SKIP_AFTER_DAYS, addHidden, buildExclude, forYouSection, hiddenKey, insertForYou, noteShown, noteTapped, removeHidden, shownIds, skipIds, withoutRepeats,
} from './for-you';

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

describe('row placement (owner 2026-12-15)', () => {
  const home = () => [sec('essentials'), sec('popular'), sec('drops-staples'), sec('ending'), sec('dept:Κρέας & Ψάρι')];
  it('no deals, no row', () => {
    expect(forYouSection([])).toBeNull();
    expect(insertForYou([sec('a')], null, false)).toHaveLength(1);
  });
  it('a new shopper: 4th, right after the three headline rows', () => {
    const rail = forYouSection(Array.from({ length: 20 }, (_, i) => card(`x${i}`)))!;
    expect(rail).toMatchObject({ title: 'Για σένα', subtitle: null, seeAll: { screen: 'for-you' } });
    expect(rail.deals).toHaveLength(12);
    expect(insertForYou(home(), rail, false).map((s) => s.id)).toEqual(['essentials', 'popular', 'drops-staples', 'for-you', 'ending', 'dept:Κρέας & Ψάρι']);
  });
  it('once the taste is known: first', () => {
    const rail = forYouSection([card('a'), card('b')])!;
    expect(rail.seeAll).toBeNull();
    expect(insertForYou(home(), rail, true).map((s) => s.id)[0]).toBe('for-you');
  });
  it('a week without some headline rows still puts it after the last one there', () => {
    const rail = forYouSection([card('a')])!;
    expect(insertForYou([sec('popular'), sec('ending')], rail, false).map((s) => s.id)).toEqual(['popular', 'for-you', 'ending']);
    expect(insertForYou([sec('dept:a'), sec('dept:b'), sec('dept:c'), sec('dept:d')], rail, false).map((s) => s.id)).toEqual(['dept:a', 'dept:b', 'dept:c', 'for-you', 'dept:d']);
  });
});

describe('«×» hidden products', () => {
  it('a product is hidden as a product, an unmatched offer by itself', () => {
    expect(hiddenKey({ id: 'o1', productId: 'p1' })).toBe('p1');
    expect(hiddenKey({ id: 'o2', productId: null })).toBe('o2');
  });
  it('newest first, no duplicates, capped; undo removes it', () => {
    let h = addHidden([], 'a', 1);
    h = addHidden(h, 'b', 2);
    h = addHidden(h, 'a', 3);
    expect(h.map((x) => x.key)).toEqual(['a', 'b']);
    expect(removeHidden(h, 'a').map((x) => x.key)).toEqual(['b']);
    let many = h;
    for (let i = 0; i < MAX_HIDDEN + 10; i++) many = addHidden(many, `k${i}`, i);
    expect(many).toHaveLength(MAX_HIDDEN);
  });
  it('the server is told: hidden first (never cut), then the shopping list, unique, max 300', () => {
    const hidden = Array.from({ length: 5 }, (_, i) => ({ key: `h${i}`, at: i }));
    const list = Array.from({ length: 400 }, (_, i) => ({ id: `o${i}`, productId: i % 2 ? `p${i}` : null }));
    const ex = buildExclude(hidden, [{ id: 'h0', productId: null }, ...list]);
    expect(ex.slice(0, 5)).toEqual(['h0', 'h1', 'h2', 'h3', 'h4']);
    expect(ex).toHaveLength(300);
    expect(new Set(ex).size).toBe(300);
  });
});

describe('shown on the headline rows (never repeated as discovery)', () => {
  it('offers and products of the headline rows only', () => {
    const d = (id: string, productId: string | null) => ({ id, productId }) as DealCard;
    const s = (id: string, deals: DealCard[]): FeedSection => ({ id, title: id, subtitle: null, seeAll: null, deals });
    const ids = shownIds([s('essentials', [d('o1', 'p1')]), s('popular', [d('o2', null), d('o1', 'p1')]), s('ending', [d('o9', 'p9')])]);
    expect(ids).toEqual(['o1', 'p1', 'o2']);
  });
});

describe('no product twice on the home', () => {
  const d = (id: string, productId: string | null = null) => ({ id, productId }) as DealCard;
  const s = (id: string, deals: DealCard[]): FeedSection => ({ id, title: id, subtitle: null, seeAll: null, deals });
  it('rows below «Για σένα» leave out its products; rows above stay as they are', () => {
    const out = withoutRepeats([
      s('popular', [d('a', 'P1'), d('b')]),
      s('for-you', [d('x', 'P1'), d('y', 'P2')]),
      s('essentials', [d('m', 'P2'), d('n'), d('o'), d('p')]),
      s('dept:x', [d('q'), d('r'), d('s'), d('t')]),
    ]);
    expect(out.map((x) => x.id)).toEqual(['popular', 'for-you', 'essentials', 'dept:x']);
    expect(out[0].deals.map((x) => x.id)).toEqual(['a', 'b']);
    expect(out[2].deals.map((x) => x.id)).toEqual(['n', 'o', 'p']);
  });
  it('a row left too thin is dropped, an untouched short row is kept', () => {
    const out = withoutRepeats([s('for-you', [d('x', 'P1'), d('y', 'P2')]), s('ending', [d('m', 'P1'), d('n', 'P2'), d('o')]), s('dept:y', [d('z')])]);
    expect(out.map((x) => x.id)).toEqual(['for-you', 'dept:y']);
  });
  it('without «Για σένα» nothing changes', () => {
    const rows = [s('popular', [d('a')])];
    expect(withoutRepeats(rows)).toBe(rows);
  });
});
