import { describe, expect, it } from 'vitest';
import { orderByUnit, type UnitRow } from './unit-sort';

const kg = (id: string, value: number, category: string | null = 'Κρέας & ψάρι'): UnitRow => ({ id, unit: { per: 'κιλό', value }, category });

describe('orderByUnit', () => {
  it('orders per kilo, not per pack (Κώστας: 90 g fish packs first)', () => {
    const rows = [kg('fish90g', 44.33), kg('pork1kg', 6.99), kg('beef', 12.5)];
    expect(orderByUnit(rows)).toEqual(['pork1kg', 'beef', 'fish90g']);
  });

  it('counts κιλό and λίτρο as one family; other units and no unit go last, in the given order', () => {
    const rows: UnitRow[] = [
      { id: 'none', unit: null, category: null },
      { id: 'piece', unit: { per: 'τεμ.', value: 0.1 }, category: null },
      kg('a', 3),
      { id: 'milk', unit: { per: 'λίτρο', value: 1.2 }, category: null },
      kg('b', 2),
    ];
    expect(orderByUnit(rows)).toEqual(['milk', 'b', 'a', 'none', 'piece']);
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
