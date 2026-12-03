import { describe, expect, it } from 'vitest';
import { dropCaseCount } from './chain-names';
import { unitPrice } from './pack-info';

// Prices and cost_per_unit as the Γαλαξίας shop sent them on 2026-12-03.
describe('dropCaseCount (Γαλαξίας case counts)', () => {
  it('drops the count when the shop says the price buys ONE piece', () => {
    expect(dropCaseCount("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 12X550 ΓΡ", 4.14, 7.5272727)).toBe("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 550 ΓΡ");
    expect(dropCaseCount('KNORR NOODLES ΓΕΥΣΗ ΚΑΡΙ 11x70ΓΡ', 0.88, 12.571428)).toBe('KNORR NOODLES ΓΕΥΣΗ ΚΑΡΙ 70ΓΡ');
    expect(dropCaseCount('PASSATA ΓΚΡΕΚΑ 12x500gr (χαρτ.συσκ)', 0.87, 1.74)).toBe('PASSATA ΓΚΡΕΚΑ 500gr (χαρτ.συσκ)');
    expect(dropCaseCount('LACTA Ξυλάκι 20x90ml', 3.5, 53.435114)).toBe('LACTA Ξυλάκι 90ml');
  });

  it('then prices the item as one piece', () => {
    const name = dropCaseCount("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 12X550 ΓΡ", 4.14, 7.5272727);
    expect(unitPrice(name, 3.1)).toEqual({ per: 'κιλό', value: 5.64 });
  });

  it('keeps real packs', () => {
    expect(dropCaseCount('ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 12x500ml', 2.25, 0.375)).toBe('ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 12x500ml');
    expect(dropCaseCount('Coca-Cola 8 x 330ml', 7.12, 2.6969697)).toBe('Coca-Cola 8 x 330ml');
    expect(dropCaseCount('BOSS ΞΥΛΑΚΙ MINI COLLECTION (8Χ50ML.)', 10.8, 39.56044)).toBe('BOSS ΞΥΛΑΚΙ MINI COLLECTION (8Χ50ML.)');
    expect(dropCaseCount('Fanta Πορτοκαλάδα 6 x 330ml', 5.15, 2.6010101)).toBe('Fanta Πορτοκαλάδα 6 x 330ml');
    // The shop says one tin here; 5,56 € is two. Small packs are never cases.
    expect(dropCaseCount('RIO mare Τόνος σε Ελαιόλαδο 2x160g', 5.56, 34.75)).toBe('RIO mare Τόνος σε Ελαιόλαδο 2x160g');
  });

  it('leaves the name alone without the shop figure', () => {
    expect(dropCaseCount('PERRIER 10x0,25lt', 6.59, null)).toBe('PERRIER 10x0,25lt');
    expect(dropCaseCount("HELLMANN'S ΚΕΤΣΑΠ 12X550 ΓΡ", null, 7.5)).toBe("HELLMANN'S ΚΕΤΣΑΠ 12X550 ΓΡ");
    expect(dropCaseCount('Γάλα 1lt', 1.5, 1.5)).toBe('Γάλα 1lt');
  });
});
