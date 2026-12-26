import { describe, expect, it } from 'vitest';
import { filed, offerCategory } from './display-category';

// One card in eleven said another category than the list it stood in: the store's
// label («Φρούτα & Λαχανικά» for a cereal with apple) instead of the shelf (2026-12-24).
const cereal = { productName: 'Δημητριακά με Μήλο 375g', category: 'Φρούτα & Λαχανικά', product: { browseCat: 'bakery', browseSub: 'cereal' } };

describe('offerCategory', () => {
  it('is the product\'s shelf', () => {
    expect(offerCategory(cereal)).toBe('Πρωινό & Ροφήματα');
  });

  it('is the store\'s label when the product has no shelf or the offer no product', () => {
    expect(offerCategory({ ...cereal, product: { browseCat: null, browseSub: null } })).toBe('Φρούτα & Λαχανικά');
    expect(offerCategory({ ...cereal, product: null })).toBe('Φρούτα & Λαχανικά');
  });

  it('sun care without a shelf is personal care, whatever the label', () => {
    expect(offerCategory({ productName: 'NIVEA Sun Γαλάκτωμα SPF50', category: 'Άλλο', product: null })).toBe('Προσωπική Φροντίδα');
  });
});

describe('filed', () => {
  it('puts that category in place of the label and leaves the row alone', () => {
    const rows = [cereal, { ...cereal, product: null }];
    expect(filed(rows).map((r) => r.category)).toEqual(['Πρωινό & Ροφήματα', 'Φρούτα & Λαχανικά']);
    expect(filed(rows)[0].product).toBe(cereal.product);
    expect(cereal.category).toBe('Φρούτα & Λαχανικά');
  });
});
