import { describe, expect, it } from 'vitest';
import { pages } from './__fixtures__/ab-leaflet-pages';
import { leafletCode, OWN_CODE, priceOfOne, speller, toItems } from './ab-leaflet-items.mjs';
import { indexItems } from './ab-leaflet-match.mjs';
import { readPage } from './ab-leaflet.mjs';

type Known = { code: string; name: string; prices: number[]; aisle?: string; department?: string; webPrice?: number | null; leafletPrice?: number | null };
const COVER = '14/12-02/01';
const offers = pages.flatMap((p) => readPage(p).offers).map((o) => ({ ...o, leaflet: 'food' }));
const nobody = () => new Map<string, number>();
const make = (list: unknown[], known: Known[] = [], now = '2026-12-23T10:00:00Z') =>
  toItems(list, { index: indexItems(known), spell: speller(['Φρέσκο Κουνέλι Ελληνικό', 'Κουνέλι Ελληνικό']), similar: nobody, now: new Date(now), dates: { food: COVER } });
const named = <T extends { name: string }>(list: T[], word: string) => list.find((i) => i.name.includes(word));
// One offer in the reader's form, for what these pages do not show.
const offer = (more: Record<string, unknown>) => ({
  leaflet: 'food', page: 9, kind: 'offer', lines: ['ΜΑΡΚΑ', 'μπισκότα 200g'], price: 1.5, per: 'one', label: 'η συσκ.', unitPrice: null, tag: null, oldPrice: null,
  single: null, percent: null, gift: null, dates: null, conditions: [], about: [], card: [0, 0, 200, 200], priceBox: [100, 100, 150, 130], nameBox: [10, 10, 90, 40], ...more,
});

describe('priceOfOne', () => {
  const of = (more: Record<string, unknown>) => priceOfOne({ price: 3.54, per: 'x2', gift: null, single: null, percent: null, ...more });
  it('is the price of one piece, however ΑΒ prints it', () => {
    expect(of({ per: 'one' })).toBe(3.54);
    expect(of({ per: 'kilo' })).toBe(3.54);
    expect(of({ gift: { pay: 1, free: 1 } })).toBe(3.54);
    expect(of({ price: 1.64, per: 'x3', gift: { pay: 2, free: 1 }, single: 0.82 })).toBe(0.82);
    expect(of({ price: 4.4, single: 2.75, percent: 20 })).toBe(2.75);
    expect(of({ price: 5.99, single: 7.98, percent: 25 })).toBe(3.99); // «7,98€» for the two
  });
  it('is nothing when the numbers do not add up', () => {
    expect(of({ gift: { pay: 2, free: 1 } })).toBeNull();
    expect(of({ price: 4.4, single: 2.75, percent: 30 })).toBeNull();
    expect(of({})).toBeNull();
    expect(of({ per: null })).toBeNull();
  });
});

describe('toItems, on real pages', () => {
  const known: Known[] = [
    { code: '7000001', name: 'ΑΛΤΙΣ Ελαιόλαδο Κλασικό Δοχείο 3 lt', prices: [16.69], aisle: 'Βασικά τυποποιημένα τρόφιμα', department: 'Παντοπωλείο' },
    { code: '7000002', name: 'ΟΛΥΜΠΟΣ Βούτυρο Αγελάδος Ανάλατο 250g', prices: [4.5, 2.25], webPrice: 2.25 },
  ];
  const { items, left, later, onWeb } = make(offers, known);

  it('gives a pack of ab.gr its code, name and aisle', () => {
    expect(items.find((i) => i.chainItemcode === '7000001')).toMatchObject({
      name: 'ΑΛΤΙΣ Ελαιόλαδο Κλασικό Δοχείο 3 lt', price: 16.69, originalPrice: null, offerType: 'mono', description: null,
      category: 'Βασικά τυποποιημένα τρόφιμα', validFrom: '2026-12-13T22:00:00.000Z', validUntil: '2027-01-02T21:59:59.000Z', onSite: '7000001',
    });
  });

  it('does not repeat an offer the app has from ab.gr at this price', () => {
    expect(onWeb).toBe(1);
    expect(named(items, 'ΟΛΥΜΠΟΣ')).toBeUndefined();
    const dearer = [{ ...known[1], prices: [4.5, 2.99], webPrice: 2.99 }];
    expect(named(make(offers, dearer).items, 'ΟΛΥΜΠΟΣ')?.price).toBe(2.25);
  });

  it('shows food by the kilo in the leaflet\'s own words, with «Το κιλό» and the old price', () => {
    expect(named(items, 'Κουνέλι')).toMatchObject({ name: 'Φρέσκο Κουνέλι Ελληνικό', price: 8.95, originalPrice: 10.65, offerType: 'strikethrough', description: 'Το κιλό', onSite: null });
    expect(named(items, 'Κουνέλι')!.chainItemcode.startsWith(OWN_CODE)).toBe(true);
  });

  it('strikes out no old price that the printed percentage does not confirm', () => {
    expect(named(items, 'Μπιφτέκι')).toMatchObject({ price: 1.55, originalPrice: null, offerType: 'mono' });
  });

  it('puts the multi-buy on the sticker, with the price of one', () => {
    expect(named(items, 'NESQUIK')).toMatchObject({ price: 3.54, description: '1+1 Δώρο', validUntil: '2026-12-24T21:59:59.000Z' });
    expect(named(items, 'ΧΥΛΟΠΙΤΑΚΙ')).toMatchObject({ price: 2.75, description: '-20% στα 2', originalPrice: null });
  });

  it('never hides a condition', () => {
    expect(named(items, 'Tomahawk')?.name).toBe('Φρέσκια Βόεια Tomahawk ή Τ-Bone Γαλλίας (σε επιλεγμένα καταστήματα)');
    const toy = offer({ lines: ['MONOPOLY', 'Super Mario'], price: 17.95, conditions: ['Σε επιλεγμένα καταστήματα'] });
    expect(make([toy]).items[0]).toMatchObject({ name: 'MONOPOLY Super Mario', description: 'Επιλεγμένα καταστήματα', category: 'Παιχνίδια' });
    const long = offer({ conditions: ['Με αγορές άνω των 30 € σε όλα τα είδη του παντοπωλείου και του ψυγείου'] });
    expect(make([long]).items).toEqual([]);
    expect(make([long]).left[0].why).toMatch(/condition too long/);
  });

  it('takes neither everyday prices nor ordinary ones', () => {
    for (const name of ['COTTAGE', 'BARILLA', 'ΚΤΗΜΑ ΑΛΦΑ']) expect(named(items, name)).toBeUndefined();
    expect(later).toBe(0);
  });

  it('believes a price its own price per litre denies only when ab.gr asks it too', () => {
    expect(left).toEqual([{ leaflet: 'food', page: 23, name: 'ΦΑΓΕ κρέμα γάλακτος light 330ml', price: 1.77, why: 'price ÷ size is not the printed 5.79 per litre' }]);
    const fage: Known = { code: '7000003', name: 'ΦΑΓΕ Κρέμα Γάλακτος Light 330ml', prices: [1.77] };
    expect(make(offers, [...known, fage])).toMatchObject({ left: [], items: expect.arrayContaining([expect.objectContaining({ chainItemcode: '7000003', price: 1.77 })]) });
  });

  it('shows an offer only on its own days', () => {
    const after = make(offers, known, '2026-12-26T10:00:00Z');
    expect(after.later).toBe(3); // the three 1+1 cereals end on the 24th
    expect(named(after.items, 'NESQUIK')).toBeUndefined();
    expect(make(offers, known, '2026-12-13T10:00:00Z').items).toEqual([]);
    expect(make(offers, known, '2027-01-03T10:00:00Z').items).toEqual([]);
  });
});

