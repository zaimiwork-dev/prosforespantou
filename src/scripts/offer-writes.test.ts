import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

// Prisma's update()/updateMany()/upsert() move `updated_at`, which is printed to
// shoppers as «ελέγχθηκε …» and decides which offers end. Only importers may
// (AGENTS.md rule 3); everybody else writes through lib/update-offers.mjs or raw SQL.
const IMPORTERS = /^src\/scripts\/(adapters\/[^/]+|lib\/ingest-offers)\.mjs$/;

it('only importers write offers in a way that moves «ελέγχθηκε»', () => {
  const files = (readdirSync('src', { recursive: true }) as string[]).map((f) => `src/${f.replaceAll('\\', '/')}`)
    .filter((f) => /\.(ts|tsx|js|mjs|mts)$/.test(f) && !/\.test\./.test(f) && !IMPORTERS.test(f));
  expect(files.length).toBeGreaterThan(300);
  const wrong = files.filter((f) => readFileSync(f, 'utf8').split('\n')
    .some((line) => !/^\s*(\/\/|\*)/.test(line) && /\bdiscount\.(update|updateMany|updateManyAndReturn|upsert)\(/.test(line)));
  expect(wrong).toEqual([]);
});
