import { describe, expect, it } from 'vitest';
import { page, pages } from './__fixtures__/ab-leaflet-pages';
import { leafletLinks, pdfLink, perOf, percentFits, priceFitsSize, printedDates, readPage, sizesOf, troublesOf } from './ab-leaflet.mjs';

type Offer = ReturnType<typeof readPage>['offers'][number];
const short = (o: Offer) => `${o.lines.join(' ')} | ${o.price} ${o.per}`;
const find = (no: number, name: string): Offer => readPage(page(no)).offers.find((o: Offer) => o.lines.join(' ').includes(name))!;

describe('readPage, on real pages of ΑΒ (every price checked by eye)', () => {
  it('reads the counters: by the kilo, with the old price and the percentage', () => {
    const { offers, left } = readPage(page(12));
    expect(left).toEqual([]);
    expect(offers.map(short)).toEqual([
      'Φρέσκια ΒΟΕΙΑ Tomahawk ή Τ-Bone Γαλλίας | 21.95 kilo',
      'Φρέσκο ΚΟΥΝΕΛΙ Ελληνικό | 8.95 kilo',
      'Φρέσκια ΓΑΛΟΠΟΥΛΑ Αμερικάνικης Γεωργικής Σχολής Θεσσαλονίκης | 10.95 kilo',
      'Φρέσκια ΜΟΣΧΑΡΙΣΙΑ ΜΠΡΙΖΟΛΑ έως 12 μηνών Ολλανδίας | 17.95 kilo',
      'Φρέσκο ΒΟΕΙΟ ΜΠΟΥΤΙ Γαλλίας | 14.95 kilo',
      'ΝΙΤΣΙΑΚΟΣ βόειος κιμάς ανάμεικτος 400g | 5.55 one',
      'Φρέσκο ΜΠΙΦΤΕΚΙ ανάμεικτο 150g | 1.55 one',
    ]);
    expect(find(12, 'ΚΟΥΝΕΛΙ')).toMatchObject({ kind: 'offer', oldPrice: 10.65, percent: 15, gift: null });
    expect(find(12, 'Tomahawk').conditions).toEqual(['Σε επιλεγμένα καταστήματα']);
    expect(find(12, 'κιμάς')).toMatchObject({ unitPrice: { value: 13.88, per: 'kilo' }, conditions: [] });
  });

  it('reads 1+1, its own days, and what the offer says about the others', () => {
    expect(find(27, 'NESQUIK')).toMatchObject({
      price: 3.54, per: 'x2', gift: { pay: 1, free: 1 }, percent: null, dates: '14/12-24/12', about: ['1+1 ΔΩΡΟ ΟΛΑ ΠΑΙΔΙΚΑ ΔΗΜΗΤΡΙΑΚΑ NESTLE'],
    });
    expect(find(27, 'NUTELLA')).toMatchObject({ price: 3.68, per: 'one', dates: null });
  });

  it('reads «οι 2 συσκ.» with the price of one beside it, and leaves an ordinary price ordinary', () => {
    expect(find(29, 'ΧΥΛΟΠΙΤΑΚΙ')).toMatchObject({ kind: 'offer', price: 4.4, per: 'x2', percent: 20, single: 2.75 });
    expect(find(29, 'BARILLA')).toMatchObject({ kind: 'plain', price: 1.67 });
    expect(find(23, 'COTTAGE')).toMatchObject({ kind: 'everyday', price: 1.65 }); // blue: «κάθε μέρα χαμηλή τιμή»
  });

  it('gives every name on a shared card its own price', () => {
    const { offers } = readPage(page(27));
    const shared = offers.filter((o: Offer) => o.card.join() === find(27, 'LION').card.join());
    expect(shared.map(short)).toEqual([
      'NESQUIK δημητριακά ολικής σοκολάτα 330g | 3.54 x2',
      'LION Wild δημητριακά ολικής καραμέλα σοκολάτα 410g | 4.98 x2',
      'CHEERIOS δημητριακά ολικής με μέλι 330g | 3.74 x2',
    ]);
  });

  it('reads the wine page: one white sheet over all its cards', () => {
    const { offers, left } = readPage(page(38));
    expect(left).toEqual([]);
    expect(offers).toHaveLength(8);
    expect(offers.every((o: Offer) => o.kind === 'plain')).toBe(true); // points, no lower price
    expect(find(38, 'ΚΤΗΜΑ ΑΛΦΑ')).toMatchObject({ price: 24.1, unitPrice: { value: 32.13, per: 'litre' } });
  });

  it('reports a price whose name is only in a photo, and does not guess it', () => {
    const { offers, left } = readPage(page(4));
    expect(offers.map(short)).toEqual(['ΑΛΤΙΣ ελαιόλαδο κλασικό δοχείο 3lt | 16.69 one', 'ΟΛΥΜΠΟΣ βούτυρο αγελάδος 250g | 2.25 one']);
    expect(left).toHaveLength(3);
    expect(left[0]).toMatchObject({ page: 4, why: 'no name is printed beside the price' });
    expect(find(4, 'ΟΛΥΜΠΟΣ').dates).toBe('14/12-02/01');
  });

  it('leaves the whole card out when prices and names do not pair up', () => {
    const p = page(12);
    const one = find(12, 'ΚΟΥΝΕΛΙ');
    const without = { ...p, runs: p.runs.filter((r) => r.text !== 'Φρέσκο' && r.text !== 'ΚΟΥΝΕΛΙ' && r.text !== 'Ελληνικό') };
    const { offers, left } = readPage(without);
    expect(offers.map(short)).not.toContain(short(one));
    expect(left).toEqual([expect.objectContaining({ price: 8.95, why: '1 price(s) and 0 name(s) on the card' })]);
  });

  it('gives no name the price of the product beside it when a name is a logo and a price a picture', () => {
    const p = page(27);
    const row = readPage(p).offers.filter((o: Offer) => o.card.join() === find(27, 'LION').card.join());
    const inside = (box: number[], r: { box: number[] }) => r.box[0] >= box[0] - 1 && r.box[1] >= box[1] - 1 && r.box[2] <= box[2] + 1 && r.box[3] <= box[3] + 1;
    // Gone: the price of NESQUIK and the name of CHEERIOS. Two names, two prices, none of a pair.
    const without = { ...p, runs: p.runs.filter((r) => !inside(row[0].priceBox, r) && !inside(row[2].nameBox, r)) };
    const { offers, left } = readPage(without);
    expect(offers.filter((o: Offer) => /NESQUIK|LION/.test(o.lines.join()))).toEqual([]);
    expect(left.map((l) => [l.price, l.why])).toEqual(expect.arrayContaining([[4.98, 'a price stands beside another name'], [3.74, 'a price stands beside another name']]));
  });
});

