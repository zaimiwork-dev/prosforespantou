import { describe, expect, it } from 'vitest';
import type { DealCard } from '@/lib/api';
import { MAX_CHOICES, noteQuery, pickChoices, quantityFor } from './pick-choices';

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
