import { describe, expect, it } from 'vitest';
import type { DealCard } from '@/lib/api';
import { MAX_CHOICES, pickChoices } from './pick-choices';

const deal = (id: string, over: Partial<DealCard> = {}): DealCard =>
  ({ id, productId: id, name: id, title: id, chain: 'ab', category: 'Γαλακτοκομικά & Είδη Ψυγείου', price: 1, unit: null, ...over }) as DealCard;

const ids = (r: { deals: DealCard[] }) => r.deals.map((d) => d.id);

describe('pickChoices', () => {
  it('puts the full matches first, cheapest per litre, then the rest as the server ranked them', () => {
    const deals = [
      deal('milk-a', { unit: { per: 'λίτρο', value: 1.4 } }),
      deal('milk-b', { unit: { per: 'λίτρο', value: 1.1 } }),
      deal('trahanas', { unit: { per: 'κιλό', value: 0.5 } }),
      deal('soap', { unit: { per: 'λίτρο', value: 0.2 } }),
    ];
    const r = pickChoices(deals, 2);
    expect(ids(r)).toEqual(['milk-b', 'milk-a', 'trahanas', 'soap']);
    expect(r.exact).toBe(true);
  });

  it('keeps the server order when nothing matched fully, and says so', () => {
    const deals = [deal('lactose-free', { unit: { per: 'λίτρο', value: 2 } }), deal('trahanas', { unit: { per: 'κιλό', value: 1 } })];
    for (const strong of [0, undefined]) {
      const r = pickChoices(deals, strong);
      expect(ids(r)).toEqual(['lactose-free', 'trahanas']);
      expect(r.exact).toBe(false);
    }
  });

  it('lists one card per offer and stops at a readable number', () => {
    const twice = [deal('x', { productId: 'p1', name: 'Γάλα ΔΕΛΤΑ 1lt' }), deal('y', { productId: 'p1', name: 'Γάλα ΔΕΛΤΑ 1lt' })];
    expect(pickChoices(twice, undefined).deals).toHaveLength(1);
    const many = Array.from({ length: 40 }, (_, i) => deal(`d${i}`, { name: `item ${i}`, title: `item ${i}`, productId: `p${i}` }));
    expect(pickChoices(many, 5).deals).toHaveLength(MAX_CHOICES);
  });
});
