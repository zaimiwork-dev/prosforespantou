import { describe, expect, it } from 'vitest';
import { ForYouRequest, rankForYou, resolveItems, type Candidate, type ResolvedItem } from './for-you';

let n = 0;
const cand = (o: Partial<Candidate> = {}): Candidate => ({
  id: `o${++n}`, productId: `p${n}`, brand: null, type: null, category: 'Γαλακτοκομικά & Είδη Ψυγείου',
  chain: 'ab', price: 2, hot: 10, pct: 10, cheapest: null, ...o,
});
const item = (o: Partial<ResolvedItem> = {}): ResolvedItem => ({
  productId: null, brand: null, type: null, category: null, score: 0, days: 1, strong: 0, ...o,
});
// Two shoppers' items that are active together: milk on 2 days + coffee with 2 strong acts.
const milk = item({ productId: 'milk', brand: 'Δέλτα', type: 'dairy/milk', category: 'Γαλακτοκομικά & Είδη Ψυγείου', score: 5, days: 2 });
const coffee = item({ productId: 'coffee', brand: 'Λουμίδης', type: 'drinks/coffee/greek', category: 'Πρωινό & Ροφήματα', score: 7, days: 1, strong: 2 });
const pool = (extra: Candidate[] = []): Candidate[] => [
  ...Array.from({ length: 5 }, (_, i) => cand({ type: 'dairy/milk', brand: `Brand${i}`, chain: ['ab', 'lidl', 'masoutis', 'sklavenitis', 'mymarket'][i] })),
  ...Array.from({ length: 4 }, (_, i) => cand({ type: 'drinks/coffee/greek', brand: `Cafe${i}`, category: 'Πρωινό & Ροφήματα', chain: ['ab', 'lidl', 'masoutis', 'sklavenitis'][i] })),
  ...extra,
];

describe('activation: never from one click', () => {
  it('one tap shows nothing', () => {
    const r = rankForYou({ items: [item({ productId: 'milk', type: 'dairy/milk', score: 1 })], candidates: pool() });
    expect(r.reason).toBe('not-enough-data');
    expect(r.picks).toEqual([]);
  });
  it('three views on ONE day activate nothing', () => {
    const r = rankForYou({ items: [{ ...milk, score: 3, days: 1, strong: 0 }, { ...coffee, score: 3, days: 1, strong: 0 }], candidates: pool() });
    expect(r.reason).toBe('not-enough-data');
  });
  it('lots of weight on one day without a strong action stays inactive', () => {
    const r = rankForYou({ items: [{ ...milk, score: 9, days: 1 }, { ...coffee, score: 9, days: 1, strong: 1 }], candidates: pool() });
    expect(r.reason).toBe('not-enough-data');
  });
  it('score >= 4 over 2 days activates', () => {
    const r = rankForYou({ items: [milk, { ...coffee, strong: 0, days: 2 }], candidates: pool() });
    expect(r.reason).toBeUndefined();
    expect(r.picks.length).toBeGreaterThanOrEqual(6);
  });
  it('one list add + one heart (strong = 2) activates on a single day', () => {
    const r = rankForYou({ items: [{ ...milk, days: 1, strong: 2, score: 7 }, { ...coffee, days: 1, strong: 2, score: 7 }], candidates: pool() });
    expect(r.reason).toBeUndefined();
  });
  it('decayed scores (the phone sends them decayed) fall below the bar', () => {
    const decayed = (s: number, halfLives: number) => s * Math.pow(0.5, halfLives);
    const r = rankForYou({ items: [{ ...milk, score: decayed(8, 2) }, { ...coffee, score: decayed(8, 2) }], candidates: pool() });
    expect(r.reason).toBe('not-enough-data');
  });
  it('one product seen on several days cannot hold a rail up alone', () => {
    const r = rankForYou({ items: [{ ...milk, score: 12, days: 5 }], candidates: pool() });
    expect(r.reason).toBe('not-enough-data');
  });
  it('fewer than 6 matching offers: no rail, no generic fallback', () => {
    const r = rankForYou({ items: [milk, coffee], candidates: pool().slice(0, 4) });
    expect(r.reason).toBe('not-enough-data');
    expect(r.picks).toEqual([]);
  });
});

describe('ranking', () => {
  it('the shopper\'s own product on offer beats a same-brand, same-type neighbour', () => {
    const mine = cand({ productId: 'milk', type: 'dairy/milk', brand: 'Δέλτα', hot: 1, pct: 0, chain: 'lidl' });
    const twin = cand({ type: 'dairy/milk', brand: 'Δέλτα', hot: 99, pct: 40, cheapest: true });
    const r = rankForYou({ items: [milk, coffee], candidates: pool([twin, mine]) });
    expect(r.picks[0].id).toBe(mine.id);
  });
  it('a brand-only match ranks below a type match of the same strength', () => {
    const brandOnly = cand({ type: 'other/x', brand: 'Δέλτα', category: 'Κονσέρβες' });
    const typeOnly = cand({ type: 'dairy/milk', brand: 'Zzz' });
    const r = rankForYou({ items: [milk, coffee], candidates: [...pool().slice(0, 4), brandOnly, typeOnly, ...pool().slice(5)], limit: 40 });
    const ids = r.picks.map((c) => c.id);
    expect(ids.indexOf(typeOnly.id)).toBeLessThan(ids.indexOf(brandOnly.id));
  });
  it('an aisle-only match is never recommended', () => {
    const aisleOnly = cand({ type: 'other/y', brand: 'Nope', category: 'Γαλακτοκομικά & Είδη Ψυγείου' });
    const r = rankForYou({ items: [milk, coffee], candidates: pool([aisleOnly]), limit: 40 });
    expect(r.picks.map((c) => c.id)).not.toContain(aisleOnly.id);
  });
  it('one card per product: its cheapest offer', () => {
    const a = cand({ productId: 'milk', type: 'dairy/milk', price: 2.5, chain: 'ab' });
    const b = cand({ productId: 'milk', type: 'dairy/milk', price: 1.9, chain: 'lidl' });
    const r = rankForYou({ items: [milk, coffee], candidates: pool([a, b]), limit: 40 });
    const ids = r.picks.map((c) => c.id);
    expect(ids).toContain(b.id);
    expect(ids).not.toContain(a.id);
  });
});

