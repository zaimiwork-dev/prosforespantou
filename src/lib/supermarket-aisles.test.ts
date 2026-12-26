import { describe, expect, it } from 'vitest';
import { groupSupermarketDealsByAisle, supermarketAisleKey } from './supermarket-aisles';

describe('supermarketAisleKey', () => {
  it('separates alcohol, soft drinks, and water from Κάβα', () => {
    expect(supermarketAisleKey({ category: 'Κάβα', productName: 'Νύμφη Μπίρα Lager 6x330ml' })).toBe('alcohol');
    expect(supermarketAisleKey({ category: 'Κάβα', productName: 'Fanta Πορτοκαλάδα Zero 6x330ml' })).toBe('soft-drinks');
    expect(supermarketAisleKey({ category: 'Κάβα', productName: 'Ζαγόρι Φυσικό Μεταλλικό Νερό 6x1,5L' })).toBe('water');
  });

  it('separates coffee, juices, and tea from breakfast products', () => {
    expect(supermarketAisleKey({ category: 'Πρωινό & Ροφήματα', productName: 'Nescafe Gold Καφές 95g' })).toBe('coffee');
    expect(supermarketAisleKey({ category: 'Πρωινό & Ροφήματα', productName: 'Amita Χυμός Πορτοκάλι 1L' })).toBe('juice');
    expect(supermarketAisleKey({ category: 'Πρωινό & Ροφήματα', productName: 'Lipton Πράσινο Τσάι 20 φακελάκια' })).toBe('tea');
    expect(supermarketAisleKey({ category: 'Πρωινό & Ροφήματα', productName: 'Kelloggs Δημητριακά 500g' })).toBe('breakfast');
  });
});

describe('groupSupermarketDealsByAisle', () => {
  it('uses a stable supermarket-department order while preserving deal order inside an aisle', () => {
    const groups = groupSupermarketDealsByAisle([
      { productName: 'Fanta', category: 'Κάβα', id: 'soft' },
      { productName: 'Μήλα', category: 'Φρούτα & Λαχανικά', id: 'fruit' },
      { productName: 'Coca Cola', category: 'Κάβα', id: 'soft-2' },
      { productName: 'Κρασί', category: 'Κάβα', id: 'wine' },
    ]);
    expect(groups.map((group) => group.key)).toEqual(['Φρούτα & Λαχανικά', 'alcohol', 'soft-drinks']);
    expect(groups[2].deals.map((deal) => deal.id)).toEqual(['soft', 'soft-2']);
  });
});

describe('a product with a shelf stands where its shelf says (12-25)', () => {
  const on = (productName: string, shelf: string, category = 'Κάβα') => {
    const [browseCat, browseSub] = shelf.split('/');
    return supermarketAisleKey({ category, productName, product: { browseCat, browseSub } });
  };

  it('finds the drinks whose name says no kind', () => {
    expect(on('Amita Χυμός Πορτοκάλι 1L', 'drinks/juice')).toBe('juice');
    expect(on('Heineken 6x330ml', 'drinks/beer')).toBe('alcohol');
    expect(on('Αγιωργίτικο Ερυθρό Ξηρό 750ml', 'drinks/wine')).toBe('alcohol');
    expect(on('Lipton Ice Tea Λεμόνι 500ml', 'drinks/soft')).toBe('soft-drinks');
    expect(on('Δημητριακά με Κακάο 375g', 'bakery/cereal', 'Πρωινό & Ροφήματα')).toBe('breakfast');
    expect(on('Λουμίδης Παραδοσιακός 200g', 'drinks/coffee', 'Πρωινό & Ροφήματα')).toBe('coffee');
  });

  it('without a shelf, ginger is no gin and tonic water no water', () => {
    const key = (productName: string) => supermarketAisleKey({ category: 'Κάβα', productName });
    expect(key('Λεμονάδα με Τζίντζερ 330ml')).toBe('soft-drinks');
    expect(key('Virgin Mojito Αναψυκτικό 330ml')).toBe('soft-drinks');
    expect(key('Tonic Water 4x250ml')).toBe('soft-drinks');
    expect(key("Gordon's London Dry Gin 700ml")).toBe('alcohol');
    expect(key('Τζιν 700ml')).toBe('alcohol');
  });
});
