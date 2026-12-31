import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askTheirPages, offTheList } from './off-the-list.mjs';

type Row = Record<string, unknown>;
const DAY = 864e5;
const NOW = new Date('2026-12-31T03:00:00Z');
const row = (code: string, extra: Row = {}) => ({
  id: `id-${code}`, code, name: `Είδος ${code}`, price: 2, originalPrice: 3, description: 'SUPER ΤΙΜΗ · Το κιλό', offerType: 'strikethrough', category: 'Τυριά',
  imageUrl: `/i/${code}.jpg`, validFrom: new Date(+NOW - DAY), validUntil: new Date(+NOW + 7 * DAY), dated: false, live: true, ...extra,
});
/** A page that says: this item, this price, some left or none. `null` = on offer no more. */
const says = (code: string, item: Row | null, soldOut = true) => ({ code, soldOut, item });
const ask = (rows: Row[], pages: Record<string, unknown>, more: Row = {}) => {
  const asked: string[] = [];
  return askTheirPages(rows, {
    addressOf: (code: string) => (code in pages ? `/p/${code}` : null),
    getPage: async (address: string) => { const code = address.slice(3); asked.push(code); const p = pages[code]; if (p instanceof Error) throw p; return p === null ? null : 'html'; },
    read: (_html: string, r: { code: string }) => pages[r.code],
    log: () => {},
    ...more,
  }).then((r: { items: Row[]; warnings: string[] }) => ({ ...r, asked, codes: r.items.map((i) => i.chainItemcode) }));
};

describe('an offer whose item left the lists is asked for on the item\'s own page', () => {
  it('still on offer: it goes on with the price of today, and says that the e-shop has none left', async () => {
    const r = await ask([row('1')], { 1: says('1', { price: 1.8, originalPrice: 3 }) });
    expect(r.items).toEqual([{
      name: 'Είδος 1', price: 1.8, originalPrice: 3, chainItemcode: '1', barcode: null, category: 'Τυριά', imageUrl: '/i/1.jpg',
      description: 'Εξαντλημένο online · SUPER ΤΙΜΗ · Το κιλό', offerType: 'strikethrough', validFrom: undefined, validUntil: undefined,
    }]);
    expect(r.warnings).toEqual([]);
  });

  it('a few left: nothing is said, and what was said yesterday goes', async () => {
    const r = await ask([row('1', { description: 'Εξαντλημένο online · Το κιλό' })], { 1: says('1', { price: 2 }, false) });
    expect(r.items[0].description).toBe('Το κιλό');
  });

  it('the days are the store\'s own: ours when it gave them, the page\'s before those, else none', async () => {
    const days = { validFrom: '2026-12-14T00:00:00.000Z', validUntil: '2027-01-07T21:59:59.000Z' };
    const r = await ask([row('1', { dated: true }), row('2', { dated: true })], { 1: says('1', { price: 2 }), 2: says('2', { price: 2, ...days }) });
    expect(r.items[0]).toMatchObject({ validFrom: '2026-12-30T03:00:00.000Z', validUntil: '2027-01-07T03:00:00.000Z' });
    expect(r.items[1]).toMatchObject(days);
  });

  it.each([
    ['the page has no offer any more', says('1', null)],
    ['there is no such page any more', null],
    ['another item stands at that address', says('2', { price: 2 })],
    ['only the e-shop sold it, and it has none left', says('1', { price: 2, description: 'Μόνο online · 1+1 Δώρο' })],
  ])('it ends when %s', async (_why, page) => {
    const r = await ask([row('1')], { 1: page });
    expect([r.asked, r.items, r.warnings]).toEqual([['1'], [], []]);
  });

  it('an item whose page we never knew is not guessed', async () => {
    const r = await ask([row('1'), row('2')], { 2: says('2', { price: 2 }) });
    expect([r.asked, r.codes]).toEqual([['2'], ['2']]);
  });

  it('a page that does not open costs that one offer; three in a row and we stop asking', async () => {
    const down = new Error('HTTP 503');
    const ok = (c: string) => says(c, { price: 2 });
    const one = await ask(['1', '2', '3'].map((c) => row(c)), { 1: ok('1'), 2: down, 3: ok('3') });
    expect(one.codes).toEqual(['1', '3']);
    expect(one.warnings).toHaveLength(1);
    const all = await ask(['1', '2', '3', '4', '5'].map((c) => row(c)), { 1: ok('1'), 2: down, 3: down, 4: down, 5: ok('5') });
    expect([all.asked, all.codes]).toEqual([['1', '2', '3', '4'], ['1']]);
    expect(all.warnings[0]).toMatch(/^4 offers/);
  });

  it('never more pages than allowed, with a pause before each but the first', async () => {
    let waited = 0;
    const r = await ask(['1', '2', '3'].map((c) => row(c)), { 1: says('1', { price: 2 }), 2: says('2', { price: 2 }), 3: says('3', { price: 2 }) }, { maxPages: 2, wait: async () => { waited++; } });
    expect([r.asked, waited, r.warnings.length]).toEqual([['1', '2'], 1, 1]);
  });
});

describe('which offers left the list', () => {
  const query = vi.fn();
  beforeEach(() => query.mockReset().mockResolvedValue([row('1'), row('2'), row('3')]));
  it('those the store lists nowhere now, of this store and this feed only', async () => {
    const rows = await offTheList({ $queryRaw: query }, { chain: 'mymarket', source: 'web', listed: ['2'], now: NOW });
    expect(rows.map((r: { code: string }) => r.code)).toEqual(['1', '3']);
    expect(query.mock.calls[0].slice(1)).toEqual(['mymarket', 'web', NOW]);
  });
});
