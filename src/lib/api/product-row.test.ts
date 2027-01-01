import { describe, expect, it } from 'vitest';
import { toProductRow } from './product-row';

const base = {
  id: 'p1', name: 'Nescafe Classic 200g', brand: 'Nescafe', unitInfo: '-', imageUrl: '/wolt_images/a.jpg',
  offer: null, shelf: null, item: { chain: 'masoutis', code: '0018283' },
};

describe('toProductRow', () => {
  it('skips a product with no store item — nothing to open', () => {
    expect(toProductRow({ ...base, item: null })).toBeNull();
  });

  it('shows the last regular price with its date when not on offer', () => {
    const r = toProductRow({ ...base, shelf: { price: 8.49, recordedAt: '2026-12-01T03:00:00.000Z', supermarket: 'ab' } })!;
    expect(r.price).toEqual({ value: 8.49, chain: 'ab', kind: 'shelf', offerId: null, originalPrice: null, recordedAt: '2026-12-01T03:00:00.000Z' });
    expect(r.imageUrl).toBe('https://prosforespantou.gr/wolt_images/a.jpg');
    expect(r.unitInfo).toBeNull();
  });

  it('shows the offer, its name and photo, and only a real was-price', () => {
    const offer = { id: 'o1', supermarket: 'marketin', discountedPrice: 7.99, originalPrice: 7.99, productName: 'NESCAFE Classic 200γρ', imageUrl: 'https://cdn/x.jpg', offerType: 'mono' };
    const r = toProductRow({ ...base, offer, shelf: { price: 9, recordedAt: 'x', supermarket: 'ab' } })!;
    expect(r.name).toBe('NESCAFE Classic 200γρ');
    expect(r.imageUrl).toBe('https://cdn/x.jpg');
    expect(r.price).toMatchObject({ value: 7.99, kind: 'offer', offerId: 'o1', originalPrice: null });
  });

  it('the grey line drops a brand already in the name and store-written prices', () => {
    const a = toProductRow({ ...base, name: 'ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Τυρί Φέτα', brand: 'Μικρές Φάρμες του Βουνού', unitInfo: '1kg' })!;
    expect(a.brand).toBeNull();
    expect(a.unitInfo).toBe('1kg');
    const b = toProductRow({ ...base, name: 'Φέτα ΠΟΠ Καστοριάς', brand: 'EUROFOOD', unitInfo: '12.40€/κιλ' })!;
    expect(b.brand).toBe('EUROFOOD');
    expect(b.unitInfo).toBeNull();
  });

  it('a points offer shows its price as the regular one', () => {
    const offer = { id: 'o2', supermarket: 'galaxias', discountedPrice: 5.02, originalPrice: null, productName: 'X', imageUrl: null, offerType: 'points' };
    expect(toProductRow({ ...base, offer })!.price).toEqual({ value: 5.02, chain: 'galaxias', kind: 'shelf', offerId: null, originalPrice: null, recordedAt: null });
    expect(toProductRow(base)!.price).toBeNull();
  });

  it('names the store that has the same product on offer, unless this one does', () => {
    const shelf = { price: 3.33, recordedAt: '2027-01-01T03:00:00.000Z', supermarket: 'galaxias' };
    const elsewhere = { price: 2.62, supermarket: 'sklavenitis', offerId: 'o9' };
    expect(toProductRow({ ...base, shelf, elsewhere })).toMatchObject({ price: { value: 3.33, kind: 'shelf' }, elsewhere: { value: 2.62, chain: 'sklavenitis', offerId: 'o9' } });
    const offer = { id: 'o1', supermarket: 'marketin', discountedPrice: 2.99, originalPrice: null, productName: 'X', imageUrl: null, offerType: 'mono' };
    expect(toProductRow({ ...base, offer, elsewhere })!.elsewhere).toBeUndefined();
    expect(toProductRow({ ...base, shelf })!.elsewhere).toBeUndefined();
  });

  // Potatoes at Lidl: 0,59 € only with the app, 0,88 € without it.
  it('a price only members pay is not the product’s price: the one without the card is', () => {
    const offer = { id: 'o3', supermarket: 'lidl', discountedPrice: 0.59, originalPrice: 0.88, productName: 'Ελληνικές πατάτες', imageUrl: null, offerType: 'member' };
    expect(toProductRow({ ...base, offer })!.price).toEqual({ value: 0.88, chain: 'lidl', kind: 'shelf', offerId: null, originalPrice: null, recordedAt: null });
    expect(toProductRow({ ...base, offer: { ...offer, originalPrice: null } })!.price).toBeNull();
  });
});
