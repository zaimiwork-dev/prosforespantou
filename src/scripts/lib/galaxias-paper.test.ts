import { describe, expect, it } from 'vitest';
import { page } from './__fixtures__/galaxias-leaflet-pages';
import { readPage } from './galaxias-leaflet.mjs';
import { coverDays, leafletsOf, nameOf, oldPriceOf, ownDays, OWN_CODE, priceOfOne, shopName, toItems, toShelve } from './galaxias-paper.mjs';
import { indexShop } from './paper-online.mjs';

const leaflet = { id: '18', from: '2026-12-14', to: '2026-12-31' };
const rest = Array.from({ length: 200 }, (_, i) => ({ code: `x${i}`, name: `Μάρκα${i} ${['τυρί', 'σοκολάτα', 'καφές', 'μπύρα', 'οίνος'][i % 5]} ${50 + i}γρ.`, prices: [i / 10 + 40], now: i / 10 + 40 }));
type Kept = { name: string; price: number; originalPrice: number | null; description: string | null; validFrom: string; validUntil: string; chainItemcode: string; offerType: string };
/** The shop has these things of the page, and asks this for them. */
const shopWith = (known: [name: string, now: number][]) => indexShop([...known.map(([name, now], i) => ({ code: `k${i}`, name: shopName(name), prices: [now], now })), ...rest]);
const drinks = readPage(page(26)).offers;
const TWELVE: [string, number][] = [
  ['ΛΗΜΝΙΟ ΕΡΥΘΡΟΣ ΞΗΡΟΣ ΟΙΝΟΣ ΠΟΠ 750ML', 7.45], ['ΜΠΟΥΤΑΡΗ ΜΟΣΧΟΦΙΛΕΡΟ ΠΓΕ 750ML', 7], ['ΛΗΜΝΟΣ ΛΕΥΚΟΣ ΞΗΡΟΣ ΟΙΝΟΣ ΠΟΠ 750ML', 5.58], ['ΜΠΟΥΤΑΡΗ ΚΑΒΑ 750ML', 10.35], ['MOSCATO D ASTI CASARITO 750ML', 8.4],
  ['EL SABOR CHEESE DIP 300ΓΡ', 2.18], ['VIVA FRESH ΦΥΣΙΚΟΣ ΧΥΜΟΣ ΜΗΛΟ 1LT', 1.47], ['JUMBO CRUNCHY CHIPS ΑΛΑΤΙ 150ΓΡ', 1.38], ['JUMBO CRUNCHY CHIPS ΧΩΡΙΣ ΠΡΟΣΘΗΚΗ ΑΛΑΤΙΟΥ 140ΓΡ', 1.38], ['JUMBO COUNTRY CHIPS ΑΛΑΤΙ 150ΓΡ', 1.6],
  ['ΓΟΝΙΜΟΣ ΤΟΠΟΣ ΜΟΣΧΟΦΙΛΕΡΟ ΑΓΙΩΡΓΙΤΙΚΟ ΡΟΖΕ ΟΙΝΟΣ 500ML', 3.55],
];

describe('which leaflets hold, and from when', () => {
  const rows = [
    { brochure_id: 18, name: 'Χρυσές Τιμές.', pdf: 'https://magento2.galaxias.shop/media/x/GALAXIAS_WEB.pdf', from_date: '2026-12-13', to_date: '2026-12-31' },
    { brochure_id: 17, name: 'Παλιό', pdf: 'https://magento2.galaxias.shop/media/x/OLD.pdf', from_date: '2026-11-25', to_date: '2026-12-13' },
    { brochure_id: 19, name: 'Αλλού', pdf: 'https://example.com/a.pdf', from_date: '2026-12-13', to_date: '2026-12-31' },
  ];
  it('takes today\'s from its own site only', () => {
    expect(leafletsOf(rows, '2026-12-31')).toMatchObject([{ id: '18', from: '2026-12-13', to: '2026-12-31' }]);
    expect(leafletsOf(rows, '2027-01-01')).toEqual([]);
    expect(() => leafletsOf(null, '2026-12-31')).toThrow(/no list/);
  });
  it('the cover\'s own days, not a contest\'s', () => {
    const cover = ['Διάρκεια διαγωνισμού 25/11/2026 - 31/12/2026', 'από 14/12/2026 – 31/12/2026'];
    expect(coverDays(cover, { from: '2026-12-13', to: '2026-12-31' })).toEqual({ from: '2026-12-14', to: '2026-12-31' });
    expect(coverDays(['28/12 - 10/1/2027'], { from: '2026-12-27', to: '2027-01-10' })).toEqual({ from: '2026-12-28', to: '2027-01-10' });
    expect(coverDays(['1/11/2026 – 30/11/2026'], { from: '2026-12-13', to: '2026-12-31' })).toBeNull();
  });
});

