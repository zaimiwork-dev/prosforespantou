import { describe, expect, it } from 'vitest';
import { updateOffers } from './update-offers.mjs';

const fake = () => {
  const calls: { sql: string; args: unknown[][] }[] = [];
  return {
    calls,
    $executeRawUnsafe: async (sql: string, ...args: unknown[][]) => {
      calls.push({ sql, args });
      return args[0].length;
    },
  };
};

describe('updateOffers', () => {
  it('never writes updated_at («ελέγχθηκε» belongs to the importer)', async () => {
    const db = fake();
    await updateOffers(db, [{ id: 'a', hotScore: 12.5 }]);
    expect(db.calls[0].sql).not.toMatch(/updated_at/);
    expect(db.calls[0].args).toEqual([['a'], ['12.5']]);
  });

  it('writes 1,000 offers per statement', async () => {
    const db = fake();
    const n = await updateOffers(db, Array.from({ length: 2500 }, (_, i) => ({ id: `o${i}`, hotScore: i })));
    expect(n).toBe(2500);
    expect(db.calls.map((c) => c.args[0].length)).toEqual([1000, 1000, 500]);
  });

  it('keeps null as null, and dates and booleans readable by Postgres', async () => {
    const db = fake();
    await updateOffers(db, [
      { id: 'a', baselineAt: new Date('2026-12-22T01:02:03.000Z'), isCheapestInCluster: false },
      { id: 'b', baselineAt: null, isCheapestInCluster: true },
    ]);
    expect(db.calls[0].args.slice(1)).toEqual([['2026-12-22T01:02:03.000Z', null], ['false', 'true']]);
  });

  it('refuses a field it does not know or a missing value, and does nothing for no rows', async () => {
    const db = fake();
    await expect(updateOffers(db, [{ id: 'a', updatedAt: 'x' }])).rejects.toThrow(/updatedAt/);
    await expect(updateOffers(db, [{ id: 'a', hotScore: 1 }, { id: 'b' }])).rejects.toThrow(/b has no hotScore/);
    expect(await updateOffers(db, [])).toBe(0);
    expect(db.calls).toHaveLength(0);
  });
});
