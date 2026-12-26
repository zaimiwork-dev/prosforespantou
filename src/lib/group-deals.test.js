import { describe, expect, it } from 'vitest';
import { groupDealsByProduct } from './group-deals';

const row = (o) => ({ productId: 'p1', source: 'web', originalPrice: null, ...o });
const AB = row({ id: 'ab', supermarket: 'ab', source: 'leaflet', discountedPrice: 2.5, originalPrice: 3.5, validUntil: '2026-12-28T21:59:59Z' });

describe('groupDealsByProduct', () => {
  it("shows the cheapest store with its own facts, not another store's was-price or tags", () => {
    const cheaper = row({ id: 'mas', supermarket: 'masoutis', discountedPrice: 2.2, validUntil: '2026-12-31T21:59:59Z' });
    for (const rows of [[AB, cheaper], [cheaper, AB]]) {
      const [card, ...more] = groupDealsByProduct(rows);
      expect(more).toEqual([]);
      expect(card).toMatchObject({ id: 'mas', discountedPrice: 2.2, originalPrice: null, validUntil: '2026-12-31T21:59:59Z', sources: ['web'] });
    }
  });

  it('two stores at the same price keep their own end dates', () => {
    const other = row({ id: 'mas', supermarket: 'masoutis', discountedPrice: 2.5, validUntil: '2027-01-07T21:59:59Z' });
    expect(groupDealsByProduct([AB, other])[0]).toMatchObject({ id: 'ab', originalPrice: 3.5, validUntil: '2026-12-28T21:59:59Z', sources: ['leaflet'] });
  });

  it('the website and the leaflet of one store complete each other', () => {
    const web = row({ id: 'web', supermarket: 'ab', discountedPrice: 2.3, validUntil: '2026-12-28T21:59:59Z' });
    expect(groupDealsByProduct([AB, web])[0]).toMatchObject({ id: 'web', discountedPrice: 2.3, originalPrice: 3.5, sources: ['leaflet', 'web'] });
    const longer = row({ id: 'web', supermarket: 'ab', discountedPrice: 2.5, validUntil: '2026-12-30T21:59:59Z' });
    expect(groupDealsByProduct([AB, longer])[0]).toMatchObject({ id: 'ab', validUntil: '2026-12-30T21:59:59Z', sources: ['leaflet', 'web'] });
  });

  it('a date we made up never lands on a card that says the store gave it', () => {
    const real = row({ id: 'web', supermarket: 'ab', discountedPrice: 2, originalPrice: 3, validUntil: '2026-12-31T21:59:59Z', datesFromSource: true });
    const ours = row({ id: 'leaf', supermarket: 'ab', source: 'leaflet', discountedPrice: 2, validUntil: '2027-01-08T21:59:59Z', datesFromSource: false });
    for (const rows of [[real, ours], [ours, real], [{ ...real, originalPrice: null }, ours]]) {
      expect(groupDealsByProduct(rows)).toMatchObject([{ id: 'web', validUntil: '2026-12-31T21:59:59Z', datesFromSource: true }]);
    }
  });

  it('leaves the rows it was given as they were', () => {
    const rows = [{ ...AB }, row({ id: 'web', supermarket: 'ab', discountedPrice: 2.3 })];
    const before = structuredClone(rows);
    groupDealsByProduct(rows);
    expect(rows).toEqual(before);
  });
});