describe('a page with days of its own', () => {
  const own = (line: string) => ownDays([line], leaflet);
  it('a weekend, or a price that ends before the leaflet', () => {
    expect(own('18-19/12 & 21/12')).toBeTruthy();
    expect(own('Οι τιμές ισχύουν από 14/12 έως 24/12')).toBeTruthy();
    expect(own('Μόνο 23/12')).toBeTruthy();
    expect(ownDays(['Ισχύει 2-5/1'], { from: '2026-12-28', to: '2027-01-10' })).toBeTruthy();
  });
  it('not the leaflet\'s own days, a longer time, or a weight', () => {
    for (const line of ['Ισχύει από 2/12-31/12/2026', 'Ισχύει από 14-31/12/2026 για αγορά όμοιων προϊόντων', 'Ισχύουν από 14/12 - 31/12/26 και μέχρι εξάντλησης', 'από 25/11 έως 31/12', '45/115/125/128γρ. ή 200γρ.', '1/2 κιλό']) expect(own(line)).toBeNull();
    expect(ownDays(['από 28/12 έως 10/1'], { from: '2026-12-28', to: '2027-01-10' })).toBeNull();
  });
  it('gives no offer', () => {
    const offers = drinks.map((o) => ({ ...o, dated: ['18-19/12 & 21/12'] }));
    expect(toItems(offers, leaflet, { shop: shopWith(TWELVE) }).items).toEqual([]);
  });
});

describe('one printed price', () => {
  const offer = (more: Record<string, unknown>) => ({ page: 1, printed: ['ΜΑΡΚΑ', 'μπισκότα 200γρ.'], maker: 'ΜΑΡΚΑ', price: 2.04, oldPrice: null, unitPrice: null, set: false, piece: null, proof: { fits: true, size: null, pieces: 1 }, range: false, someShops: false, ...more });
  it('is the price of one piece, with the gift as the sticker', () => {
    expect(priceOfOne(offer({}))).toEqual({ one: 2.04, gift: null });
    expect(priceOfOne(offer({ set: true, printed: ['TIPIAK κρουτόν 50γρ. 2+1 ΔΩΡΟ'], proof: { pieces: 3 } }))).toEqual({ one: 1.02, gift: '2+1 Δώρο' });
    expect(priceOfOne(offer({ set: true, printed: ['σνακ 2+1 ΔΩΡΟ'], proof: { pieces: 3 }, piece: 1.5 }))).toBeNull();
  });
  it('the old price only when the prices per kilo agree with it', () => {
    expect(oldPriceOf(offer({ price: 3.78, oldPrice: 4.72, unitPrice: { value: 3.78, before: 4.72 } }))).toBe(4.72);
    expect(oldPriceOf(offer({ price: 3.78, oldPrice: 9.72, unitPrice: { value: 3.78, before: 4.72 } }))).toBeNull();
  });
  it('the name without the leaflet\'s remarks, with the one size that was priced', () => {
    const of = (printed: string[], more = {}) => nameOf(offer({ printed, ...more }));
    expect(of(['PILS HELLAS μπύρα κουτί', '330ml 9+3 ΔΏΡΟ (Δεμένη', 'προσφορά)'])).toEqual({ name: 'PILS HELLAS μπύρα κουτί 330ml 9+3 δώρο' });
    expect(of(['ΕΖΑ ζ lager μπύρα', 'κουτί 330ml'], { maker: 'ΕΖΑ ζ' })).toEqual({ name: 'ΕΖΑ lager μπύρα κουτί 330ml' });
    expect(of(['M&M’S κουφετάκια σοκολάτας', '45/115γρ. -25% ΦΘΗΝΟΤΕΡΑ', 'Οι τιμές αφορούν το εικονιζόμενο είδος.'], { range: true, proof: { fits: true, size: { kind: 'kilo', amount: 0.045, words: '45γρ.', among: '45/115γρ.' } } })).toEqual({ name: 'M&M’S κουφετάκια σοκολάτας 45γρ.' });
  });
  it('no name for a price that is one of several kinds, or a whole range', () => {
    expect(nameOf(offer({ range: true, printed: ['ΦΑΓΕ κρέμα γάλακτος πλήρες ή light 330ml'], proof: { fits: true, size: { kind: 'litre', amount: 0.33, words: '330ml', among: '330ml' } } })).doubt).toMatch(/several kinds/);
    expect(nameOf(offer({ range: true, printed: ['ΝΟΥΝΟΥ βρεφικές κρέμες -15% ΦΘΗΝΟΤΕΡΑ'] })).doubt).toMatch(/whole range/);
  });
});

