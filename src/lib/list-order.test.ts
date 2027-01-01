import { describe, expect, it } from 'vitest';
import { mixMakers, wantPoints, type Wantable } from './list-order';

const item = (id: string, name: string, shelf: string, more: Partial<Wantable> = {}): Wantable => {
  const [cat, sub, leaf] = shelf.split('/');
  return { id, name, shelf: { cat, sub, leaf }, stores: 1, offer: false, photo: true, unit: null, ...more };
};
const NOW = new Date('2027-01-15T12:00:00Z');
const order = (items: Wantable[], words = 1) => {
  const points = wantPoints(items, words, NOW);
  return [...items].sort((a, b) => points.get(b.id)! - points.get(a.id)!).map((x) => x.id);
};

describe('wantPoints: of the products that match alike, what a shopper most likely means', () => {
  it('«γάλα»: the milk seven stores sell, before caramelised condensed milk of one', () => {
    expect(order([
      item('caramel', 'Lecker Γάλα Καραμελωμένο 397gr', 'dairy/milk/evaporated', { offer: true }),
      item('goat', 'Ροδόπη Γάλα Κατσικίσιο Πλήρες 1lt', 'dairy/milk/goat', { stores: 6 }),
      item('family', 'Νουνού Family Γάλα Πλήρες 1.5 l', 'dairy/milk/uht', { stores: 7, offer: true }),
    ])).toEqual(['family', 'goat', 'caramel']);
  });
  it('«καφές»: the plain one before the decaf and the flavoured one, sold alike', () => {
    const [first] = order(['Λουμίδης Καφές Ελληνικός Decaf 143g', 'Λουμίδης Παπαγάλος Ελληνικός Καφές 194g', 'Ελληνικός Καφές με γεύση μαστίχα 100g']
      .map((n, i) => item(String(i), n, 'drinks/coffee/greek', { stores: 7 })));
    expect(first).toBe('1');
  });
  it('«ζάχαρη»: white sugar of three stores before the brown one of seven', () => {
    expect(order([
      item('brown', 'Ζωγράφος Ζάχαρη Καστανή 500 g', 'cooking/sugar', { stores: 7 }),
      item('white', 'Sugartia Ζάχαρη Λευκή Κρυσταλλική 1kg', 'cooking/sugar', { stores: 3 }),
    ])).toEqual(['white', 'brown']);
  });
  it('the cheapest per litre of its shelf gets ahead of a dear one sold alike', () => {
    const shelf = Array.from({ length: 14 }, (_, i) => item(`m${i}`, 'Γάλα 1lt', 'dairy/milk/uht', { unit: { per: 'λίτρο', value: 1 + i / 10 } }));
    const points = wantPoints(shelf, 1, NOW);
    expect(points.get('m0')! - points.get('m13')!).toBe(8);
  });
  it('the more words typed, the less it may move', () => {
    const items = [item('a', 'Γάλα', 'dairy/milk/uht', { stores: 8, offer: true }), item('b', 'Γάλα', 'dairy/milk/uht')];
    const gap = (words: number) => { const p = wantPoints(items, words, NOW); return p.get('a')! - p.get('b')!; };
    // «2%» in the name is worth 12 points in the match (lib/search-rank NUMBER_HIT).
    expect(gap(1)).toBeGreaterThan(12);
    expect(gap(2)).toBeLessThan(12);
    expect(gap(3)).toBeLessThan(6);
  });
});

describe('mixMakers', () => {
  const row = (id: string, maker: string | null, points: number) => ({ id, maker, score: points, want: 0 });
  const ids = (rows: ReturnType<typeof row>[]) => mixMakers(rows, (r) => r.maker).map((r) => r.id);
  it('another maker gets in between equals', () => {
    expect(ids([row('p1', 'P', 20), row('p2', 'P', 20), row('p3', 'P', 20), row('l1', 'L', 19)])).toEqual(['p1', 'l1', 'p2', 'p3']);
  });
  it('a much better match stays ahead, and one maker keeps its order', () => {
    expect(ids([row('p1', 'P', 60), row('p2', 'P', 59), row('p3', 'P', 58), row('l1', 'L', 20)])).toEqual(['p1', 'p2', 'p3', 'l1']);
  });
  it('products without a maker are left where they are', () => {
    expect(ids([row('a', null, 5), row('b', null, 4), row('c', null, 3)])).toEqual(['a', 'b', 'c']);
  });
});
