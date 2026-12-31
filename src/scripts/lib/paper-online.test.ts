import { describe, expect, it } from 'vitest';
import { indexShop, onSite } from './paper-online.mjs';

const shop = indexShop([
  { code: '1', name: 'Nestle Crunch Σοκολάτα Γάλακτος 100γρ.', prices: [1.89] },
  { code: '2', name: 'Μήλα Τριπόλεως Delicious Πιλαφά ΠΟΠ', prices: [1.68, 1.98] },
  { code: '3', name: 'ΔΩΔΩΝΗ Φέτα ΠΟΠ σε Άλμη 400γρ.', prices: [6.5] },
  { code: '4', name: 'LAVAZZA Qualita Oro Αλεσμένος Καφές Espresso 250g', prices: [8.18] },
  { code: '5', name: 'PRESIDENT Τυρί Camembert 125γρ.', prices: [3.1] },
  { code: '6', name: 'FAIRY Κάψουλες Πλυντηρίου Πιάτων 45τεμ.', prices: [15.16] },
  // The rest of a shop: words that say little are those many items have.
  ...Array.from({ length: 200 }, (_, i) => ({ code: `x${i}`, name: `Μάρκα${i} Προϊόν ${['Τυρί', 'Σοκολάτα', 'Καφές', 'Πιάτων'][i % 4]} ${50 + i}γρ.`, prices: [i / 10] })),
]);
const ask = (lines: string[], price: number, per = 'one', oldPrice: number | null = null) => onSite({ lines, per, price, one: price, oldPrice }, shop);

describe('does the site have what the paper has?', () => {
  it('the same words, size and price: yes', () => {
    expect(ask(['LAVAZZA Qualita Oro', 'Αλεσμένος Καφές Espresso 250g'], 8.18)).toMatchObject({ state: 'online', item: { code: '4' } });
  });
  it('the same item at another price: yes, and the site\'s price stays', () => {
    expect(ask(['LAVAZZA Qualita Oro Αλεσμένος', 'Καφές Espresso 250g'], 7.4)).toMatchObject({ state: 'online', item: { code: '4' } });
  });
  it('fruit by the kilo at a price it asked this month: yes', () => {
    expect(ask(['Μήλα delicious Πιλαφά', 'Τριπόλεως Π.Ο.Π.'], 1.98, 'kilo')).toMatchObject({ state: 'online', item: { code: '2' } });
  });
  it('part of the name at this very price: nobody can say, so it is not added', () => {
    expect(ask(['CRUNCH milk 100γρ.'], 1.89).state).not.toBe('absent');
  });
  it('the counter\'s cheese is not the pack on the site', () => {
    expect(ask(['Φέτα ΔΩΔΩΝΗ ΠΟΠ'], 11.9, 'kilo')).toMatchObject({ state: 'absent', why: 'the site has it only in packs' });
  });
  it('another size, or nothing like it: no', () => {
    expect(ask(['Τυρί camembert PRESIDENT 250γρ.'], 4.14)).toMatchObject({ state: 'absent' });
    expect(ask(['BARBIE καρυοθραύστης Clara deluxe'], 29.99)).toMatchObject({ state: 'absent' });
  });
});
