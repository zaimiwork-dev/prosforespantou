import { describe, expect, it } from 'vitest';
import { NAMES, readings } from './__fixtures__/paper-page';
import { bigPrices, cutsOf, fitsUnit, oldPrice, readPage, sectionDates, unitPrices } from './paper-page.mjs';
import { lexicon } from './paper-words.mjs';

const line = (...words: [string, number, number, number, number][]) => ({ way: 'full', lang: 'el', words: words.map(([t, ...b]) => ({ t, b })) });
const times = <T>(n: number, x: T) => Array.from({ length: n }, () => x);
const page = readPage(readings, lexicon([...NAMES, ...NAMES]));
const named = (text: string) => page.items.find((i) => i.text.startsWith(text));

describe('a real page, read many times with many mistakes', () => {
  it('has every price once', () => {
    expect(page.items.map((i) => i.price).sort((a, b) => a - b)).toEqual([72, 99, 109, 148, 159, 169, 198, 198, 205, 229]);
  });

  it('gives a price its own name, what it is for and its proof', () => {
    expect(named('Πατάτες baby')).toMatchObject({ price: 198, text: 'Πατάτες baby POTATO GURU για airfryer 750γρ.', proof: true, english: true, mutual: true, unsure: [], figures: [], marks: [] });
    expect(named('Μήλα')).toMatchObject({ price: 198, text: 'Μήλα delicious Πιλαφά Τριπόλεως Π.Ο.Π.', proof: null, marks: ['kilo'], unsure: [] });
    expect(named('Κρεμμυδάκι')).toMatchObject({ price: 99, text: 'Κρεμμυδάκι φρέσκο VEGIFRESH κομμένο πλυμένο 165γρ.', proof: true });
  });

  it('says which word it could not read', () => {
    expect(named('Πατάτες πλυμένες')?.unsure).toEqual(['ισκΙνες']); // «συσκ/νες»
  });

  it('knows that the upper half held until the 21st and the lower one from the 22nd', () => {
    expect(named('Κλημεντίνες')?.dates).toMatchObject({ from: '2026-12-10', to: '2026-12-21', sure: true });
    expect(named('Γλυκοπατάτες')?.dates).toMatchObject({ from: '2026-12-22', to: '2026-12-31', sure: true });
  });
});

describe('prices and what stands around them', () => {
  it('takes the number most readings have, and is not sure of a lost comma', () => {
    const seen = (t: string, n: number) => times(n, line([t, 100, 100, 220, 150]));
    expect(bigPrices([...seen('34,86€', 6), ...seen('3,86€', 2)])).toMatchObject([{ value: 3486, sure: true }]);
    expect(bigPrices([...seen('34,86€', 3), ...seen('31,86€', 2)])).toMatchObject([{ sure: false }]);
    expect(bigPrices(seen('254€', 5))).toEqual([]); // 2,54 or 254: it makes no price
    expect(bigPrices(seen('-20%', 5))).toEqual([]);
    expect(bigPrices(seen('-3,00€', 5))).toEqual([]);
  });

  it('reads the price per kilo, today\'s and not the struck out one', () => {
    expect(unitPrices(times(3, line(['ΤΙΜΗ/ΚΙΛΟ:', 100, 200, 180, 215], ['13,96€', 185, 200, 230, 215])))).toMatchObject([{ per: 'kilo', value: 1396 }]);
    const two = [line(['ΤΙΜΗ/ΛΙΤΡΟ:', 100, 200, 190, 215]), line(['54ΐθ9€Ι49,80€', 90, 225, 200, 242])];
    expect(unitPrices(times(3, two).flat())).toMatchObject([{ per: 'litre', value: 4980 }]);
  });

  it('proves a price by the old one and what is taken off', () => {
    const price = { b: [100, 100, 220, 150], value: 3486, others: [186] };
    const old = times(3, line(['37i86€', 150, 75, 215, 93]));
    const cut = times(3, line(['-3€', 120, 0, 190, 45]));
    expect(cutsOf(cut)).toMatchObject([{ value: '300c' }]);
    expect(oldPrice(price, old, cutsOf(cut))).toEqual({ old: 3786, cut: '300c', value: 3486 });
    expect(oldPrice({ ...price, value: 3486 }, old, [])).toBeNull(); // no usual percentage makes one of the other
    expect(oldPrice({ b: [100, 100, 220, 150], value: 628, others: [] }, times(3, line(['785€', 150, 75, 215, 93])), [])).toEqual({ old: 785, cut: '20%', value: 628 });
  });

  it('checks price ÷ size against the printed price per kilo', () => {
    expect(fitsUnit(198, { per: 'kilo', value: 264 }, 'Πατάτες baby 750γρ.')).toBe(true);
    expect(fitsUnit(628, { per: 'kilo', value: 2730 }, 'Τυρί DON BERNARDO 250γρ.')).toBe(false); // the leaflet contradicts itself
    expect(fitsUnit(198, { per: 'kilo', value: 264 }, 'Πατάτες baby')).toBeNull();
    expect(fitsUnit(600, { per: 'kilo', value: 1000 }, 'Τόνος 300γρ.', 2)).toBe(true); // «τα 2 τεμ.»
  });

  it('reads days over a new year', () => {
    expect(sectionDates(times(3, line(['28/12-3/1/27', 40, 50, 160, 70])))).toMatchObject([{ from: '2026-12-28', to: '2027-01-03', sure: true }]);
    expect(sectionDates(times(3, line(['26/19/18', 40, 50, 160, 70])))).toEqual([]);
  });
});
