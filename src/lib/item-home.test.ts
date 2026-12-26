import { describe, expect, it } from 'vitest';
import { itemsLeaving, type Neighbour, type Tie } from './item-home';

// Real items of 2026-12-24, all filed by an old name guess.
function why(name: string, record: string, o: { unit?: string; neighbours?: Neighbour[]; tie?: Tie } = {}) {
  const [left] = itemsLeaving({
    guesses: [{ code: '1', name, productId: 'p' }],
    records: new Map([['p', { name: record, unitInfo: o.unit ?? null }]]),
    neighbours: new Map([['p', [{ code: '1', name, via: 'cache' }, ...(o.neighbours ?? [])]]]),
    tie: () => o.tie ?? null,
  });
  return left?.why ?? null;
}

describe('itemsLeaving', () => {
  it('another size', () => {
    expect(why('ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Ελαφρύ 170g', 'Νουνού Γάλα Συμπυκνωμένο Light 4x170γρ.')).toBe('size');
    expect(why('Sprite 1,5lt', 'Sprite', { unit: '330ml' })).toBe('size');
  });

  it('another variety', () => {
    expect(why('BABYLINO Πάνες Νο4 50τεμ', 'BABYLINO Πάνες Νο5 50τεμ')).toBe('variety');
  });

  it('each name has a word the other lacks', () => {
    expect(why('KNORR Ζωμός Λαχανικών Vegan 12 κύβοι 120g', 'KNORR Ζωμός Οσπρίων 12 Κύβοι 120g')).toBe('words');
    expect(why('Κτήμα Χατζημιχάλη Chardonnay Λευκός Οίνος 750ml', 'Κτημα Χατζημιχάλη Μαλαγουζιά Δρυός Λευκος 750ml')).toBe('words');
  });

  it('another item of the store has the better claim', () => {
    const twoInOne = { code: '2', name: 'Head & Shoulders Σαμπουάν 2σε1 Classic Clean 625ml.', via: 'cache' };
    const item = 'Head & Shoulders Σαμπουάν Classic Clean 625ml.';
    expect(why(item, twoInOne.name, { neighbours: [twoInOne] })).not.toBeNull();
    // The item it was made from stays, whatever its store calls it today.
    expect(why('Colgate Max White Ultra Fresh 75ml', 'Colgate Max White 75ml', { neighbours: [{ code: '2', name: null, via: 'catalog' }] })).toBe('neighbour');
  });

  it('stays: the same words, or the same item under a new code', () => {
    expect(why('Μπαρμπά Στάθης Σαλάτα Δροσάτη 200gr', 'Μπάρμπα Στάθης Σαλάτα Δροσάτη 200g')).toBeNull();
    expect(why('Absolut Vodka 700ml', 'ABSOLUT VODKA 700ML.')).toBeNull();
    const recoded = { code: '2', name: 'Εύηνος Φέτα 400g', via: 'catalog' };
    expect(why('ΕΥΗΝΟΣ Φέτα 400g', 'Εύηνος Φέτα 400g', { neighbours: [recoded] })).toBeNull();
  });

  it('stays: its barcode puts it there, however the store writes it', () => {
    expect(why('BIC Flex 3 Ανδρικές Ξυριστικές Μηχανές 3τεμ', 'Bic Flex 3 Classic Ξυραφάκια 4τεμ', { tie: 'barcode' })).toBeNull();
  });

  it('a link holds other words, never another size', () => {
    expect(why('Υφαντής Φιλέτο Γαλοπούλας Καπνιστό & NOYNOY Gouda 280gr', 'Ifantis Γαλοπούλα Καπνιστή & Νουνού Γκούντα Σε Φέτες 280γρ', { tie: 'link' })).toBeNull();
    expect(why('ΚΥΚΝΟΣ Τομάτα Passata 2x500g', 'ΚΥΚΝΟΣ Τομάτα Passata 500g', { tie: 'link' })).toBe('size');
  });
});
