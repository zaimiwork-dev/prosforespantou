import { describe, expect, it } from 'vitest';
import { page, pages } from './__fixtures__/galaxias-leaflet-pages';
import { holdsOf, proofOf, readPage, troublesOf } from './galaxias-leaflet.mjs';
import { picturesOf } from './galaxias-photos.mjs';

const read = pages.map(readPage);
const offers = read.flatMap((r) => r.offers);
const left = read.flatMap((r) => r.left);
const at = (no: number, price: number) => offers.find((o) => o.page === no && o.price === price)!;

describe('readPage', () => {
  it('gives every price of the drinks page the name that stands under it', () => {
    const { offers: drinks, left: none } = readPage(page(26));
    expect(none).toEqual([]);
    expect(Object.fromEntries(drinks.map((o) => [`${o.price} ${o.maker}`, o.printed.join(' ')]))).toMatchObject({
      '2.18 EL SABOR': 'EL SABOR cheese dip 300γρ.', '1.47 VIVA': 'VIVA fresh φυσικός χυμός μήλο 1 λίτρο',
      '5.58 ΛΗΜΝΟΣ': 'ΛΗΜΝΟΣ λευκός ξηρός οίνος Π.Ο.Π. 750ml', '7.45 ΛΗΜΝΙΟ': 'ΛΗΜΝΙΟ ερυθρός ξηρός οίνος Π.Ο.Π. 750ml',
      '7.94 PILS HELLAS': 'PILS HELLAS μπύρα κουτί 330ml 9+3 ΔΏΡΟ (Δεμένη προσφορά)',
    });
  });
  it('reads the old price and both prices per kilo', () => {
    expect(at(2, 3.78)).toMatchObject({ oldPrice: 4.72, unitPrice: { per: 'kilo', value: 3.78, before: 4.72 }, proof: { fits: true } });
    expect(at(2, 4.49)).toMatchObject({ oldPrice: null, maker: 'MIMIKOS', proof: { kilo: true, fits: true } });
  });
  it('knows a set, a range on a card, and what only some shops have', () => {
    expect(at(26, 1.75)).toMatchObject({ set: true, proof: { pieces: 2, fits: true } });
    expect(at(2, 2.76).range).toBe(true);
    expect(at(2, 7.9).someShops).toBe(true);
    expect(at(2, 2.21)).toMatchObject({ set: false, range: false, someShops: false });
  });
  it('a price whose name is drawn, not written, stays without one', () => {
    expect(left.filter((l) => l.page === 11).map((l) => l.price).sort()).toEqual([1.22, 1.67, 1.87, 2.46]);
  });
  it('a name nothing proves is not taken from the neighbour', () => {
    expect(left.filter((l) => l.page === 37).map((l) => [l.price, l.why])).toEqual([7.93, 7.97].map((price) => [price, 'the name may belong to another price']));
  });
});

describe('proofOf', () => {
  const prove = (text: string, price: number, value: number, per = 'kilo') => proofOf({ lines: [text], price, unitPrice: { per, value, before: null }, set: false });
  it('finds which of several sizes was priced', () => {
    expect(prove('M&M’S κουφετάκια 45/115/125/128γρ.', 0.9, 20)).toMatchObject({ fits: true, size: { amount: 0.045 } });
    expect(prove('φαρίνα 500γρ. ή οικογενειακή συσκευασία 3x500γρ.', 0.86, 1.72)).toMatchObject({ fits: true, size: { amount: 0.5 } });
  });
  it('says so when the price per kilo is another one', () => {
    expect(prove('ΦΑΣΤ μαργαρίνη 225γρ.', 1.12, 4.48).fits).toBe(false);
  });
  it('holdsOf reads «330+70ml» as one bottle', () => {
    expect(holdsOf('Σαμπουάν 330+70ml')[0]).toMatchObject({ kind: 'litre', amount: 0.4 });
  });
});

describe('troublesOf', () => {
  const days = { from: '2026-12-14', to: '2026-12-31' };
  it('has nothing against a leaflet that was read', () => {
    expect(troublesOf({ pages, offers, left, days })).toEqual([]);
  });
  it('refuses one without its days, without words, or with hardly any name', () => {
    expect(troublesOf({ pages, offers, left, days: null })[0]).toMatch(/days/);
    expect(troublesOf({ pages: pages.map((p) => ({ ...p, runs: [] })), offers: [], left: [], days }).join()).toMatch(/no words/);
    expect(troublesOf({ pages, offers: offers.slice(0, 3), left: Array.from({ length: 9 }, () => left.find((l) => /no name/.test(l.why))!), days }).join()).toMatch(/no written name/);
  });
});

describe('picturesOf', () => {
  const photos = (no: number) => {
    const p = page(no); const r = readPage(p); const all = [...r.offers, ...r.left];
    const own = picturesOf(p, all, p.marks.map((mark) => ({ mark })));
    return (price: number) => own.get(all.find((o) => o.price === price)!);
  };
  it('right of the price on the pages of many makers', () => {
    const of = photos(26);
    expect([of(7), of(3.55), of(4.35), of(1.47)]).toEqual([[3], [4], [9], [13]]);
  });
  it('left of the price on a page of one maker', () => {
    const of = photos(37); // Pantene is not Head & Shoulders, Fairy is not Swiffer
    expect([of(1.92), of(3.86), of(3.47)]).toEqual([[6], [4], [5]]);
  });
  it('a badge that stands on two products belongs to none', () => {
    const p = page(11); const r = readPage(p); const all = [...r.offers, ...r.left];
    const badge = p.marks.find((m, i) => p.marks.indexOf(m) !== i)!;
    const used = [...picturesOf(p, all, p.marks.map((mark) => ({ mark }))).values()].flat().map((no) => p.marks[no]);
    expect(badge).toBeTruthy();
    expect(used).not.toContain(badge);
  });
  it('a row that begins and ends with a price gives none', () => {
    const at = (x: number) => ({ priceBox: [x, 100, x + 60, 150] });
    const two = [at(20), at(220)];
    expect(picturesOf({ width: 600, height: 800, images: [{ box: [100, 100, 200, 200] }] }, two).size).toBe(0);
  });
});
