import { describe, expect, it } from 'vitest';
import { priceCondition } from '../../lib/sticker';
import { indexShop } from './paper-online.mjs';
import { doubtIn, paperCode, toItems, toShelve } from './paper-items.mjs';

const known = () => true;
const inCircle = { red: 0.55, left: 9, right: 8 };
const clear = {
  price: 414, sure: true, votes: 9, others: [], english: true, b: [0, 0, 100, 50], nameBox: [0, 100, 200, 140], nameLines: [], text: 'Τυρί camembert PRESIDENT 250γρ.', lines: ['Τυρί camembert', 'PRESIDENT 250γρ.'],
  unsure: [] as string[], figures: [] as string[], holes: 0, mutual: true, someShops: false, dates: null as null | { from: string; to: string; sure: boolean }, proof: true as boolean | null, packs: 1, marks: [] as string[], old: null as number | null, cut: null, circle: null, saving: null, unit: null, disc: inCircle,
};
const but = (over: object) => ({ ...clear, ...over });

describe('what is certain enough to show', () => {
  it('a proven price with a certain name', () => { expect(doubtIn(clear, known)).toBeNull(); });
  it('without a proof two readers agree, and the number stands in the middle of its circle', () => {
    expect(doubtIn(but({ proof: null }), known)).toBeNull();
    expect(doubtIn(but({ proof: null, english: false }), known)).toBe('nothing proves the price');
    expect(doubtIn(but({ proof: null, english: null }), known)).toBe('nothing proves the price');
    expect(doubtIn(but({ proof: null, disc: { red: 0.55, left: 40, right: 8 } }), known)).toBe('nothing proves the price'); // 34,86 read as 4,86
    expect(doubtIn(but({ proof: null, disc: { red: 0, left: 4, right: 4 } }), known)).toBe('nothing proves the price'); // black, and no old one beside it
    expect(doubtIn(but({ proof: null, old: 518, english: null, disc: { red: 0, left: 4, right: 4 } }), known)).toBeNull();
  });
  it.each([
    [{ proof: false, old: 518 }, 'price ÷ size'], [{ sure: false }, 'price is not certain'], [{ text: '' }, 'no name'], [{ unsure: ['ισκΙνες'] }, 'a word of the name'], [{ holes: 1 }, 'a word of the name'],
    [{ proof: null, mutual: false }, 'another price'], [{ proof: null, figures: ['Πενάκι≠Τζενάκι'] }, 'a number in the name'], [{ packs: 2 }, 'more than one'], [{ marks: ['many'] }, 'more than one'], [{ marks: ['1+1 ΔΩΡΟ'] }, 'more than one'],
    [{ text: 'Όλα τα αναψυκτικά PEPSI 330ml' }, 'whole range'], [{ dates: { from: '2026-12-10', to: '2026-12-21', sure: false } }, 'days'],
    [{ lost: ['4x115g'] }, 'beside the name'], [{ maybeSomeShops: true }, 'some shops only'],
  ])('%j is left out', (over, why) => { expect(doubtIn(but(over), known)).toContain(why); });
  it('a name nobody uses a word of is print from a pack', () => { expect(doubtIn(clear, () => false)).toBe('hardly a name'); });
});

const shop = indexShop([{ code: '9', name: 'LAVAZZA Qualita Oro Καφές 250g', prices: [8.18] }, ...Array.from({ length: 50 }, (_, i) => ({ code: `x${i}`, name: `Άλλο${i} πράγμα ${i + 10}γρ.`, prices: [1] }))]);
const leaflet = (...items: object[]) => ({ id: 'abcd', from: '2026-12-10', to: '2026-12-31', pages: [{ page: 6, items }] });
const make = (...items: object[]) => toItems([leaflet(...items)], { shop, known, now: new Date('2026-12-30T10:00:00Z') });

describe('the offers', () => {
  it('has the leaflet\'s days and a code made of its words', () => {
    const { items: [i] } = make(but({ old: 518 }));
    expect(i).toMatchObject({ name: 'Τυρί camembert PRESIDENT 250γρ.', price: 4.14, originalPrice: 5.18, offerType: 'strikethrough', description: null, validFrom: '2026-12-09T22:00:00.000Z', validUntil: '2026-12-31T21:59:59.000Z' });
    expect(i.chainItemcode).toBe(paperCode('ΤΥΡΙ Camembert PRESIDENT 250γρ.'));
    expect(i.chainItemcode).toMatch(/^msp-[0-9a-f]{12}$/);
  });
  it('says «το κιλό» and «επιλεγμένα καταστήματα» where they hold', () => {
    const one = (over: object) => make(but(over)).items[0];
    expect(one({ marks: ['kilo'], someShops: true })).toMatchObject({ description: 'Το κιλό', name: 'Τυρί camembert PRESIDENT 250γρ. (σε επιλεγμένα καταστήματα)' });
    expect(one({ someShops: true, old: 518 })).toMatchObject({ description: null, name: 'Τυρί camembert PRESIDENT 250γρ. (σε επιλεγμένα καταστήματα)' });
    expect(one({ someShops: true })).toMatchObject({ description: 'Επιλεγμένα καταστήματα', name: 'Τυρί camembert PRESIDENT 250γρ.', offerType: 'mono' });
    // The app prints it under the name (lib/sticker).
    expect(priceCondition('Επιλεγμένα καταστήματα')).toBe('Σε επιλεγμένα καταστήματα');
  });
  it('shows a part of the page only on its own days', () => {
    expect(make(but({ dates: { from: '2026-12-10', to: '2026-12-21', sure: true } }))).toMatchObject({ items: [], later: 1 });
    expect(make(but({ dates: { from: '2026-12-22', to: '2026-12-31', sure: true } })).items).toHaveLength(1);
    expect(make(but({ dates: { from: '2026-12-22', to: '2027-01-31', sure: true } })).left[0].why).toContain('not among the leaflet');
  });
  it('adds nothing the site has', () => {
    expect(make(but({ text: 'LAVAZZA Qualita Oro Καφές 250g', lines: ['LAVAZZA Qualita Oro', 'Καφές 250g'], price: 818 }))).toMatchObject({ items: [], onWeb: 1 });
  });
  it('one offer for what is printed twice, none for two prices', () => {
    expect(make(clear, clear).items).toHaveLength(1);
    const two = make(clear, but({ price: 399 }));
    expect(two.items).toEqual([]);
    expect(two.left).toMatchObject([{ why: 'printed twice with two prices' }]);
  });
});

describe('what the shelf finder is asked', () => {
  it('counter, oven, or no food at all', () => {
    expect(toShelve(but({ marks: ['kilo'], text: 'Ζαμπόν μπούτι MONTORSI rustico' }), 'p')).toMatchObject({ loose: true, baked: false, noAmount: false, brand: 'MONTORSI' });
    expect(toShelve(but({ marks: ['kilo'], text: 'Μελομακάρονα με σοκολάτα' }), 'p')).toMatchObject({ loose: false, baked: true });
    expect(toShelve(but({ text: 'BARBIE εξοχικό σπίτι' }), 'p')).toMatchObject({ noAmount: true, brand: 'BARBIE' });
    expect(toShelve(but({ text: 'MMMILK Πλήρες 1,5λτ' }), 'p')).toMatchObject({ noAmount: false });
  });
});
