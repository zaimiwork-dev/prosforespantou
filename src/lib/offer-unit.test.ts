import { describe, expect, it } from 'vitest';
import { cardLines, isPerKilo, nameByKilo, offerPiecePrice, offerUnitPrice, PER_KILO_NOTE, sizeTextOf, statesSize, withUnitNote } from './offer-unit';

describe('what the price is for', () => {
  it('the store\'s «το κιλό» wins over a size in the name (Μασούτης, 12-22)', () => {
    const potatoes = { name: 'Πατάτες Νευροκοπίου 3kg', price: 1.05 };
    expect(offerUnitPrice({ ...potatoes, description: PER_KILO_NOTE })).toEqual({ per: 'κιλό', value: 1.05 });
    expect(offerUnitPrice(potatoes)).toEqual({ per: 'κιλό', value: 0.35 });
    expect(offerPiecePrice({ name: 'Κρουασάν 4x100g', price: 8, description: PER_KILO_NOTE }, { per: 'κιλό', value: 8 })).toBeNull();
  });
  it('reads it beside a sticker', () => {
    expect(withUnitNote('SUPER ΤΙΜΗ', PER_KILO_NOTE)).toBe('SUPER ΤΙΜΗ · Το κιλό');
    expect(withUnitNote(null, PER_KILO_NOTE)).toBe('Το κιλό');
    for (const t of ['Το κιλό', 'το κιλο', 'SUPER ΤΙΜΗ · Το κιλό', 'Ανά κιλό']) expect(isPerKilo(t), t).toBe(true);
    for (const t of ['Το τεμάχιο', '1 kg', 'SUPER ΤΙΜΗ', 'Συσκ. ~1,2kg', '', null, undefined]) expect(isPerKilo(t), String(t)).toBe(false);
  });
  it('then the name, then the store\'s size text, then the product record', () => {
    expect(offerUnitPrice({ name: 'Φέτα 400g', price: 4, description: '650 g', unitInfo: '1kg' })).toEqual({ per: 'κιλό', value: 10 });
    expect(offerUnitPrice({ name: 'Φέτα', price: 5.2, description: '650 g', unitInfo: '1kg' })).toEqual({ per: 'κιλό', value: 8 });
    expect(offerUnitPrice({ name: 'Μπανάνες', price: 2.4, description: 'Συσκ. ~1,2kg' })).toEqual({ per: 'κιλό', value: 2 });
    expect(offerUnitPrice({ name: 'Φέτα', price: 9 })).toBeNull();
    // Another store sells this product by the kilo; this offer may be a pack.
    expect(offerUnitPrice({ name: 'Τομάτες Βιολογικές Συσκευασμένες', price: 2, unitInfo: PER_KILO_NOTE })).toBeNull();
    expect(offerUnitPrice({ name: 'Φέτα', price: null, description: PER_KILO_NOTE })).toBeNull();
  });
  it('the line under the name: a size or a unit, never «Κάθε συσκευασία» or a sticker', () => {
    expect(sizeTextOf('SUPER ΤΙΜΗ · Το κιλό')).toBe('Το κιλό');
    expect(sizeTextOf('Συσκ. ~1,2kg')).toBe('Συσκ. ~1,2kg');
    expect(sizeTextOf('Κάθε συσκ. 100 g')).toBe('Κάθε συσκ. 100 g');
    for (const t of ['Κάθε συσκευασία', 'Κάθε τεμάχιο', 'SUPER ΤΙΜΗ', '1+1 Δώρο', null]) expect(sizeTextOf(t), String(t)).toBeNull();
  });
  it('the two lines of a card', () => {
    expect(cardLines('Πατάτες Νευροκοπίου 3kg', 'Το κιλό')).toEqual({ title: 'Πατάτες Νευροκοπίου 3kg', size: 'Το κιλό' });
    for (const n of ['Μπρόκολο Εισαγωγής Τιμή Κιλού', 'Μπρόκολο Εισαγωγής (Τιμή Κιλού)', 'Μπρόκολο Εισαγωγής - ΤΙΜΗ ΚΙΛΟΥ', 'Μπρόκολο Εισαγωγής (το κιλό)', 'Μπρόκολο Εισαγωγής το Κιλό']) expect(cardLines(n), n).toEqual({ title: 'Μπρόκολο Εισαγωγής', size: 'Το κιλό' });
    expect(cardLines('Τομάτες Ποιότητα Α΄Τιμή Κιλού', 'SUPER ΤΙΜΗ · Το κιλό').title).toBe('Τομάτες Ποιότητα Α΄');
    expect(cardLines('Γάλα Φρέσκο ΔΕΛΤΑ 1lt', 'SUPER ΤΙΜΗ')).toEqual({ title: 'Γάλα Φρέσκο ΔΕΛΤΑ', size: '1lt' });
    expect(cardLines('Κιμάς βόειος', '650 g')).toEqual({ title: 'Κιμάς βόειος', size: '650g' });
    expect(cardLines('Παντελόνι', 'Κάθε συσκευασία')).toEqual({ title: 'Παντελόνι', size: null });
  });
  it('nameByKilo', () => {
    expect(nameByKilo('Τομάτες Ποιότητα Α΄Τιμή Κιλού')).toBe('Τομάτες Ποιότητα Α΄');
    for (const n of ['Τομάτες', 'Πατάτες 3kg', 'Κρέας με το κιλό', 'Τιμή Κιλού Τομάτες']) expect(nameByKilo(n), n).toBeNull();
  });
  it('statesSize', () => {
    expect(statesSize('Γάλα 1lt')).toBe(true);
    expect(statesSize('Μπανάνες DOLE Εισαγωγής')).toBe(false);
  });
});
