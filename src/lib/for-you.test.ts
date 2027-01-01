import { describe, expect, it } from 'vitest';
import { DISCOVER_EVERY, ForYouRequest, mixDiscovery, ownBonus, rankForYou, resolveItems, type Candidate, type ResolvedItem } from './for-you';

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
    const brandOnly = cand({ type: 'other/x', brand: 'Δέλτα' });
    const typeOnly = cand({ type: 'dairy/milk', brand: 'Zzz' });
    const r = rankForYou({ items: [milk, coffee], candidates: [...pool().slice(0, 4), brandOnly, typeOnly, ...pool().slice(5)], limit: 40 });
    const ids = r.picks.map((c) => c.id);
    expect(ids.indexOf(typeOnly.id)).toBeLessThan(ids.indexOf(brandOnly.id));
  });
  it('a liked brand means nothing in another aisle', () => {
    const cereal = cand({ type: 'bakery/cereal', brand: 'Δέλτα', category: 'Αρτοποιία' });
    const r = rankForYou({ items: [milk, coffee], candidates: pool([cereal]), limit: 40 });
    expect(r.picks.map((c) => c.id)).not.toContain(cereal.id);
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
  it('a product with no brand in the catalogue counts by the first word of its name', () => {
    const kefir = Array.from({ length: 6 }, (_, i) => cand({ type: `dairy/kind${i}`, maker: 'νουνου', chain: 'lidl', hot: 90 }));
    const r = rankForYou({ items: [milk, coffee], candidates: [...kefir.map((c) => ({ ...c, type: 'dairy/milk' })), ...many], limit: 12 });
    expect(r.picks.filter((c) => c.maker === 'νουνου').length).toBeLessThanOrEqual(2);
  });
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
    const twinA = cand({ type: null, brand: 'Δέλτα', chain: 'ab', hot: 10, pct: 10 });
    const twinB = cand({ type: null, brand: 'Δέλτα', chain: 'mymarket', hot: 10, pct: 10 });
    const order = (chains?: string[]) => rankForYou({ items: [milk, coffee], candidates: [twinA, twinB, ...all], chains, limit: 40 }).picks.map((c) => c.id);
    expect(order(['mymarket']).indexOf(twinB.id)).toBeLessThan(order(['mymarket']).indexOf(twinA.id));
  });
});