describe('the leaflet proves its own prices', () => {
  const offer = (lines: string[], price: number, value: number, per = 'kilo', packs = 'one') => ({ lines, price, per: packs, unitPrice: { value, per } });

  it('price ÷ size is the price per kilo it prints', () => {
    expect(priceFitsSize(offer(['ΟΛΥΜΠΟΣ', 'βούτυρο 250g'], 2.25, 9))).toBe(true);
    expect(priceFitsSize(offer(['ΟΛΥΜΠΟΣ', 'βούτυρο 250g'], 2.52, 9))).toBe(false); // digits the wrong way round
    expect(priceFitsSize(offer(['ΧΥΛΟΠΙΤΑΚΙ', '500g'], 4.4, 4.4, 'kilo', 'x2'))).toBe(true); // the two together
    expect(priceFitsSize(offer(['MAGGI', '12 τεμάχια 120g'], 1.55, 12.92))).toBe(true);
    expect(priceFitsSize(offer(['ΚΟΥΝΕΛΙ'], 8.95, 8.95))).toBeNull(); // no size to check
    expect(priceFitsSize({ lines: ['x 100g'], price: 1, per: 'one', unitPrice: null })).toBeNull();
  });

  it('a tin priced by its drained weight still fits', () => {
    expect(priceFitsSize(offer(['μανιτάρια 400g', 'στραγ. βάρος 230g'], 1.15, 5))).toBe(true);
  });

  it('the printed percentage fits the two prices', () => {
    expect(percentFits({ price: 8.95, oldPrice: 10.65, percent: 15 })).toBe(true);
    expect(percentFits({ price: 1.55, oldPrice: 1.93, percent: 15 })).toBe(false); // ΑΒ's own slip on p. 12
    expect(percentFits({ price: 1.55, oldPrice: null, percent: 15 })).toBeNull();
  });

  it('knows sizes, and what a price buys', () => {
    expect(sizesOf('τόνος 2x104 gr')).toEqual([{ kind: 'kilo', amount: 0.208 }]);
    expect(sizesOf('χαρτί 8 ρολά 1,248kg')).toEqual([{ kind: 'kilo', amount: 1.248 }, { kind: 'one', amount: 8 }]);
    expect(['το κιλό', 'η συσκ.', 'οι 2 συσκ.', 'τα 3 τεμ.', 'το λίτρο', 'το m²', 'από'].map(perOf)).toEqual(['kilo', 'one', 'x2', 'x3', 'litre', 'metre', null]);
  });

  it('reads its days only when they stand alone on a line', () => {
    expect(printedDates('Από Δευτέρα 14/12 έως Πέμπτη 24/12')).toBe('14/12-24/12');
    expect(printedDates('ισχύει από Δευτέρα 14/12 έως Πέμπτη 24/12 σε όλα')).toBeNull();
  });
});

