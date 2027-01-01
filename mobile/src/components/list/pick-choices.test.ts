import { describe, expect, it } from 'vitest';
import type { DealCard, ProductRow } from '@/lib/api';
import { MAX_CHOICES, noteQuery, pickChoices, pickShelf, quantityFor } from './pick-choices';

const deal = (id: string, over: Partial<DealCard> = {}): DealCard =>
  ({ id, productId: id, name: id, title: id, chain: 'ab', category: 'Γαλακτοκομικά & Είδη Ψυγείου', price: 1, unit: null, ...over }) as DealCard;

const ids = (r: { deals: DealCard[] }) => r.deals.map((d) => d.id);

describe('pickChoices', () => {
  it('keeps the search order, never re-sorted by €/κιλό (round 7: «κιμά» put ready meals first)', () => {
    const deals = [
      deal('kima', { unit: { per: 'κιλό', value: 9 } }),
      deal('mousakas', { unit: { per: 'κιλό', value: 6 } }),
    ];
    const r = pickChoices(deals, 2);
    expect(ids(r)).toEqual(['kima', 'mousakas']);
    expect(r.exact).toBe(true);
  });

  it('shows only the full matches when there are any', () => {
    const deals = [deal('beef'), deal('dog-snack', { category: 'Είδη Κατοικιδίων' })];
    expect(ids(pickChoices(deals, 1))).toEqual(['beef']);
  });

  it('with no full match, says so and keeps to the closest one\'s aisle', () => {
    const deals = [deal('a'), deal('soap', { category: 'Προσωπική Φροντίδα' }), deal('b')];
    for (const strong of [0, undefined]) {
      const r = pickChoices(deals, strong);
      expect(r.exact).toBe(false);
      expect(ids(r)).toEqual(['a', 'b']);
    }
  });

  it('lists one card per offer and stops at a readable number', () => {
    const twice = [deal('x', { productId: 'p1', name: 'Γάλα ΔΕΛΤΑ 1lt' }), deal('y', { productId: 'p1', name: 'Γάλα ΔΕΛΤΑ 1lt' })];
    expect(pickChoices(twice, undefined).deals).toHaveLength(1);
    const many = Array.from({ length: 40 }, (_, i) => deal(`d${i}`, { name: `item ${i}`, title: `item ${i}`, productId: `p${i}` }));
    expect(pickChoices(many, 40).deals).toHaveLength(MAX_CHOICES);
    expect(pickChoices(many, 14).more.map((d) => d.id)).toEqual(['d10', 'd11', 'd12', 'd13']);
    expect(pickChoices(many, 0).more).toEqual([]);
  });
});

describe('pickShelf (products not on offer, 2026-12-31)', () => {
  const row = (id: string, over: Partial<ProductRow> = {}): ProductRow => ({
    productId: id, name: id, brand: null, unitInfo: null, imageUrl: null, item: { chain: 'ab', code: id }, strong: true,
    price: { value: 2, chain: 'ab', kind: 'shelf', offerId: null, originalPrice: null, recordedAt: null }, ...over,
  });
  const names = (rows: ProductRow[]) => rows.map((r) => r.productId);
  it('keeps full matches with a regular price, not what an offer above shows', () => {
    const rows = [row('mince'), row('beef', { strong: false }), row('noprice', { price: null }), row('p1'),
      row('onoffer', { price: { value: 1, chain: 'ab', kind: 'offer', offerId: 'x', originalPrice: null, recordedAt: null } })];
    expect(names(pickShelf(rows, [deal('x', { productId: 'p1' })]))).toEqual(['mince']);
  });
  it('fills up to the readable number, and at least three', () => {
    const many = Array.from({ length: 24 }, (_, i) => row(`r${i}`));
    expect(pickShelf(many, [])).toHaveLength(MAX_CHOICES);
    expect(pickShelf(many, Array.from({ length: 10 }, (_, i) => deal(`d${i}`)))).toHaveLength(3);
  });
  it('an older server marks nothing: no products', () => {
    expect(pickShelf([row('a', { strong: undefined })], [])).toEqual([]);
  });
});

