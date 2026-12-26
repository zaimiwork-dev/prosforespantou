import { describe, expect, it } from 'vitest';
import { NO_SHELF } from './dm-shelves.mjs';
import { standOn } from './shelves-elsewhere.mjs';

const stood = (chain: string, name: string, shelf: string | null) => {
  const item: { name: string; aisle?: string | null; category?: string } = { name };
  standOn(chain, item, shelf);
  return [item.aisle ?? null, item.category];
};

describe('standOn: a found shelf in our own words', () => {
  it('its aisle, and the department of that shelf', () => {
    expect(stood('discountmarkt', 'Παράδοση τυρί γκούντα 200γρ', 'cheese/yellow')).toEqual(['Τυριά & Αλλαντικά > Κίτρινα τυριά', 'Τυριά & Αλλαντικά']);
    // Lidl has aisles with the same words («Ποτά > Νερό»): ours say whose they are.
    expect(stood('lidl', 'ARGUS Μπύρα Lager 330ml', 'drinks/beer')).toEqual(['Φυλλάδιο > Ποτά > Μπύρα', 'Κάβα']);
  });
  it('no shelf at all: no food department either, whatever the name says', () => {
    expect(stood('lidl', 'SILVERCREST Φρυγανιέρα', NO_SHELF)).toEqual(['Φυλλάδιο > Χωρίς ράφι', 'Χωρίς ράφι']);
  });
  it('nobody knows: the name’s own department, and no aisle', () => {
    expect(stood('lidl', 'ALESTO Καρύδια 500g', null)[0]).toBeNull();
  });
});
