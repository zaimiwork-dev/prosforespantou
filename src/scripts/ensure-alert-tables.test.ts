import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// «chains» was added by hand on 12-09 and never to the script: a database made
// from it (the restore test, a move to another plan) had no product_watches.chains.
it('makes every column the schema has', () => {
  const script = readFileSync('src/scripts/ensure-alert-tables.mjs', 'utf8');
  const schema = readFileSync('prisma/schema.prisma', 'utf8');
  for (const [model, table] of [['ProductWatch', 'product_watches'], ['AppDevice', 'app_devices'], ['ItemBarcode', 'item_barcodes']]) {
    const columns = schema.split(`model ${model} {`)[1].split('\n}')[0].split('\n').map((l) => l.trim())
      .filter((l) => /^\w+\s+(String|Boolean|Int|Float|Decimal|DateTime)\b/.test(l))
      .map((l) => /@map\("(\w+)"\)/.exec(l)?.[1] ?? l.split(/\s+/)[0]);
    const made = script.split(`CREATE TABLE IF NOT EXISTS "${table}"`)[1].split('CONSTRAINT')[0]
      + script.split('\n').filter((l) => l.includes(`ALTER TABLE "${table}" ADD COLUMN`)).join('\n');
    expect(columns.length).toBeGreaterThan(4);
    expect(columns.filter((c) => !made.includes(`"${c}"`)), table).toEqual([]);
  }
});
