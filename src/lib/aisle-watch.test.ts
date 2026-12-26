import { describe, expect, it } from 'vitest';
import { countAisles, missingLine, readMissingLine, suspects, watchAisles, watchedAisle, type AisleMemory } from './aisle-watch';

const run = (o: Record<string, number>) => new Map(Object.entries(o));
const none = new Map<string, number>();
const DAY = '2026-12-24';
const yesterday: AisleMemory = { 'Βρεφικά > Πάνες': { items: 270 }, 'Κάβα > Κρασιά': { items: 400 }, 'Περιοδικά': { items: 12 } };

describe('an aisle that stops coming in', () => {
  it('two levels are watched, and an item without an aisle counts nowhere', () => {
    expect(watchedAisle('Τρόφιμα > Ξηροί Καρποί > Φιστίκια')).toBe('Τρόφιμα > Ξηροί Καρποί');
    expect([...countAisles(['Α > Β > Γ', 'Α > Β', null, 'Δ'])]).toEqual([['Α > Β', 2], ['Δ', 1]]);
  });

  it('is reported with what it had, and is remembered until it comes back', () => {
    const night1 = watchAisles(yesterday, run({ 'Κάβα > Κρασιά': 390 }), none, DAY);
    expect(night1.missing).toEqual([{ aisle: 'Βρεφικά > Πάνες', items: 270, now: 0, since: DAY }]);
    const night2 = watchAisles(night1.memory, run({ 'Κάβα > Κρασιά': 395, 'Βρεφικά > Πάνες': 3 }), none, '2026-12-25');
    expect(night2.missing).toEqual([{ aisle: 'Βρεφικά > Πάνες', items: 270, now: 3, since: DAY }]);
    const back = watchAisles(night2.memory, run({ 'Κάβα > Κρασιά': 395, 'Βρεφικά > Πάνες': 268 }), none, '2026-12-26');
    expect(back.missing).toEqual([]);
    expect(back.memory['Βρεφικά > Πάνες']).toEqual({ items: 268 });
  });

  it('a renamed aisle is not a loss: its items are in the run under the new name', () => {
    const now = run({ 'Κάβα > Κρασιά': 400, 'Μωρό > Πάνες': 265 });
    expect(suspects(yesterday, now)).toEqual(['Βρεφικά > Πάνες']);
    const r = watchAisles(yesterday, now, run({ 'Βρεφικά > Πάνες': 260 }), DAY);
    expect(r.missing).toEqual([]);
    expect(r.memory).toEqual({ 'Κάβα > Κρασιά': { items: 400 }, 'Μωρό > Πάνες': { items: 265 } });
  });

  it('a small aisle and an ordinary drop say nothing', () => {
    expect(watchAisles(yesterday, run({ 'Βρεφικά > Πάνες': 150, 'Κάβα > Κρασιά': 400 }), none, DAY).missing).toEqual([]);
  });

  it('after three weeks the store has really closed it', () => {
    const gone: AisleMemory = { 'Χριστούγεννα': { items: 90, missingSince: '2027-01-08' } };
    expect(watchAisles(gone, run({}), none, '2027-01-29').missing).toHaveLength(1);
    expect(watchAisles(gone, run({}), none, '2027-01-30')).toEqual({ missing: [], memory: {} });
  });

  it('the first run has nothing to compare with', () => {
    expect(watchAisles({}, run({ 'Κάβα': 100 }), none, DAY)).toEqual({ missing: [], memory: { 'Κάβα': { items: 100 } } });
  });

  it('the line in the run’s warnings can be read back', () => {
    const m = { aisle: 'Βρεφικά > Πάνες', items: 270, now: 3, since: DAY };
    expect(missingLine(m)).toBe('aisle missing: «Βρεφικά > Πάνες» 3 of 270 items, since 2026-12-24');
    expect(readMissingLine(missingLine(m))).toEqual(m);
    expect(readMissingLine('3 catalog item(s) failed while writing.')).toBeNull();
  });
});