describe('turns: every kind they like gets its place (v3)', () => {
  const beer = item({ productId: 'beer', brand: 'Φιξ', type: 'drinks/beer', category: 'Κάβα', score: 20, days: 5, strong: 5 });
  const dog = item({ productId: 'dog', brand: 'Pedigree', type: 'pets/dog', category: 'Είδη Κατοικιδίων', score: 5, days: 2, strong: 1 });
  const beers = Array.from({ length: 20 }, (_, i) => cand({ type: 'drinks/beer', brand: `Beer${i}`, category: 'Κάβα', hot: 90, pct: 40, chain: `c${i % 9}` }));
  const dogs = Array.from({ length: 3 }, (_, i) => cand({ type: 'pets/dog', brand: `Dog${i}`, category: 'Είδη Κατοικιδίων', hot: 5, pct: 5, chain: `c${i}` }));
  it('the weaker kind comes among the first cards, not after twenty of the stronger', () => {
    const r = rankForYou({ items: [beer, dog], candidates: [...beers, ...dogs], limit: 12 });
    expect(r.picks.slice(0, 4).some((c) => c.type === 'pets/dog')).toBe(true);
  });
  it('a kind that has run dry makes room for discovery', () => {
    const other = Array.from({ length: 60 }, (_, i) => cand({ type: `x/${i}`, brand: `X${i}`, category: `A${i}`, hot: 90, pct: 40 }));
    const r = rankForYou({ items: [beer, dog], candidates: [...beers, ...dogs, ...other], limit: 40, fill: true });
    expect(r.picks).toHaveLength(40);
    expect(r.picks.filter((c) => c.type === 'drinks/beer').length).toBeLessThan(12);
    expect(r.personal).toBeGreaterThanOrEqual(6);
  });
  it('«×» on one keeps its near twin away too, and the rest of the kind stays', () => {
    const jacobs = (i: number) => cand({ type: 'drinks/coffee/greek', brand: 'Jacobs', maker: 'jacobs', category: 'Πρωινό & Ροφήματα', hot: 99, pct: 40, chain: `c${i}` });
    const all = pool([jacobs(1), jacobs(2)]);
    const ask = (hidden?: { maker: string | null; type: string | null }[]) => rankForYou({ items: [milk, coffee], candidates: all, limit: 6, hidden }).picks;
    expect(ask().some((c) => c.maker === 'jacobs')).toBe(true);
    const after = ask([{ maker: 'jacobs', type: 'drinks/coffee/greek' }]);
    expect(after.some((c) => c.maker === 'jacobs')).toBe(false);
    expect(after.some((c) => c.type === 'drinks/coffee/greek')).toBe(true);
  });
  it('a kind bought yesterday rests', () => {
    const at = (since?: number) => {
      const ids = rankForYou({ items: [milk, { ...coffee, since }], candidates: pool(), limit: 9 }).picks;
      return ids.findIndex((c) => c.type === 'drinks/coffee/greek');
    };
    expect(at(1)).toBeGreaterThan(at());
    expect(at(30)).toBe(at());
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

describe('buy-again (v2): the due product leads, the one just bought does not', () => {
  it('ownBonus: due now > no cycle known > half-way > just bought', () => {
    const due = ownBonus({ every: 7, since: 7 });
    const none = ownBonus(undefined);
    const half = ownBonus({ every: 10, since: 6 });
    const just = ownBonus({ every: 7, since: 1 });
    expect(due).toBeGreaterThan(none);
    expect(none).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(just);
    expect(ownBonus({ every: 0, since: 3 })).toBe(none);
  });
  it('of two own products on offer, the due one comes first', () => {
    const milkOffer = cand({ productId: 'milk', type: 'dairy/milk', brand: 'Δέλτα', hot: 50, pct: 30 });
    const coffeeOffer = cand({ productId: 'coffee', type: 'drinks/coffee/greek', brand: 'Λουμίδης', category: 'Πρωινό & Ροφήματα', hot: 5, pct: 5 });
    const items = [{ ...milk, every: 7, since: 1 }, { ...coffee, every: 14, since: 13 }];
    const r = rankForYou({ items, candidates: pool([milkOffer, coffeeOffer]), limit: 40 });
    const ids = r.picks.map((c) => c.id);
    expect(ids[0]).toBe(coffeeOffer.id);
    expect(ids).toContain(milkOffer.id);
  });
  it('accepts every/since and rejects a zero cycle', () => {
    const one = { title: 'x', score: 1, days: 1, strong: 0 };
    expect(ForYouRequest.safeParse({ items: [{ ...one, every: 7, since: 3 }], fill: true, shown: ['a'] }).success).toBe(true);
    expect(ForYouRequest.safeParse({ items: [{ ...one, every: 0, since: 3 }] }).success).toBe(false);
    expect(ForYouRequest.safeParse({ items: [{ ...one, since: 3 }], hidden: ['p1'] }).success).toBe(true); // ticked once
  });
});

describe('discovery (v2 `fill`): «Για σένα» for everyone', () => {
  const aisles = ['Γαλακτοκομικά & Είδη Ψυγείου', 'Κρέας & Ψάρι', 'Αρτοποιία', 'Κάβα', 'Είδη Καθαρισμού & Σπιτιού', 'Κονσέρβες', 'Σνακ & Γλυκά'];
  const market = () => Array.from({ length: 60 }, (_, i) => cand({
    category: aisles[i % aisles.length], brand: `M${i}`, type: `t/${i}`, hot: 100 - i, chain: ['ab', 'lidl', 'sklavenitis', 'masoutis'][i % 4],
  }));
  it('without `fill` nothing changes: no profile, no list', () => {
    const r = rankForYou({ items: [], candidates: market() });
    expect(r).toMatchObject({ picks: [], personal: 0, reason: 'not-enough-data' });
  });
  it('a new shopper gets discovery only: hottest first, never what the home rows show', () => {
    const all = market();
    const shown = [all[0].id, all[1].productId!];
    const r = rankForYou({ items: [], candidates: all, fill: true, shown, limit: 12 });
    expect(r.reason).toBe('not-enough-data');
    expect(r.personal).toBe(0);
    expect(r.picks).toHaveLength(12);
    const ids = r.picks.map((c) => c.id);
    expect(ids).not.toContain(all[0].id);
    expect(ids).not.toContain(all[1].id);
    expect(ids[0]).toBe(all[2].id);
    expect(r.discovery).toEqual(ids);
  });
  it('discovery is a mixed basket: at most 2 per aisle and 1 per brand in each 12', () => {
    const same = Array.from({ length: 20 }, (_, i) => cand({ category: 'Κάβα', brand: i < 10 ? 'Heineken' : `B${i}`, type: `beer/${i}`, hot: 500 - i }));
    const r = rankForYou({ items: [], candidates: [...same, ...market()], fill: true, limit: 24 });
    for (const block of [r.picks.slice(0, 12), r.picks.slice(12, 24)]) {
      const per = (f: (c: Candidate) => string | null) => Math.max(0, ...[...block.reduce((m, c) => { const k = f(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); return m; }, new Map<string, number>()).values()]);
      expect(per((c) => c.category)).toBeLessThanOrEqual(2);
      expect(per((c) => c.brand)).toBeLessThanOrEqual(1);
    }
  });
  it('a weekly staple beats an occasional buy of the same quality', () => {
    const spray = cand({ category: 'Είδη Καθαρισμού & Σπιτιού', brand: 'Vapona', type: 'x/spray', hot: 90, pct: 30, demand: 1 });
    const milkDeal = cand({ category: 'Γαλακτοκομικά & Είδη Ψυγείου', brand: 'Νουνού', type: 'x/milk', hot: 90, pct: 30, demand: 9 });
    const r = rankForYou({ items: [], candidates: [spray, milkDeal, ...market().slice(10)], fill: true, limit: 12 });
    const ids = r.picks.map((c) => c.id);
    expect(ids.indexOf(milkDeal.id)).toBeLessThan(ids.indexOf(spray.id));
    expect(ids).toContain(spray.id);
  });
  it('for a stranger, diapers do not lead: what only some homes buy counts less', () => {
    const diapers = cand({ category: 'Βρεφικά Είδη', brand: 'Babylino', type: 'x/diapers', hot: 100, pct: 30, demand: 4 });
    const butter = cand({ category: 'Γαλακτοκομικά & Είδη Ψυγείου', brand: 'Όλυμπος', type: 'x/butter', hot: 80, pct: 30, demand: 6 });
    const r = rankForYou({ items: [], candidates: [diapers, butter, ...market().slice(10)], fill: true, limit: 40 });
    const ids = r.picks.map((c) => c.id);
    expect(ids[0]).toBe(butter.id);
    expect(ids.indexOf(diapers.id)).toBeGreaterThan(0); // still there, lower
  });
  it('an active profile leads, every 6th card is discovery, nothing twice', () => {
    const r = rankForYou({ items: [milk, coffee], candidates: [...pool(), ...market()], fill: true, limit: 18 });
    expect(r.reason).toBeUndefined();
    expect(r.personal).toBeGreaterThanOrEqual(6);
    const disc = new Set(r.discovery);
    r.picks.forEach((c, i) => expect(disc.has(c.id)).toBe((i + 1) % DISCOVER_EVERY === 0 || i >= r.personal + Math.floor((i + 1) / DISCOVER_EVERY)));
    expect(new Set(r.picks.map((c) => c.productId)).size).toBe(r.picks.length);
    expect(r.picks.filter((c) => !disc.has(c.id))).toHaveLength(r.personal);
  });
  it('hidden («×») products stay out of both parts', () => {
    const all = [...pool(), ...market()];
    const first = rankForYou({ items: [milk, coffee], candidates: all, fill: true, limit: 18 });
    const hide = [first.picks[0].productId!, first.picks[5].productId!];
    const again = rankForYou({ items: [milk, coffee], candidates: all, fill: true, limit: 18, exclude: hide });
    const products = again.picks.map((c) => c.productId);
    expect(products).not.toContain(hide[0]);
    expect(products).not.toContain(hide[1]);
  });
  it('mixDiscovery: a slot every 6th, and either list continues when the other runs out', () => {
    const P = Array.from({ length: 7 }, (_, i) => cand({ id: `P${i}` }));
    const D = Array.from({ length: 3 }, (_, i) => cand({ id: `D${i}` }));
    const m = mixDiscovery(P, D, 12);
    expect(m.picks.map((c) => c.id)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4', 'D0', 'P5', 'P6', 'D1', 'D2']);
    expect(m.personal).toBe(7);
    expect(mixDiscovery([], D, 2).personal).toBe(0);
  });
});
