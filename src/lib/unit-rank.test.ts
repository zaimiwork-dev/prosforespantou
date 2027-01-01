import { describe, it, expect } from 'vitest';
import { unitRanks, type UnitRankRow } from './unit-rank';

const tablets = (n: number): UnitRankRow[] => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, shelf: 'home/kitchen/dishwasher', unit: { per: 'τεμ.', value: 0.2 + i * 0.02 } }));

describe('unitRanks: cheap or dear for what it is', () => {
  it('the cheapest of its kind is 0 and the dearest 1', () => {
    const r = unitRanks(tablets(21));
    expect([r.get('t0'), r.get('t10'), r.get('t20')]).toEqual([0, 0.5, 1]);
  });
  it('equal prices share one place', () => {
    const r = unitRanks([...tablets(20), { id: 'same', shelf: 'home/kitchen/dishwasher', unit: { per: 'τεμ.', value: 0.2 } }]);
    expect(r.get('t0')).toBe(r.get('same'));
  });
  it('a litre stands beside a kilo, a piece does not', () => {
    const r = unitRanks([...tablets(20), { id: 'gel', shelf: 'home/kitchen/dishwasher', unit: { per: 'λίτρο', value: 9 } }]);
    expect(r.has('gel')).toBe(false);
    const oils = Array.from({ length: 12 }, (_, i): UnitRankRow => ({ id: `o${i}`, shelf: 'cooking/oil', unit: { per: i % 2 ? 'κιλό' : 'λίτρο', value: 5 + i } }));
    expect(unitRanks(oils).size).toBe(12);
  });
  it('says nothing with few prices, no shelf or no price per unit', () => {
    expect(unitRanks(tablets(11)).size).toBe(0);
    expect(unitRanks([...tablets(12), { id: 'x', shelf: null, unit: { per: 'τεμ.', value: 1 } }, { id: 'y', shelf: 'home/kitchen/dishwasher', unit: null }]).size).toBe(12);
  });
});
