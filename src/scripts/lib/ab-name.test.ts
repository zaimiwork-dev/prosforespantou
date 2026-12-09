import { describe, expect, it } from 'vitest';
// @ts-expect-error — plain .mjs script helper
import { abItemName } from './ab-name.mjs';
import { unitPrice } from '../../lib/pack-info';

const kilo = (name: string, label2: string | null, brand: string | null = null) => ({
  name,
  manufacturerName: brand,
  price: { unitCode: 'kilogram', value: 7.95, supplementaryPriceLabel1: '8,83 €/ κιλ', supplementaryPriceLabel2: label2 },
});

describe('abItemName (persona r6: AB meat had no weight, no €/κιλό)', () => {
  it('adds the approximate weight of a by-the-kilo item', () => {
    const n = abItemName(kilo('Χοιρινό Μπούτι Άνευ Οστού Ελληνικό', '~900 γρ', 'EXCLUSIVE AB'));
    expect(n).toBe('EXCLUSIVE AB Χοιρινό Μπούτι Άνευ Οστού Ελληνικό ~900 γρ');
    expect(unitPrice(n, 7.95)).toEqual({ per: 'κιλό', value: 8.83 });
    expect(abItemName(kilo('Κοτόπουλο Ολόκληρο Βιολογικό', '~2,2 κιλ'))).toBe('Κοτόπουλο Ολόκληρο Βιολογικό ~2,2 κιλ');
  });

  it('leaves names alone otherwise', () => {
    // Already states a weight.
    expect(abItemName(kilo('Χοιρινό Σουβλάκι Νωπό 480g', '~480 γρ'))).toBe('Χοιρινό Σουβλάκι Νωπό 480g');
    // Sold by the piece: label2 is the pack («1 λιτ»), the name rule is unchanged.
    expect(abItemName({ name: 'Γάλα Πλήρες', manufacturerName: null, price: { unitCode: 'pieces', supplementaryPriceLabel2: '1 λιτ' } }))
      .toBe('Γάλα Πλήρες');
    // No usable weight.
    expect(abItemName(kilo('Μήλα Γκόλντεν', null))).toBe('Μήλα Γκόλντεν');
    expect(abItemName(kilo('Μήλα Γκόλντεν', '1 τεμ'))).toBe('Μήλα Γκόλντεν');
  });
});
