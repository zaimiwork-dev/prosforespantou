import { describe, expect, it } from 'vitest';
import { findLeaving, moveItems } from './item-homes.mjs';

type Row = Record<string, unknown>;
const CHICKEN = '11111111-1111-4111-8111-111111111111';
const LENTIL = '22222222-2222-4222-8222-222222222222';

// Answers by what each question is about; remembers what was asked.
function fake({ products = [], barcodes = [], links = [], homes = [], others = [] }: { products?: Row[]; barcodes?: Row[]; links?: Row[]; homes?: Row[]; others?: string[] }) {
  const asked: string[] = [];
  return {
    asked,
    $queryRawUnsafe: async (sql: string, ...args: unknown[]) => {
      if (/FROM products/.test(sql)) { asked.push('products'); return products; }
      if (/SELECT DISTINCT product_id/.test(sql)) { asked.push('others'); return others.map((id) => ({ id })); }
      if (/FROM chain_product_mappings/.test(sql)) { asked.push('homes'); return homes; }
      asked.push(/JOIN unnest/.test(sql) ? 'their barcodes' : 'own barcodes');
      const chain = /JOIN unnest/.test(sql) ? null : args[0];
      return barcodes.filter((b) => (chain ? b.chain === chain : b.chain !== 'mymarket'));
    },
    comparisonVerdict: { findMany: async () => { asked.push('links'); return links; } },
  };
}
const lentil = { id: LENTIL, name: 'KNORR Ζωμός Λαχανικών 12 Κύβοι 120g', unitInfo: null, barcodes: ['8714100123454'] };
const mapping = (code: string, productId: string, matchedVia: string, itemName: string) => ({ chainItemcode: code, productId, matchedVia, itemName });
const run = [{ chainItemcode: '7', name: 'Knorr Ζωμός Κότας 12 Κύβοι 120gr' }];

describe('findLeaving', () => {
  it('an item whose name says another product leaves it', async () => {
    const db = fake({ products: [lentil] });
    const found = await findLeaving(db, 'mymarket', run, [mapping('7', LENTIL, 'cache', 'παλιό όνομα')]);
    expect(found).toEqual([expect.objectContaining({ code: '7', productId: LENTIL, name: run[0].name })]);
  });

  it('only name guesses of items the store lists tonight are read', async () => {
    const db = fake({ products: [lentil] });
    expect(await findLeaving(db, 'mymarket', run, [mapping('7', LENTIL, 'catalog', ''), mapping('8', LENTIL, 'cache', 'Άλλο')])).toEqual([]);
    expect(db.asked).toEqual([]);
  });

  it('its own barcode on that product keeps it there, from tonight or from before', async () => {
    const guess = [mapping('7', LENTIL, 'cache', '')];
    const before = fake({ products: [lentil], barcodes: [{ chain: 'mymarket', code: '7', barcode: '8714100123454' }] });
    expect(await findLeaving(before, 'mymarket', run, guess)).toEqual([]);
    expect(before.asked).not.toContain('links'); // nothing left to ask about
    expect(await findLeaving(fake({ products: [lentil] }), 'mymarket', [{ ...run[0], barcode: '8714100123454' }], guess)).toEqual([]);
  });

  it('a link to an item that belongs there keeps it, one to an item that does not leaves it free', async () => {
    const links = [{ chainA: 'mymarket', codeA: '7', chainB: 'ab', codeB: '99', verdict: 'same' }];
    const guess = [mapping('7', LENTIL, 'cache', '')];
    const there = [{ chain: 'ab', code: '99', productId: LENTIL }];
    expect(await findLeaving(fake({ products: [lentil], links, homes: there }), 'mymarket', run, guess)).toEqual([]);
    const proven = [{ chain: 'ab', code: '99', barcode: '8714100123454' }];
    expect(await findLeaving(fake({ products: [lentil], links, barcodes: proven }), 'mymarket', run, guess)).toEqual([]);
    const elsewhere = [{ chain: 'ab', code: '99', productId: CHICKEN }];
    expect(await findLeaving(fake({ products: [lentil], links, homes: elsewhere }), 'mymarket', run, guess)).toHaveLength(1);
  });
});

