import { describe, expect, it, vi } from 'vitest';
import {
  HALF_LIFE_MS, MAX_DAYS, MAX_ITEMS, MAX_TICKS, TASTE_WEIGHTS, applyInteraction, cycleOf, dayOf, decayedScore, dwellPoints, getTaste, keyOf, noteTaste, summarize, withKept, type TasteItem,
} from './taste';
import { updateSettings } from './settings';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 1, 12).getTime();
const milk = { productId: 'p-milk', offerId: 'o-milk', title: 'Γάλα', category: 'Γαλακτοκομικά & Είδη Ψυγείου', chain: 'ab' };

describe('learning without the statistics question (owner 2026-12-02)', () => {
  it('learns whatever the answer is: it stays on the phone', async () => {
    updateSettings({ consent: 'rejected' });
    noteTaste('heart', milk);
    await vi.waitFor(() => expect(getTaste().map((t) => t.title)).toEqual(['Γάλα']));
  });
});

describe('dwell rule', () => {
  it('a mis-tap counts for nothing, a read counts, a long read counts more', () => {
    expect(dwellPoints(0)).toBe(0);
    expect(dwellPoints(2_999)).toBe(0);
    expect(dwellPoints(3_000)).toBe(1);
    expect(dwellPoints(10_000)).toBe(1);
    expect(dwellPoints(10_001)).toBe(2);
  });
  it('a phone left open for minutes is not interest', () => {
    expect(dwellPoints(6 * 60_000)).toBe(0);
    expect(dwellPoints(NaN)).toBe(0);
  });
});

describe('weights', () => {
  it('strong acts are worth more than a view and count as strong', () => {
    expect(TASTE_WEIGHTS).toEqual({ list: 3, tick: 3, heart: 4, type: 2 });
    const a = applyInteraction([], milk, 'list', TASTE_WEIGHTS.list, T0);
    expect(a[0]).toMatchObject({ key: 'p-milk', score: 3, strong: 1 });
    const b = applyInteraction(a, milk, 'heart', TASTE_WEIGHTS.heart, T0);
    expect(b[0]).toMatchObject({ score: 7, strong: 2 });
    const c = applyInteraction(b, milk, 'view', 2, T0);
    expect(c[0]).toMatchObject({ score: 9, strong: 2 }); // a view is not a strong act
  });
  it('zero points change nothing (not even the day)', () => {
    const a = applyInteraction([], milk, 'view', 0, T0);
    expect(a).toEqual([]);
  });
  it('keys: product, else offer, else a kind', () => {
    expect(keyOf({ productId: 'p', offerId: 'o' })).toBe('p');
    expect(keyOf({ offerId: 'o' })).toBe('o:o');
    expect(keyOf({ type: 'drinks/beer' })).toBe('t:drinks/beer');
    expect(keyOf({ title: 'x' })).toBeNull();
  });
  it('a kind item is stored under t:<type>', () => {
    const a = applyInteraction([], { type: 'drinks/beer', title: 'Μπύρα' }, 'type', 2, T0);
    expect(a[0]).toMatchObject({ key: 't:drinks/beer', type: 'drinks/beer', score: 2, strong: 0 });
  });
});

describe('days', () => {
  it('counts distinct days, not interactions', () => {
    let a = applyInteraction([], milk, 'view', 1, T0);
    a = applyInteraction(a, milk, 'view', 1, T0 + 1000);
    expect(a[0].days).toEqual([dayOf(T0)]);
    a = applyInteraction(a, milk, 'view', 1, T0 + DAY);
    expect(a[0].days).toHaveLength(2);
  });
  it('keeps at most 30 days', () => {
    let a: TasteItem[] = [];
    for (let i = 0; i < 40; i++) a = applyInteraction(a, milk, 'view', 1, T0 + i * DAY);
    expect(a[0].days).toHaveLength(MAX_DAYS);
  });
});

describe('decay', () => {
  it('halves every 21 days and never grows', () => {
    const it0 = { score: 8, lastAt: T0 };
    expect(decayedScore(it0, T0 + HALF_LIFE_MS)).toBeCloseTo(4);
    expect(decayedScore(it0, T0 + 2 * HALF_LIFE_MS)).toBeCloseTo(2);
    expect(decayedScore(it0, T0 - DAY)).toBe(8);
  });
  it('a new interaction adds to the DECAYED old score', () => {
    const a = applyInteraction([], milk, 'list', 3, T0);
    const b = applyInteraction(a, milk, 'list', 3, T0 + HALF_LIFE_MS);
    expect(b[0].score).toBeCloseTo(1.5 + 3);
  });
});

