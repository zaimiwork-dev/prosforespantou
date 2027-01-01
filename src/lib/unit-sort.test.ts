import { describe, expect, it } from 'vitest';
import { orderByUnit, type UnitRow } from './unit-sort';

const kg = (id: string, value: number, category: string | null = 'Κρέας & ψάρι'): UnitRow => ({ id, unit: { per: 'κιλό', value }, category });

describe('orderByUnit', () => {
  it('orders per kilo, not per pack (Κώστας: 90 g fish packs first)', () => {
    const rows = [kg('fish90g', 44.33), kg('pork1kg', 6.99), kg('beef', 12.5)];
    expect(orderByUnit(rows)).toEqual(['pork1kg', 'beef', 'fish90g']);
  });

  it('counts κιλό and λίτρο as one family; other units follow, no unit goes last', () => {
    const rows: UnitRow[] = [
      { id: 'none', unit: null, category: null },
      { id: 'piece', unit: { per: 'τεμ.', value: 0.1 }, category: null },
      kg('a', 3),
      { id: 'milk', unit: { per: 'λίτρο', value: 1.2 }, category: null },
      kg('b', 2),
    ];
    expect(orderByUnit(rows)).toEqual(['milk', 'b', 'a', 'piece', 'none']);
  });

  it('orders every unit within itself (baby care after the nappies, persona test r10)', () => {
    const per = (id: string, unit: string, value: number): UnitRow => ({ id, unit: { per: unit as 'τεμ.', value }, category: null });
    const rows = [
      per('bath', 'λίτρο', 3.62), per('n2', 'τεμ.', 0.49), per('wipes2', '100 τεμ.', 1.19), per('n1', 'τεμ.', 0.2), per('n3', 'τεμ.', 0.6), per('n4', 'τεμ.', 0.7),
      per('soap', 'λίτρο', 3.32), per('wipes1', '100 τεμ.', 1.11), per('oil', 'λίτρο', 5.43),
    ];
    expect(orderByUnit(rows)).toEqual(['n1', 'n2', 'n3', 'n4', 'soap', 'bath', 'oil', 'wipes1', 'wipes2']);
  });

  it('uses the unit most rows share (nappies per piece)', () => {
    const rows: UnitRow[] = [
      { id: 'p1', unit: { per: 'τεμ.', value: 0.29 }, category: null },
      { id: 'p2', unit: { per: 'τεμ.', value: 0.27 }, category: null },
      kg('wipes', 1),
    ];
    expect(orderByUnit(rows)).toEqual(['p2', 'p1', 'wipes']);
  });

  it('puts pet food after the rest unless most of the set is pet food', () => {
    const mixed = [kg('dog', 2, 'Είδη Κατοικιδίων'), kg('beef', 12), kg('pork', 7)];
    expect(orderByUnit(mixed)).toEqual(['pork', 'beef', 'dog']);
    const pets = [kg('dog', 4, 'Είδη Κατοικιδίων'), kg('cat', 3, 'Είδη Κατοικιδίων'), kg('beef', 12)];
    expect(orderByUnit(pets)).toEqual(['cat', 'dog', 'beef']);
  });
});