describe('a tie by a number the store hands out itself', () => {
  const POTATOES = '33333333-3333-4333-8333-333333333333';
  const potatoes = { id: POTATOES, name: 'Πατάτες Κύπρου Συσκευασμένες Ποιότητα Α΄', unitInfo: null, barcodes: [] };
  const cheese = [{ chainItemcode: '2101187000000', barcode: '2101187000000', name: 'MAMAS ΝΗΣΤΙΣΙΜΟ PREMIUM' }];
  const tie = [mapping('2101187000000', POTATOES, 'barcode', '')];

  it('is a guess when another store stands on the product: the vegan cheese leaves the potatoes', async () => {
    expect(await findLeaving(fake({ products: [potatoes], others: [POTATOES] }), 'galaxias', cheese, tie)).toHaveLength(1);
    const same = [{ ...cheese[0], name: 'Πατάτες Κύπρου Συσκευασμένες Ποιότητα Α' }];
    expect(await findLeaving(fake({ products: [potatoes], others: [POTATOES] }), 'galaxias', same, tie)).toEqual([]);
  });

  it('stays unread alone on its product, and a universal barcode is never asked about', async () => {
    const alone = fake({ products: [potatoes] });
    expect(await findLeaving(alone, 'galaxias', cheese, tie)).toEqual([]);
    expect(alone.asked).toEqual(['others']);
    const proven = fake({ products: [lentil] });
    expect(await findLeaving(proven, 'galaxias', [{ chainItemcode: '7', barcode: '8714100123454', name: 'Άλλο' }], [mapping('7', LENTIL, 'barcode', '')])).toEqual([]);
    expect(proven.asked).toEqual([]);
  });
});

describe('moveItems', () => {
  it('moves history, offers, watchers and saved names of that item only, in one transaction', async () => {
    const sent: { sql: string; args: unknown[] }[] = [];
    let transactions = 0;
    const db = {
      $executeRawUnsafe: (sql: string, ...args: unknown[]) => { sent.push({ sql, args }); return Promise.resolve(sent.length); },
      $transaction: async (ops: Promise<number>[]) => { transactions++; return Promise.all(ops); },
    };
    expect(await moveItems(db, 'mymarket', [{ code: '7', name: 'Κότας', from: LENTIL, to: CHICKEN }])).toEqual({ readings: 1, offers: 2 });
    expect(transactions).toBe(1);
    expect(sent.map((s) => /UPDATE (\w+)/.exec(s.sql)?.[1])).toEqual(['price_snapshots', 'discounts', 'product_watches', 'match_cache']);
    for (const s of sent) {
      expect(s.args.slice(0, 4)).toEqual(['mymarket', ['7'], [LENTIL], [CHICKEN]]);
      expect(s.sql).not.toMatch(/updated_at/); // «ελέγχθηκε …» is the importer's
      expect(s.sql).toMatch(/\$1/); // never another store
    }
  });

  it('a step too slow for one transaction is done again as two halves, any other failure is not', async () => {
    const moves = ['1', '2', '3', '4', '5'].map((code) => ({ code, name: code, from: LENTIL, to: CHICKEN }));
    const done: string[][] = [];
    let error = 'A commit cannot be executed on an expired transaction.';
    let codes: string[] = [];
    let transactions = 0;
    const db = {
      $executeRawUnsafe: (_sql: string, ...args: unknown[]) => { codes = args[1] as string[]; return Promise.resolve(1); },
      $transaction: async (ops: Promise<number>[]) => {
        transactions++;
        if (codes.length > 2) throw new Error(error);
        done.push(codes);
        return Promise.all(ops);
      },
    };
    expect(await moveItems(db, 'mymarket', moves)).toEqual({ readings: 3, offers: 3 });
    expect(done).toEqual([['1', '2'], ['3'], ['4', '5']]);
    transactions = 0;
    error = 'permission denied';
    await expect(moveItems(db, 'mymarket', moves)).rejects.toThrow('permission denied');
    expect(transactions).toBe(1);
  });

  it('nothing to move asks nothing', async () => {
    expect(await moveItems({}, 'ab', [])).toEqual({ readings: 0, offers: 0 });
  });
});
