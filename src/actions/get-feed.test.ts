import { beforeEach, describe, expect, it, vi } from 'vitest';

// Next's cache, as the lists need it: one entry per key, kept as text.
const cache = vi.hoisted(() => new Map<string, string>());
vi.mock('next/cache', () => ({
  unstable_cache: (build: (...a: unknown[]) => Promise<unknown>, parts: string[]) => async (...args: unknown[]) => {
    const key = JSON.stringify([parts, args]);
    if (!cache.has(key)) cache.set(key, JSON.stringify(await build(...args)));
    return JSON.parse(cache.get(key)!);
  },
}));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_name: string, _options: unknown, run: () => unknown) => run(),
  captureException: (e: unknown) => { throw e; },
}));

const STORES = ['ab', 'lidl', 'masoutis', 'sklavenitis', 'galaxias'];
const GOODS = [
  ['Γάλα Φρέσκο Πλήρες 1lt', 'Γαλακτοκομικά & Είδη Ψυγείου'], ['Σπαγγέτι No6 500gr', 'Είδη Παντοπωλείου'], ['Ρύζι Καρολίνα 500gr', 'Είδη Παντοπωλείου'],
  ['Μπύρα Lager 500ml', 'Κάβα'], ['Αλεύρι Για Όλες Τις Χρήσεις 1kg', 'Είδη Παντοπωλείου'], ['Γιαούρτι Στραγγιστό 1kg', 'Γαλακτοκομικά & Είδη Ψυγείου'],
];
const db = vi.hoisted(() => ({ asked: [] as string[], offers: [] as Record<string, unknown>[] }));
vi.mock('@/lib/prisma', () => ({
  default: {
    $queryRaw: async (sql: TemplateStringsArray) => {
      const text = sql.join('?');
      db.asked.push(text.replace(/\s+/g, ' ').trim().slice(0, 60));
      if (/count\(distinct "sessionId"\)/.test(text)) return [{ sessions: 0 }];
      if (/ as maker/.test(text)) return db.offers.map((o) => ({ maker: String(o.brand).toUpperCase().replace(/[^A-ZΑ-Ω0-9]/g, ''), n: 8 }));
      if (/from chain_product_mappings/.test(text)) return [...new Set(db.offers.map((o) => o.productId))].map((id) => ({ id, n: 8 }));
      return [];
    },
    // The live offers (lib/offer-file): which stores have any, then theirs.
    $queryRawUnsafe: async (sql: string) => {
      db.asked.push('offers');
      return /AS print/.test(sql) ? [{ store: 'all', print: '1:1' }] : db.offers.map((o) => ({ ...o }));
    },
    discount: {
      findMany: async ({ where }: { where: unknown }) => {
        db.asked.push('cards');
        const ids = new Set(JSON.stringify(where).match(/offer-\d+/g) ?? []);
        return db.offers.filter((o) => ids.has(String(o.id))).map((o) => ({
          ...o, validFrom: new Date(), validUntil: new Date(o.validUntil as number), updatedAt: new Date(), product: { name: o.productName, imageUrl: null, unitInfo: null },
        }));
      },
    },
  },
}));

import { forgetCopies } from '@/lib/shared-list';
import { getFeed, getPopular } from './get-feed';

beforeEach(() => {
  cache.clear();
  forgetCopies();
  db.asked.length = 0;
  const day = 86_400_000;
  // 60 products, each on offer at three of the five stores.
  db.offers = Array.from({ length: 180 }, (_, i) => {
    const product = Math.floor(i / 3);
    const [name, category] = GOODS[product % GOODS.length];
    return {
      id: `offer-${i}`, productId: `product-${product}`, supermarket: STORES[(product + (i % 3)) % STORES.length], brand: `B${product}`,
      productName: `ΜΑΡΚΑ${product} ${name}`, category, browseCat: null, browseSub: null, browseLeaf: null,
      discountedPrice: 2 + ((i * 7) % 11) / 10, originalPrice: 4, discountPercent: 40, baselinePrice: null, impliedPercent: null,
      hotScore: (i * 37) % 101, comparisonCount: 2, isCheapestInCluster: i % 3 === 0, datesFromSource: true, description: null,
      validUntil: Date.now() + (1 + (i % 9)) * day, createdAt: Date.now() - 10 * day,
    };
  });
});

describe('the app home', () => {
  it('needs nothing from the database once the lists are ready, whatever stores the shopper has', async () => {
    const first = await getFeed({ layout: 'v2' });
    const ids = first.sections.map((s) => s.id);
    expect(ids).toContain('popular');
    expect(ids).toContain('essentials');
    expect(db.asked.length).toBeGreaterThan(0);

    db.asked.length = 0;
    expect(await getFeed({ layout: 'v2' })).toEqual(first);
    for (const store of STORES) {
      const { sections } = await getFeed({ layout: 'v2', chains: [store], only: true });
      expect(sections.find((s) => s.id === 'popular')?.rows.length, store).toBeGreaterThan(0);
      for (const s of sections) for (const r of s.rows) expect(r.supermarket).toBe(store);
    }
    expect(db.asked).toEqual([]);
  });

  it('a shopper of one store gets that store\'s rows, however hot the offers of the others are', async () => {
    const day = 86_400_000;
    const offer = (i: number, supermarket: string, more: Record<string, unknown>) => ({
      ...db.offers[0], id: `offer-${i}`, productId: `p-${i}`, supermarket, brand: `B${i}`, productName: `ΜΑΡΚΑ${i} Τυρί 200gr`,
      category: 'Τυριά & Αλλαντικά', comparisonCount: 0, originalPrice: null, discountPercent: null, ...more,
    });
    db.offers = [
      ...Array.from({ length: 300 }, (_, i) => offer(i, 'sklavenitis', { hotScore: 90, validUntil: Date.now() + day })),
      ...Array.from({ length: 10 }, (_, i) => offer(1000 + i, 'ab', { hotScore: 1, validUntil: Date.now() + 20 * day })),
      ...Array.from({ length: 10 }, (_, i) => offer(2000 + i, 'ab', { hotScore: 1, validUntil: Date.now() + 5 * day, category: 'Γαλακτοκομικά & Είδη Ψυγείου', productName: `ΜΑΡΚΑ${2000 + i} Γάλα 1lt` })),
    ];
    const { sections } = await getFeed({ layout: 'v2', chains: ['ab'], only: true });
    // «Τα πιο δημοφιλή» takes two of each aisle, and nothing is shown twice.
    expect(sections.map((s) => [s.id, s.rows.length])).toEqual([['popular', 4], ['ending', 8], ['dept:Τυριά & Αλλαντικά', 8]]);
    for (const s of sections) for (const r of s.rows) expect(r.supermarket).toBe('ab');
  });

  it('a card the list does not hold is read by its id, in its place', async () => {
    const shown = await getPopular({ limit: 60 });
    expect(shown.length).toBeGreaterThan(12);
    expect(db.asked.filter((q) => q === 'cards').length).toBeGreaterThan(1);
    expect(new Set(shown.map((r) => r.id)).size).toBe(shown.length);
  });
});