describe('cap', () => {
  it('keeps 300 items, dropping the weakest', () => {
    let a: TasteItem[] = [];
    for (let i = 0; i < MAX_ITEMS; i++) a = applyInteraction(a, { productId: `p${i}`, title: `p${i}` }, 'view', 1, T0);
    a = applyInteraction(a, { productId: 'strong', title: 's' }, 'heart', 4, T0);
    expect(a).toHaveLength(MAX_ITEMS);
    expect(a.some((i) => i.key === 'strong')).toBe(true);
  });
});

describe('summary for the server', () => {
  it('sends decayed scores, day counts and strong counts, strongest first, max 150', () => {
    let a: TasteItem[] = [];
    for (let i = 0; i < 160; i++) a = applyInteraction(a, { productId: `p${i}`, title: `p${i}` }, 'view', 1, T0);
    a = applyInteraction(a, milk, 'list', 3, T0);
    a = applyInteraction(a, milk, 'heart', 4, T0 + DAY);
    const s = summarize(a, T0 + DAY);
    expect(s).toHaveLength(150);
    expect(s[0]).toMatchObject({ productId: 'p-milk', offerId: 'o-milk', days: 2, strong: 2, title: 'Γάλα', chain: 'ab' });
    expect(s[0].score).toBeCloseTo(3 * Math.pow(0.5, 1 / 21) + 4, 1);
  });
  it('drops items whose weight has faded away', () => {
    const a = applyInteraction([], milk, 'view', 1, T0);
    expect(summarize(a, T0 + 100 * DAY)).toEqual([]);
  });
});

describe('buy-again: list ticks (2026-12-15)', () => {
  it('records one tick per day, the last 8', () => {
    let a: TasteItem[] = [];
    a = applyInteraction(a, milk, 'tick', 3, T0);
    a = applyInteraction(a, milk, 'tick', 3, T0 + 60_000); // untick + tick again, same day
    expect(a[0].ticks).toEqual([T0]);
    for (let i = 1; i <= 10; i++) a = applyInteraction(a, milk, 'tick', 3, T0 + i * 7 * DAY);
    expect(a[0].ticks).toHaveLength(MAX_TICKS);
    a = applyInteraction(a, milk, 'view', 1, T0 + 71 * DAY);
    expect(a[0].ticks).toHaveLength(MAX_TICKS); // other acts keep them
  });
  it('the usual gap is the median, and needs two ticks', () => {
    expect(cycleOf(undefined, T0)).toBeNull();
    expect(cycleOf([T0], T0)).toBeNull();
    const c = cycleOf([T0, T0 + 6 * DAY, T0 + 13 * DAY, T0 + 30 * DAY], T0 + 33 * DAY)!;
    expect(c.every).toBe(7);
    expect(c.since).toBe(3);
  });
  it('the summary carries every/since only when known', () => {
    let a: TasteItem[] = [];
    a = applyInteraction(a, milk, 'tick', 3, T0);
    a = applyInteraction(a, milk, 'tick', 3, T0 + 7 * DAY);
    a = applyInteraction(a, { productId: 'p-bread', title: 'Ψωμί' }, 'tick', 3, T0 + 7 * DAY);
    const s = summarize(a, T0 + 12 * DAY);
    expect(s.find((x) => x.productId === 'p-milk')).toMatchObject({ every: 7, since: 5 });
    expect(s.find((x) => x.productId === 'p-bread')).not.toHaveProperty('every');
    expect(s.find((x) => x.productId === 'p-bread')).toMatchObject({ since: 5 }); // one tick: when it was bought
  });
});

describe('still in the list on another day: no mistaken tap', () => {
  const list = [{ id: 'o-milk', productId: 'p-milk', checked: false }];
  const once = applyInteraction([], milk, 'list', TASTE_WEIGHTS.list, T0);
  it('the same day it is one act', () => {
    expect(withKept(once, list, T0 + 3600_000)).toEqual(once);
  });
  it('the next day it counts as wanted again, and nothing is stored', () => {
    const [it] = withKept(once, list, T0 + DAY);
    expect(it.days).toHaveLength(2);
    expect(it.score).toBeGreaterThan(once[0].score);
    expect(once[0].days).toHaveLength(1);
  });
  it('not when it was taken out or ticked off, and only once however long it waits', () => {
    expect(withKept(once, [], T0 + DAY)).toEqual(once);
    expect(withKept(once, [{ ...list[0], checked: true }], T0 + DAY)).toEqual(once);
    expect(withKept(once, list, T0 + 9 * DAY)[0].days).toHaveLength(2);
  });
});