describe('toItems: what it does not show', () => {
  const why = (more: Record<string, unknown>) => make([offer(more)]).left[0]?.why;
  it('says why', () => {
    expect(why({ kind: 'unknown' })).toMatch(/unknown colour/);
    expect(why({ dates: 'several' })).toMatch(/which days/);
    expect(why({ dates: '14/12-20/02' })).toMatch(/not among the leaflet's/);
    expect(why({ per: 'x2', label: 'οι 2 συσκ.' })).toMatch(/one piece is not clear/);
    expect(why({ unitPrice: { value: 5, per: 'kilo' } })).toMatch(/is not the printed 5 per kilo/); // 1,50 € for 200 g is 7,50
    expect(why({})).toBeUndefined();
  });

  it('drops an item printed twice with two prices, and shows one printed twice with one price once', () => {
    const twice = make([offer({}), offer({ page: 12, price: 1.6 })]);
    expect(twice.items).toEqual([]);
    expect(twice.left[0].why).toBe('printed twice with two prices');
    expect(make([offer({}), offer({ page: 12 })]).items).toHaveLength(1);
  });
});

describe('toItems: an item stays the same item', () => {
  it('keeps the link of yesterday when ab.gr changes its price', () => {
    const known: Known = { code: '55', name: 'ΜΑΡΚΑ Μπισκότα 200g', prices: [1.5] };
    expect(make([offer({})], [known]).items[0].chainItemcode).toBe('55');
    expect(make([offer({})], [{ ...known, prices: [1.95] }]).items[0].chainItemcode).toMatch(/^abl-/);
    expect(make([offer({})], [{ ...known, prices: [1.95, 1.5], leafletPrice: 1.5 }]).items[0].chainItemcode).toBe('55');
  });

  it('gives the same words the same code', () => {
    expect(leafletCode('Φρέσκο ΧΟΙΡΙΝΌ μπούτι')).toBe(leafletCode('φρέσκο  Χοιρινό ΜΠΟΥΤΙ'));
    expect(leafletCode('Φρέσκο ΧΟΙΡΙΝΟ μπούτι')).not.toBe(leafletCode('Φρέσκο ΧΟΙΡΙΝΟ καρέ'));
  });
});

describe('speller', () => {
  const spell = speller(['ΝΟΥΝΟΥ Γάλα Ελαφρύ', 'ΝΟΥΝΟΥ Γάλα Πλήρες', 'BARBIE Κούκλα', 'Τσίπουρο Χωρίς Γλυκάνισο', 'Κρασί Χωρίς']);
  it('writes words in capitals the usual way, and leaves makers as they are', () => {
    expect(spell('Φρέσκια ΧΟΙΡΙΝΗ ΣΠΑΛΑ ΧΩΡΙΣ κόκαλο')).toBe('Φρέσκια Χοιρινή Σπάλα Χωρίς κόκαλο');
    expect(spell('ΝΟΥΝΟΥ ΓΑΛΑ')).toBe('ΝΟΥΝΟΥ Γάλα');
    expect(spell('ΑΓΝΩΣΤΗ BARBIE')).toBe('ΑΓΝΩΣΤΗ BARBIE');
  });
});
