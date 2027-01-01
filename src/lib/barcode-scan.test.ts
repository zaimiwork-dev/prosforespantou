import { describe, expect, it } from 'vitest';
import { pickScanned, scanPairKey, sidesOf, trustedCarriers, type Candidate } from './barcode-scan.ts';
import type { PricePoint } from './watch-alerts.ts';

const at = (chain: string, price: number, more: Partial<PricePoint> = {}): PricePoint => ({ chain, price, kind: 'shelf', ...more });
const offer = (chain: string, price: number, id: string) => at(chain, price, { kind: 'offer', offerId: id });
const item = (chain: string, code: string, productId: string, prices: PricePoint[], carries = false): Candidate => ({
  carries,
  item: { chain, code, productId, name: `${chain} ${code}`, imageUrl: null, brand: null, unitInfo: null },
  prices,
});
const pages = (found: ReturnType<typeof pickScanned>) => found.map((f) => `${f.item.chain}#${f.item.code}`);

describe('pickScanned', () => {
  it('one product: the page that compares the most stores, the cheapest store among equals', () => {
    const three = [at('masoutis', 1.8, { code: 'm1' }), at('ab', 2), at('mymarket', 2.1, { code: 'y1' })];
    expect(pages(pickScanned([
      item('ab', 'a1', 'P', three, true),
      item('masoutis', 'm1', 'P', three),
      item('sklavenitis', 's1', 'P', [at('sklavenitis', 1.5)]),
    ], ['P']))).toEqual(['masoutis#m1']);
  });

  it('an item its store no longer sells never stands for the product', () => {
    expect(pages(pickScanned([
      item('ab', 'old', 'P', [at('masoutis', 1.8), at('mymarket', 2.1)], true), // two stores, not its own
      item('masoutis', 'm1', 'P', [at('masoutis', 1.8)]),
    ], ['P']))).toEqual(['masoutis#m1']);
  });

  it('a product nobody sells today is still recognised', () => {
    const found = pickScanned([item('ab', 'a1', 'P', [], true)], ['P']);
    expect(pages(found)).toEqual(['ab#a1']);
    expect(found[0].prices).toEqual([]);
  });

  it('two records of one product that the links already compare give one answer', () => {
    const rows = [offer('mymarket', 1.5, 'o1'), at('ab', 2, { code: 'a1' })];
    expect(pages(pickScanned([
      item('ab', 'a1', 'P', rows, true),
      item('mymarket', 'y1', 'Q', rows, true),
    ], ['P']))).toHaveLength(1);
  });

  it('stores that disagree about the number: both, the main record first', () => {
    expect(pages(pickScanned([
      item('galaxias', 'g1', 'Q', [at('galaxias', 9)], true),
      item('ab', 'a1', 'P', [at('ab', 2)], true),
    ], ['P']))).toEqual(['ab#a1', 'galaxias#g1']);
  });

  it('a record without a price today adds nothing to one that has', () => {
    expect(pages(pickScanned([
      item('ab', 'a1', 'P', [], true),
      item('masoutis', 'm1', 'Q', [at('masoutis', 3)], true),
    ], ['P']))).toEqual(['masoutis#m1']);
  });

  it('never more than three', () => {
    const many = ['A', 'B', 'C', 'D', 'E'].map((p, i) => item('ab', `a${i}`, p, [at('ab', i + 1)], true));
    expect(pickScanned(many, [])).toHaveLength(3);
  });
});

describe('trustedCarriers', () => {
  const row = (code: string, barcode: string) => ({ chain: 'mymarket', chainItemcode: code, barcode });
  it('the items a store gives the number, whatever zeros it writes', () => {
    expect(trustedCarriers([row('1', '54492387'), row('1', '0000054492387'), row('2', '5201054017432')], ['54492387', '0000054492387']))
      .toEqual([{ chain: 'mymarket', chainItemcode: '1' }]);
  });
  it('an item with more barcodes than any real one has names nothing', () => {
    const many = Array.from({ length: 41 }, (_, i) => row('38531', String(5201000000000 + i)));
    expect(trustedCarriers([...many, row('7', '5201000000003')], ['5201000000003'])).toEqual([{ chain: 'mymarket', chainItemcode: '7' }]);
  });
});

describe('one record that holds two products', () => {
  const zen = { chain: 'galaxias', chainItemcode: '8002030116555' };
  const lemon = { chain: 'mymarket', chainItemcode: '127687' };
  const other = { chain: 'ab', chainItemcode: '7118683' };
  const said = (...rows: [typeof zen, typeof zen, string][]) => new Map(rows.map(([a, b, v]) => [scanPairKey(a, b), v]));
  const sides = (...args: Parameters<typeof sidesOf>) => Object.fromEntries(sidesOf(...args));

  it('the sibling on the same record does not answer for the number', () => {
    expect(sides([zen], [lemon, other], said([lemon, zen, 'different'], [zen, other, 'same']))).toEqual({ 'galaxias#8002030116555': 0, 'ab#7118683': 0 });
  });

  it('an item nobody judged stays', () => {
    expect(sides([zen], [lemon], new Map())).toEqual({ 'galaxias#8002030116555': 0, 'mymarket#127687': 0 });
  });

  it('stores that give the number to two different items: each with its own', () => {
    expect(sides([zen, other], [lemon], said([zen, other, 'different'], [zen, lemon, 'different'], [other, lemon, 'same'])))
      .toEqual({ 'galaxias#8002030116555': 0, 'ab#7118683': 1, 'mymarket#127687': 1 });
  });

  it('no barcode says anything about the items: all stay', () => {
    expect(sides([], [lemon, other], new Map())).toEqual({ 'mymarket#127687': 0, 'ab#7118683': 0 });
  });

  it('both are shown, the one with no other number first', () => {
    const found = pickScanned([
      { ...item('ab', 'pistachio', 'P', [at('ab', 2), at('marketin', 2.1)], true), side: 1 },
      { ...item('galaxias', 'strawberry', 'P', [at('galaxias', 2.5)], true), side: 0, only: true },
    ], ['P']);
    expect(pages(found)).toEqual(['galaxias#strawberry', 'ab#pistachio']);
  });
});
