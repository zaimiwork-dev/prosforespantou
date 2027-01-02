import { describe, expect, it, vi } from 'vitest';
import type { LiveOffer } from './live-offers';
import { offerFile, openOffers, openToUpdate, printOf, readChanges, readOffers, readPrints, sealOffers } from './offer-file';
import { seal, unseal } from './sealed-file';

const offer = (id: string, more: Partial<LiveOffer> = {}): LiveOffer => ({
  id, productId: null, supermarket: 'ab', productName: 'Φέτα ΠΟΠ «Δωδώνη»\n400g', category: 'Γαλακτοκομικά', browseCat: null, browseSub: null, browseLeaf: null,
  discountedPrice: 4.35, originalPrice: 5.8, discountPercent: 25, baselinePrice: null, impliedPercent: null, hotScore: 12.345678901234567, comparisonCount: 3,
  isCheapestInCluster: false, datesFromSource: true, validUntil: 1_798_927_199_999.123, createdAt: 1, description: null, brand: 'ΔΩΔΩΝΗ', ...more,
});
const ROWS = [offer('a'), offer('b', { productName: '', originalPrice: null })];
const MARKS = ['-9223372036854775808', '9223372036854775000'];
const FILE = sealOffers('ab', ROWS.map((o, i) => ({ ...o, mark: MARKS[i] })), 'key');
const PRINT = '2:-808';

describe('offer file', () => {
  it('comes back exactly as it went in', () => {
    expect(printOf(MARKS)).toBe(PRINT);
    expect(openOffers('ab', PRINT, FILE, 'key')).toEqual(ROWS);
    expect(openToUpdate('ab', FILE, 'key')).toEqual({ print: PRINT, offers: ROWS.map((o, i) => ({ ...o, mark: MARKS[i] })) });
  });

  it('counts only for the very offers the database has now', () => {
    expect(openOffers('ab', '2:-807', FILE, 'key')).toBeNull();
  });

  it('a file without our key, of another store, or changed by one bit does not open', () => {
    expect(() => openOffers('ab', PRINT, FILE, 'another')).toThrow();
    expect(() => openOffers('lidl', PRINT, FILE, 'key')).toThrow();
    for (const at of [0, 20, FILE.length - 1]) {
      const changed = Buffer.from(FILE);
      changed[at] ^= 1;
      expect(() => openOffers('ab', PRINT, changed, 'key')).toThrow();
    }
    expect(() => openOffers('ab', PRINT, Buffer.from('<html>'), 'key')).toThrow();
    expect(() => unseal(seal('x', 'key', 'search-index'), 'key', 'offers:ab')).toThrow();
  });

  it('only a proper store name becomes an address', () => {
    expect(offerFile('mymarket')).toBe('offers/v1/mymarket.bin');
    for (const odd of ['', '../x', 'AB', 'a', 'ab/../../photos']) expect(offerFile(odd)).toBeNull();
  });

  it('the print covers every column a list gets, and the stores go as a value', async () => {
    const ask = vi.fn(async (sql: string, ...values: unknown[]) => (void values, /AS print/.test(sql) ? [{ store: 'ab', print: '2:77' }] : []));
    const db = { $queryRawUnsafe: ask } as never;
    expect(await readPrints(db)).toEqual(new Map([['ab', '2:77']]));
    await readOffers(db, ['ab', "x'; drop table discounts; --"]);
    await readChanges(db, ['ab'], ['5']);
    const [[print], [rows, stores], [added, , known], [gone]] = ask.mock.calls;
    for (const name of Object.keys(offer('a'))) {
      const column = new RegExp(`([\\w.:]+|\\([^"]*?\\)::float8) AS "${name}"`).exec(rows as string)![1];
      for (const question of [print, added, gone]) expect(question).toContain(column);
    }
    expect(known).toEqual(['5']);
    expect(rows).not.toContain('drop table');
    expect(stores).toEqual(['ab', "x'; drop table discounts; --"]);
  });
});
