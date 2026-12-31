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

describe('a paper that names the maker, of a shop that asks the paper\'s prices (Γαλαξίας)', () => {
  const known = indexShop([
    { code: '1', name: 'ΚΑΡΑΜ/ΚΟΣ ΤΟΡΤΙΓΙΕΣ ΜΕΓΑΛΕΣ 6Τ. 375ΓΡ.', prices: [1.95] },
    { code: '2', name: 'ΚΟΛΙΟΣ ΠΑΡΑΔΟΣΙΑΚΟ ΦΡΑΤΖΟΛΑ', prices: [10.63] },
    { code: '3', name: 'MOZZARELLA ΦΕΤΕΣ 200ΓΡ.', prices: [2.02] },
    { code: '4', name: 'ΚΑΡΥΔΟΨΙΧΑ ΜΟΛΔΑΒΙΑΣ 250ΓΡ. (ΛΕΥΚ.ΣΥΣΚ.)', prices: [3.15] },
    { code: '5', name: 'FYTRO ΚΑΣΤΑΝΗ ΖΑΧΑΡΗ ΑΚΑΤΕΡΓΑΣΤΗ 1KG', prices: [2.08] },
    { code: '6', name: 'SERKOVA ΒΟΤΚΑ 700ML', prices: [13.3] },
    ...Array.from({ length: 200 }, (_, i) => ({ code: `x${i}`, name: `Μάρκα${i} ${['ζάχαρη', 'τυρί', 'καφές', 'συσκευασία'][i % 4]} ${50 + i}γρ.`, prices: [i / 10 + 50] })),
  ]);
  const state = (maker: string, name: string, price: number, per = 'one') => onSite({ lines: [name], maker, per, price, one: price, oldPrice: null }, known).state;
  it('its price speaks when the shop shortens the name or writes the maker in other letters', () => {
    expect(state('ΚΑΡΑΜΟΛΕΓΚΟΣ', 'ΚΑΡΑΜΟΛΕΓΚΟΣ αξιαγάπιτες tortillas μεγάλες 6τεμ. 375γρ.', 1.95)).not.toBe('absent');
    expect(state('KOLIOS', 'KOLIOS ημίσκληρο Το παραδοσιακό φρατζόλα', 10.63, 'kilo')).not.toBe('absent');
    expect(state('SERKOVA', 'SERKOVA vodka 700ml', 13.3)).not.toBe('absent');
    expect(state('LEADER', 'LEADER mozarella σε φέτες 200γρ.', 2.02)).not.toBe('absent');
  });
  it('the same thing in the same size for another price is a doubt', () => {
    expect(state('ΚΑΡΥΔΟΨΥΧΑ', 'ΚΑΡΥΔΟΨΥΧΑ Εισαγωγής 250γρ. (Λευκή Συσκευασία)', 3.5)).toBe('unclear');
  });
  it('another size of it, or a maker the shop does not have: only on paper', () => {
    expect(state('FYTRO', 'FYTRO καστανή ζάχαρη ακατέργαστη 500γρ.', 1.34)).toBe('absent');
    expect(state('DEWAR’S', 'DEWAR’S white label ουίσκι 700ml', 17.35)).toBe('absent');
  });
});