describe('noteQuery («γάλα x3», Γιώργος round 7)', () => {
  it('takes the count out of the words', () => {
    expect(noteQuery('γάλα x3')).toEqual({ query: 'γάλα', quantity: 3 });
    expect(noteQuery('γάλα 1,5lt x3')).toEqual({ query: 'γάλα 1,5lt', quantity: 3 });
    expect(noteQuery('3x γάλα')).toEqual({ query: 'γάλα', quantity: 3 });
    expect(noteQuery('γάλα ×2')).toEqual({ query: 'γάλα', quantity: 2 });
    expect(noteQuery('αυγά 2 τεμ')).toEqual({ query: 'αυγά', quantity: 2 });
    expect(noteQuery('3 γάλατα')).toEqual({ query: 'γάλατα', quantity: 3 });
    expect(noteQuery('3 κουλούρια')).toEqual({ query: 'κουλούρια', quantity: 3 });
  });
  it('«10 αυγά» is one box of ten, not ten boxes (Μαρία, 2026-12-31)', () => {
    expect(noteQuery('10 αυγά')).toEqual({ query: '10 αυγά', quantity: null });
    expect(noteQuery('έξι αυγά')).toEqual({ query: '6 αυγά', quantity: null });
    expect(noteQuery('αυγά 10 τεμ')).toEqual({ query: 'αυγά 10 τεμ', quantity: null });
    expect(noteQuery('30 κάψουλες καφέ')).toEqual({ query: '30 κάψουλες καφέ', quantity: null });
    expect(noteQuery('12 ρολά χαρτί υγείας')).toEqual({ query: '12 ρολά χαρτί υγείας', quantity: null });
    expect(noteQuery('10 αυγά x2')).toEqual({ query: '10 αυγά', quantity: 2 });
    expect(noteQuery('6 μπύρες')).toEqual({ query: 'μπύρες', quantity: 6 });
  });
  it('«γάλα 2» is two milks, «πάνες 5» is a size (Νίκος, r10)', () => {
    expect(noteQuery('γάλα 2')).toEqual({ query: 'γάλα', quantity: 2 });
    expect(noteQuery('ψωμί τοστ 2')).toEqual({ query: 'ψωμί τοστ', quantity: 2 });
    expect(noteQuery('πάνες 5')).toEqual({ query: 'πάνες 5', quantity: null });
    expect(noteQuery('μακαρόνια 6')).toEqual({ query: 'μακαρόνια 6', quantity: null });
    expect(noteQuery('αυγά 6')).toEqual({ query: 'αυγά 6', quantity: null });
    expect(noteQuery('βρεφικό γάλα 2')).toEqual({ query: 'βρεφικό γάλα 2', quantity: null });
  });
  it('leaves sizes and plain words alone', () => {
    expect(noteQuery('2 λίτρα γάλα')).toEqual({ query: '2 λίτρα γάλα', quantity: null });
    expect(noteQuery('2 κιλά πατάτες')).toEqual({ query: '2 κιλά πατάτες', quantity: null });
    expect(noteQuery('γάλα 1,5lt')).toEqual({ query: 'γάλα 1,5lt', quantity: null });
    expect(noteQuery('ψωμί')).toEqual({ query: 'ψωμί', quantity: null });
    expect(noteQuery('pampers 5')).toEqual({ query: 'pampers 5', quantity: null });
  });
});

describe('quantityFor («2 λίτρα γάλα», Μαρία 2026-12-22)', () => {
  const carton = { price: 1.54, unit: { per: 'λίτρο' as const, value: 1.54 } };
  it('a count wins, else the amount in packs, else nothing', () => {
    expect(quantityFor('γάλα x3', carton)).toBe(3);
    expect(quantityFor('δύο γάλατα', carton)).toBe(2);
    expect(quantityFor('γάλα φρέσκο 2 λίτρα', carton)).toBe(2);
    expect(quantityFor('γάλα', carton)).toBeNull();
    expect(noteQuery('δύο λίτρα γάλα')).toEqual({ query: 'δύο λίτρα γάλα', quantity: null });
  });
});
