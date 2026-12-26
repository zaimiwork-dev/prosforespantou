import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOUBLES, MAKER_LETTERS, WANTED, ensureIndexes } from './ensure-indexes.mjs';

type Index = { valid: boolean; def: string; mb: number };

// A database that knows only its indexes; every CREATE and DROP is carried out on them.
function fake(start: Record<string, Partial<Index>>) {
  const indexes = new Map(Object.entries(start).map(([n, i]) => [n, { valid: true, def: '', mb: 1, ...i }]));
  const ran: string[] = [];
  const query = async (sql: string, params?: unknown[]) => {
    if (sql.startsWith('select')) { const i = indexes.get(String(params![0])); return i ? [i] : []; }
    ran.push(sql.split('"')[0].trim() + ' ' + sql.split('"')[1]);
    if (sql.startsWith('DROP')) indexes.delete(sql.split('"')[1]);
    if (sql.startsWith('CREATE')) indexes.set(sql.split('"')[1], { valid: true, def: WANTED.find((w) => w.name === sql.split('"')[1])!.has, mb: 1 });
    return [];
  };
  return { indexes, ran, query };
}
const LIVE = { discounts_is_active_valid_until_idx: {}, discounts_supermarket_source_chain_itemcode_key: {}, ...Object.fromEntries(DOUBLES.map((d) => [d.name, {}])) };
const quiet = { log: () => {} };

describe('ensure-indexes', () => {
  it('folds the maker letter for letter as the query of «Τα βασικά»', () => {
    const source = readFileSync('src/actions/get-active-deals.ts', 'utf8');
    expect(source).toContain(`translate(upper(p.brand), ${MAKER_LETTERS})`);
  });

  it('changes nothing without APPLY=1', async () => {
    const db = fake(LIVE);
    await ensureIndexes(db.query, quiet);
    expect(db.ran).toEqual([]);
  });

  it('creates the missing, drops the doubles, and a second run does nothing', async () => {
    const db = fake(LIVE);
    expect(await ensureIndexes(db.query, { apply: true, ...quiet })).toBe(true);
    expect(WANTED.every((w) => db.indexes.has(w.name))).toBe(true);
    expect(DOUBLES.some((d) => db.indexes.has(d.name))).toBe(false);
    db.ran.length = 0;
    expect(await ensureIndexes(db.query, { apply: true, ...quiet })).toBe(true);
    expect(db.ran).toEqual([]);
  });

  it('builds again what an interrupted run left half built', async () => {
    const db = fake({ ...LIVE, products_maker_idx: { valid: false, def: WANTED[0].has } });
    await ensureIndexes(db.query, { apply: true, ...quiet });
    expect(db.ran.slice(0, 2)).toEqual(['DROP INDEX CONCURRENTLY IF EXISTS public. products_maker_idx', 'CREATE INDEX CONCURRENTLY products_maker_idx']);
  });

  it('keeps a double whose stand-in is missing, and says so by failing', async () => {
    const { discounts_is_active_valid_until_idx: _gone, ...rest } = LIVE;
    const db = fake(rest);
    expect(await ensureIndexes(db.query, { apply: true, ...quiet })).toBe(false);
    expect(db.indexes.has('discounts_is_active_valid_until_hot_score_idx')).toBe(true);
  });

  it('is what the schema says', () => {
    const schema = readFileSync('prisma/schema.prisma', 'utf8');
    const model = (name: string) => schema.split(`model ${name} {`)[1].split('\n}')[0];
    expect(model('ChainProductMapping')).toContain('@@index([productId, supermarket])');
    expect(model('ChainProductMapping')).not.toContain('@@index([productId])');
    expect(model('Discount')).not.toMatch(/@@index\(\[(supermarket|isActive, validUntil, hotScore)\]\)/);
  });
});