describe('troublesOf: a leaflet that was not really read is not used', () => {
  const read = pages.map(readPage);
  const good = { pages, offers: read.flatMap((r) => r.offers), left: read.flatMap((r) => r.left), dates: '14/12-02/01' };

  it('has nothing against a good one', () => {
    expect(troublesOf(good)).toEqual([]);
  });

  it('stops one without dates, words, offers or right prices', () => {
    expect(troublesOf({ ...good, dates: null })).toEqual(['no dates on the cover']);
    expect(troublesOf({ ...good, pages: pages.map((p) => ({ ...p, runs: [] })) })).toEqual(['6 of 6 pages have no words']);
    expect(troublesOf({ ...good, offers: [], left: [] })).toContain('only 0 offers');
    const wrong = good.offers.map((o: Offer) => ({ ...o, price: o.price * 1.2 }));
    expect(troublesOf({ ...good, offers: wrong }).join()).toMatch(/do not agree with the price per kilo/);
    const unread = Array.from({ length: 10 }, () => ({ page: 1, price: 1, why: 'no name' }));
    expect(troublesOf({ ...good, left: unread }).join()).toMatch(/could not be read/);
  });

  it('stops one whose boxes changed colour', () => {
    const blue = pages.map((p) => ({ ...p, shapes: p.shapes.map((s) => (s.color === '237,29,36' ? { ...s, color: '10,20,30' } : s)) }));
    const again = blue.map(readPage);
    const troubles = troublesOf({ ...good, pages: blue, offers: again.flatMap((r) => r.offers), left: again.flatMap((r) => r.left) });
    expect(troubles).toContain('only 0 offers');
  });

  it('stops one that prints the cents of some pages in a new way, instead of ending their offers', () => {
    const apart = pages.map((p) => (p.no === 12 || p.no === 29 ? { ...p, runs: p.runs.flatMap((r) => (/^CFDin/.test(r.font) && /^\d{2}€$/.test(r.text) ? [{ ...r, text: r.text.slice(0, 2) }, { ...r, text: '€' }] : [r])) } : p));
    const again = apart.map(readPage);
    expect(again.flatMap((r) => r.left).filter((l) => l.why === 'a price that was not understood').length).toBeGreaterThan(8);
    expect(troublesOf({ ...good, pages: apart, offers: again.flatMap((r) => r.offers), left: again.flatMap((r) => r.left) }).join()).toMatch(/could not be read/);
  });
});

describe('where the leaflets are', () => {
  it('finds the leaflets in the page of ab.gr, once each', () => {
    const data = { props: { parts: { a1: { link: 'https://view.publitas.com/ab/fylladio-trofima/' }, b2: { x: [{ link: 'https://view.publitas.com/ab/fylladio-mi-trofima/page/1' }] }, c3: { link: 'https://www.ab.gr/offers' }, d4: { link: 'https://view.publitas.com/ab/fylladio-trofima/' } } } };
    expect(leafletLinks(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`)).toEqual([
      'https://view.publitas.com/ab/fylladio-trofima/', 'https://view.publitas.com/ab/fylladio-mi-trofima/page/1',
    ]);
    expect(leafletLinks('<html>Access denied</html>')).toEqual([]);
  });

  it('finds the PDF behind the viewer', () => {
    expect(pdfLink('{"downloadPdfUrl":"https://view.publitas.com/1/2/pdfs/abc.pdf?response-content-disposition=attachment&amp;v=2"}')).toBe('https://view.publitas.com/1/2/pdfs/abc.pdf?response-content-disposition=attachment&v=2');
    expect(pdfLink('<html></html>')).toBeNull();
  });
});
