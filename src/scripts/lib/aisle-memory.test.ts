import { describe, expect, it } from 'vitest';
import { checkAisles } from './aisle-memory.mjs';

// The two tables it touches, in memory.
function fake(known: { code: string; aisle: string }[] = []) {
  const state = new Map<string, { value: string; note: string | null }>();
  let asked = 0;
  return {
    state,
    asked: () => asked,
    scraperState: {
      findUnique: async ({ where }: { where: { key: string } }) => state.get(where.key) ?? null,
      upsert: async ({ where, create }: { where: { key: string }; create: { value: string; note: string | null } }) => { state.set(where.key, { value: create.value, note: create.note }); },
    },
    $queryRawUnsafe: async () => { asked++; return known; },
  };
}
const items = (aisle: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ chainItemcode: `${from + i}`, aisle }));

describe('the aisles a store had last night', () => {
  it('the first run only remembers; a whole read afterwards asks nothing more', async () => {
    const db = fake();
    expect(await checkAisles(db, 'ab', [...items('Βρεφικά', 270), ...items('Κάβα', 400, 1000)], '2026-12-23')).toEqual([]);
    expect(await checkAisles(db, 'ab', [...items('Βρεφικά', 268), ...items('Κάβα', 401, 1000)], '2026-12-24')).toEqual([]);
    expect(JSON.parse(db.state.get('aisles.ab')!.value)).toEqual({ 'Βρεφικά': { items: 268 }, 'Κάβα': { items: 401 } });
    expect(db.asked()).toBe(0);
  });

  it('an aisle that did not come in is a warning', async () => {
    const db = fake(items('Βρεφικά', 270).map((i) => ({ code: i.chainItemcode, aisle: i.aisle })));
    await checkAisles(db, 'ab', [...items('Βρεφικά', 270), ...items('Κάβα', 400, 1000)], '2026-12-23');
    expect(await checkAisles(db, 'ab', items('Κάβα', 400, 1000), '2026-12-24')).toEqual(['aisle missing: «Βρεφικά» 0 of 270 items, since 2026-12-24']);
    expect(db.state.get('aisles.ab')!.note).toBe('1 missing');
  });

  it('an aisle with a new name is not', async () => {
    const db = fake(items('Βρεφικά', 270).map((i) => ({ code: i.chainItemcode, aisle: i.aisle })));
    await checkAisles(db, 'ab', items('Βρεφικά', 270), '2026-12-23');
    expect(await checkAisles(db, 'ab', items('Μωρό', 270), '2026-12-24')).toEqual([]);
  });

  it('a store that gives no aisles is left alone, and a broken memory starts again', async () => {
    const db = fake();
    expect(await checkAisles(db, 'lidl', [{ chainItemcode: '1' }], '2026-12-24')).toEqual([]);
    expect(db.state.size).toBe(0);
    db.state.set('aisles.ab', { value: '{oops', note: null });
    expect(await checkAisles(db, 'ab', items('Κάβα', 40), '2026-12-24')).toEqual([]);
  });
});