describe('toItems', () => {
  it('adds only what the shop does not have, while the shop asks the printed prices', () => {
    const r = toItems(drinks, leaflet, { shop: shopWith(TWELVE) });
    const items = r.items as Kept[];
    expect(r).toMatchObject({ compared: 11, same: 11, overtaken: null });
    expect(items.map((i) => [i.name, i.price]).sort()).toEqual([
      ['PILS HELLAS μπύρα κουτί 330ml 5+1 δώρο', 4.35], ['PILS HELLAS μπύρα κουτί 330ml 9+3 δώρο', 7.94],
      ['EL SABOR nacho chips sour cream & onion ή chilli ή bbq ή salted ή cheese gluten free 180γρ.', 1.75],
      ['ΕΖΑ lager μπύρα κουτί 330ml 4+2 δώρο', 4.4], ['ΕΖΑ pilsener μπύρα κουτί 330ml 5+1 δώρο', 5.5],
    ].sort());
    expect(items.find((i) => i.name.startsWith('EL SABOR'))).toMatchObject({ description: '1+1 Δώρο', originalPrice: null, offerType: 'mono' });
    expect(items[0]).toMatchObject({ validFrom: '2026-12-13T22:00:00.000Z', validUntil: '2026-12-31T21:59:59.000Z' });
    expect(items.every((i) => i.chainItemcode.startsWith(OWN_CODE))).toBe(true);
  });
  it('a leaflet the shop has overtaken says so (the toys after Christmas)', () => {
    const cheaper = TWELVE.map(([name, now], i): [string, number] => [name, i < 4 ? now - 0.5 : now]);
    expect(toItems(drinks, leaflet, { shop: shopWith(cheaper) }).overtaken).toMatch(/only 7 of 11/);
    expect(toItems(drinks, leaflet, { shop: shopWith([]) }).overtaken).toMatch(/only 0 of its items/);
  });
  it('by the kilo, and only in some shops', () => {
    const items = toItems(readPage(page(2)).offers, leaflet, { shop: shopWith([]) }).items as Kept[];
    expect(items.find((i) => i.name.startsWith('MIMIKOS'))).toMatchObject({ name: 'MIMIKOS ολόκληρο νωπό κοτόπουλο (με στίκερ -25%)', price: 4.49, description: 'Το κιλό' });
    expect(items.find((i) => i.name.startsWith('ΡΟΛΟ ΧΟΙΡΙΝΟ'))).toMatchObject({ name: 'ΡΟΛΟ ΧΟΙΡΙΝΟ Ελληνικής επεξεργασίας (σε επιλεγμένα καταστήματα)' });
    expect(items.find((i) => i.name.startsWith('ΝΟΥΝΟΥ γιαούρτι'))).toMatchObject({ price: 3.78, originalPrice: 4.72, offerType: 'strikethrough' });
  });
});

it('toShelve: cheese by the kilo is loose, a Christmas biscuit is baked', () => {
  expect(toShelve({ name: 'γραβιέρα Κρήτης', page: '1', maker: null, kilo: true })).toMatchObject({ loose: true, baked: false });
  expect(toShelve({ name: 'μελομακάρονα', page: '1', maker: null, kilo: true })).toMatchObject({ loose: false, baked: true });
});