describe('diversity, exclude, skip, scoping', () => {
  const many = Array.from({ length: 30 }, (_, i) => cand({ type: 'dairy/milk', brand: i < 10 ? 'Δέλτα' : `B${i}`, chain: i < 15 ? 'ab' : 'lidl', hot: 50 - i }));
  it('caps per brand, type and chain inside the first 12', () => {
    const r = rankForYou({ items: [milk, coffee], candidates: [...many, ...pool().slice(5)], limit: 40 });
    const first = r.picks.slice(0, 12);
    const count = (f: (c: Candidate) => string | null) => {
      const m = new Map<string, number>();
      for (const c of first) { const k = f(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
      return Math.max(0, ...m.values());
    };
    expect(count((c) => c.brand)).toBeLessThanOrEqual(2);
    expect(count((c) => c.type)).toBeLessThanOrEqual(3);
    expect(count((c) => c.chain)).toBeLessThanOrEqual(4);
  });
  it('drops excluded offers and products, and skipped offers', () => {
    const all = pool();
    const r1 = rankForYou({ items: [milk, coffee], candidates: all, limit: 40 });
    const drop = r1.picks[0];
    const r2 = rankForYou({ items: [milk, coffee], candidates: all, limit: 40, exclude: [drop.id], skip: [r1.picks[1].id] });
    const ids = r2.picks.map((c) => c.id);
    expect(ids).not.toContain(drop.id);
    expect(ids).not.toContain(r1.picks[1].id);
    const r3 = rankForYou({ items: [milk, coffee], candidates: all, limit: 40, exclude: [drop.productId!] });
    expect(r3.picks.map((c) => c.id)).not.toContain(drop.id);
  });
  it('only-mine keeps just those chains; otherwise own chains rank a little higher', () => {
    const all = pool();
    const only = rankForYou({ items: [milk, coffee], candidates: all, chains: ['ab', 'lidl'], only: true, limit: 40 });
    expect(only.picks.every((c) => c.chain === 'ab' || c.chain === 'lidl')).toBe(true);
    const twinA = cand({ type: null, category: 'Κονσέρβες', brand: 'Δέλτα', chain: 'ab', hot: 10, pct: 10 });
    const twinB = cand({ type: null, category: 'Κονσέρβες', brand: 'Δέλτα', chain: 'mymarket', hot: 10, pct: 10 });
    const order = (chains?: string[]) => rankForYou({ items: [milk, coffee], candidates: [twinA, twinB, ...all], chains, limit: 40 }).picks.map((c) => c.id);
    expect(order(['mymarket']).indexOf(twinB.id)).toBeLessThan(order(['mymarket']).indexOf(twinA.id));
  });
});

describe('request + item resolution', () => {
  it('rejects more than 150 items and bad scores', () => {
    const one = { title: 'x', score: 1, days: 1, strong: 0 };
    expect(ForYouRequest.safeParse({ items: Array.from({ length: 151 }, () => one) }).success).toBe(false);
    expect(ForYouRequest.safeParse({ items: [{ ...one, score: -1 }] }).success).toBe(false);
    expect(ForYouRequest.safeParse({ items: [one], limit: 41 }).success).toBe(false);
    expect(ForYouRequest.safeParse({ items: [one], limit: 40 }).success).toBe(true);
  });
  it('fills brand and kind from the server, and the kind from the title as a last resort', () => {
    const [a, b, c] = resolveItems(
      [
        { productId: 'p1', title: 'Γάλα', score: 1, days: 1, strong: 0 },
        { offerId: 'o1', title: 'Μπύρα Φιάλη Stella Artois 6 x 330ml', category: 'Κάβα', score: 1, days: 1, strong: 0 },
        { type: 'drinks/beer', title: '', score: 2, days: 1, strong: 0 },
      ],
      {
        product: (p) => (p === 'p1' ? { productId: 'p1', brand: 'Δέλτα', type: 'dairy/milk', category: 'Γαλακτοκομικά & Είδη Ψυγείου' } : undefined),
        offer: () => undefined,
      },
    );
    expect(a).toMatchObject({ brand: 'Δέλτα', type: 'dairy/milk' });
    expect(b.type).toBe('drinks/beer');
    expect(c).toMatchObject({ productId: null, type: 'drinks/beer', category: null });
  });
});
