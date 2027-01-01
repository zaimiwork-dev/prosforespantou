import { describe, expect, it } from 'vitest';
import { fitOf, fitter } from './taste-fit';

const offer = (name: string, type: string, brand?: string) => ({ name, type, fit: fitOf(name, type, brand) });
const liked = (name: string, type: string, score = 6, brand?: string) => ({ ...offer(name, type, brand), score });

describe('what a name says', () => {
  it('words without the brand, the sizes and the packing', () => {
    expect(fitOf("Hellmann's Μαγιονέζα Βάζο 450ml", 'cooking/sauces', "Hellmann's").words).toEqual(['μαγιο']);
  });
  it('the special versions, only on the shelves where the words mean it', () => {
    expect(fitOf('MELISSA Σπαγγέτι Χωρίς γλουτένη 400g', 'pasta/pasta').marks).toEqual(['gluten']);
    expect(fitOf('ΦΙΞ Άνευ Μπίρα Χωρίς Αλκοόλ 330ml', 'drinks/beer').marks).toEqual(['alcohol']);
    expect(fitOf('Listerine Στοματικό Διάλυμα Χωρίς Αλκοόλ', 'care/oral').marks).toEqual([]);
    expect(fitOf('JACOBS Καφές Φίλτρου Φουντούκι 250g', 'drinks/coffee/filter').marks).toEqual(['flavour']);
  });
  it('a nappy its number, however the store writes it', () => {
    for (const n of ['Babylino Sensitive No4 50τμχ', 'Pampers Pants Maxi Νο 4 9-15kg', 'Babylino Pants Maxi N.4 7-13kg 38τεμ']) expect(fitOf(n, 'baby/nappies').nappy).toBe(4);
    expect(fitOf('Babylino Sensitive No5+ 42τμχ', 'baby/nappies').nappy).toBe(5);
    expect(fitOf('Pampers Premium Care 4-8kg', 'baby/nappies').nappy).toBeNull();
  });
});

describe('how well an offer fits', () => {
  const pasta = [...Array.from({ length: 30 }, (_, i) => offer(`Μισκο Σπαγγέτι ${i}`, 'pasta/pasta')), ...Array.from({ length: 4 }, () => offer('Barilla Πένες Χωρίς Γλουτένη', 'pasta/pasta'))];
  const flour = [offer('Αλεύρι για όλες τις χρήσεις', 'cooking/flour'), offer('Αλεύρι Χωρίς Γλουτένη', 'cooking/flour')];
  const yogurt = [offer('Γιαούρτι Στραγγιστό 2%', 'dairy/yogurt')];
  const bread = [offer('Ψωμί Τοστ Σταρένιο', 'bakery/bread')];
  const pool = [...pasta, ...flour, ...yogurt, ...bread];
  it('who takes gluten-free gets it, also where they have not looked yet; a yoghurt is no risk', () => {
    const f = fitter([liked('Barilla Σπαγγέτι Χωρίς Γλουτένη', 'pasta/pasta'), liked('Αλεύρι Χωρίς Γλουτένη', 'cooking/flour')], pool);
    expect(f(pasta[33])).toBeGreaterThan(3 * f(pasta[0]));
    expect(f(bread[0])).toBeLessThan(0.4);
    expect(f(yogurt[0])).toBe(1);
  });
  it('who takes the ordinary one gets the ordinary one first', () => {
    const f = fitter([liked('Μισκο Σπαγγέτι', 'pasta/pasta')], pool);
    expect(f(offer('Μελισσα Σπαγγέτι', 'pasta/pasta'))).toBeGreaterThan(2 * f(offer('Μελισσα Σπαγγέτι Χωρίς Γλουτένη', 'pasta/pasta')));
    expect(f(bread[0])).toBe(1);
  });
  it('one gluten-free biscuit is no diet', () => {
    const f = fitter([liked('Μπισκότα Χωρίς Γλουτένη', 'snacks/biscuits', 3)], pool);
    expect(f(bread[0])).toBe(1);
  });
  it('nappies: their number, then the next one; never the newborn', () => {
    const no = (n: number) => offer(`Pampers Πάνες No${n} 50τεμ`, 'baby/nappies');
    const f = fitter([liked('Babylino Πάνες No4 50τεμ', 'baby/nappies')], [1, 2, 3, 4, 5, 6].map(no));
    expect(f(no(4))).toBeGreaterThan(f(no(5)));
    expect(f(no(5))).toBeGreaterThan(f(no(1)));
    expect(f(no(1))).toBeLessThanOrEqual(0.15);
  });
  it('inside a wide shelf like goes with like', () => {
    const sauces = ['Κέτσαπ Πικάντικο', 'Κέτσαπ Τοπ Ντάουν', 'Μουστάρδα Απαλή', 'Μουστάρδα Δυνατή', 'Χυμός Ντομάτας', 'Σάλτσα Ταρτάρ'].map((n) => offer(n, 'cooking/sauces'));
    const f = fitter([liked('Κέτσαπ Κλασικό', 'cooking/sauces')], sauces);
    expect(f(sauces[0])).toBeGreaterThan(f(sauces[2]));
  });
  it('nothing known, nothing moved', () => {
    expect(fitter([], pool)(pasta[0])).toBe(1);
  });
});
