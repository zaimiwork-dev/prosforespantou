import { describe, expect, it } from 'vitest';
import { collapseSameItem } from './search-same-item';

const row = (id: string, itemCode: string | null, supermarket: string | null, price: number | null, score = 100) =>
  ({ deal: { id, itemCode, supermarket, price }, score });

describe('collapseSameItem — one card per store item code (web + leaflet rows)', () => {
  it('folds the leaflet and web rows of one store item into one card', () => {
    const { rows, ids } = collapseSameItem([
      row('web', '5239561', 'masoutis', 9.45, 120),
      row('other', '7001', 'ab', 1.2, 110),
      row('leaflet', '5239561', 'masoutis', 9.45, 100),
    ]);
    expect(rows.map((r) => r.deal.id)).toEqual(['web', 'other']);
    expect(ids.get('web')).toEqual(['web', 'leaflet']);
  });

  it('keeps the first place and score, takes the cheaper price', () => {
    const { rows, ids } = collapseSameItem([
      row('web', '5239561', 'masoutis', 10.95, 120),
      row('leaflet', '5239561', 'masoutis', 9.45, 90),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].deal.id).toBe('leaflet');
    expect(rows[0].score).toBe(120);
    expect(ids.get('leaflet')).toEqual(['web', 'leaflet']);
    expect(ids.has('web')).toBe(false);
  });

  it('keeps the same product at two stores apart (that is the comparison)', () => {
    const { rows } = collapseSameItem([
      row('a', '5239561', 'masoutis', 9.45),
      row('b', '5239561', 'ab', 9.9),
    ]);
    expect(rows).toHaveLength(2);
  });

  it('keeps two items apart even when a wrong old link gave them one product', () => {
    // My Market De Cecco Fettuccelle 1,73 and Fusilli 1,76 shared a product id.
    const { rows } = collapseSameItem([
      row('fettuccelle', '1001', 'mymarket', 1.73),
      row('fusilli', '1002', 'mymarket', 1.76),
    ]);
    expect(rows).toHaveLength(2);
  });

  it('never folds rows without an item code', () => {
    const { rows } = collapseSameItem([
      row('a', null, 'masoutis', 1),
      row('b', null, 'masoutis', 1),
    ]);
    expect(rows).toHaveLength(2);
  });
});
