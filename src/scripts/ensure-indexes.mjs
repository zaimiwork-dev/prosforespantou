// The database indexes our heaviest reads miss, and the doubles that only cost.
//
//   node src/scripts/ensure-indexes.mjs            shows what is there, changes nothing
//   APPLY=1 node src/scripts/ensure-indexes.mjs    creates the missing ones, then drops the doubles (safe to repeat)
//
// Deletes no data, and CONCURRENTLY keeps the site reading and writing meanwhile.
// Not during imports: an index waits for the open transactions of its table.
//
// Why (2026-12-25; measured on an in-memory Postgres 17 with made-up rows in our
// sizes: 60,000 products, 88,000 mappings, 17,600 live offers):
//   • «Τα βασικά» asks how many stores sell anything of ~180 makers. It is the
//     heaviest single query of the database (4.9% of its time): it folded every
//     brand and read every mapping. 108 ms → 30 ms with the maker index, and
//     5 ms once the query asks per product (`cross join lateral`).
//   • Counting the stores of every product (the shelf tree) reads 483 pages
//     instead of 2,632: 112 → 43 ms.
//   • hot_score changes for nearly every live offer every night. While an index
//     holds it, each such write adds an entry to ALL indexes of the offer (none
//     of 88,000 test writes avoided it; without that index 77% did, in half the
//     time). It cannot sort by hot_score either: valid_until, a range, comes first.
import { pathToFileURL } from 'node:url';
import { dbSsl } from '../lib/db-ssl.ts';

// makerKey() in SQL, letter for letter as in actions/get-active-deals.ts: with
// any difference Postgres does not use the index. ensure-indexes.test.ts checks it.
export const MAKER_LETTERS = `'ΆΈΉΊΌΎΏΪΫÉÈÊÁÀÂÄÓÒÔÖÚÙÛÜÍÌÎÏÇÑ -.,''’&!+/()®™', 'ΑΕΗΙΟΥΩΙΥEEEAAAAOOOOUUUUIIIICN'`;

/** `has`: what the definition of an existing one must contain; otherwise it is made again. */
export const WANTED = [
  {
    name: 'products_maker_idx', table: 'products',
    on: `((translate(upper(brand), ${MAKER_LETTERS}))) INCLUDE (id, brand) WHERE brand IS NOT NULL`,
    has: MAKER_LETTERS.replace("', '", "'::text, '"),
  },
  { name: 'chain_product_mappings_product_id_supermarket_idx', table: 'chain_product_mappings', on: '(product_id, supermarket)', has: '(product_id, supermarket)' },
];

/** `by`: the index that begins with the same columns and so answers the same questions. */
export const DOUBLES = [
  { name: 'chain_product_mappings_product_id_idx', by: 'chain_product_mappings_product_id_supermarket_idx' },
  { name: 'discounts_is_active_valid_until_hot_score_idx', by: 'discounts_is_active_valid_until_idx' },
  { name: 'discounts_supermarket_idx', by: 'discounts_supermarket_source_chain_itemcode_key' },
];

/** `query(sql, params)` → rows. */
export async function ensureIndexes(query, { apply = false, log = console.log } = {}) {
  const find = async (name) => (await query(`select x.indisvalid as valid, pg_get_indexdef(i.oid) as def, pg_relation_size(i.oid)::float8 / 1e6 as mb
    from pg_class i join pg_index x on x.indexrelid = i.oid
    where i.relname = $1 and i.relnamespace = 'public'::regnamespace`, [name]))[0];
  let failed = false;

  for (const w of WANTED) {
    const have = await find(w.name);
    const good = have?.valid && have.def.includes(w.has);
    if (good) { log(`ok       ${w.name} (${have.mb.toFixed(1)} MB)`); continue; }
    const why = !have ? 'missing' : !have.valid ? 'left half built' : 'has an old definition';
    if (!apply) { log(`create   ${w.name}: ${why}`); continue; }
    if (have) await query(`DROP INDEX CONCURRENTLY IF EXISTS public."${w.name}"`);
    await query(`CREATE INDEX CONCURRENTLY "${w.name}" ON public."${w.table}" ${w.on}`);
    await query(`ANALYZE public."${w.table}"`);
    const now = await find(w.name);
    if (!now?.valid) failed = true;
    log(now?.valid ? `created  ${w.name} (${now.mb.toFixed(1)} MB)` : `❌ ${w.name} was not built`);
  }

  for (const d of DOUBLES) {
    const have = await find(d.name);
    if (!have) { log(`ok       ${d.name}: already gone`); continue; }
    // Never the last one standing: the other must be there and whole.
    if (!(await find(d.by))?.valid) {
      if (apply) failed = true;
      log(`keep     ${d.name}: ${d.by} is not there${apply ? '' : ' yet'}`);
      continue;
    }
    if (!apply) { log(`drop     ${d.name} (${have.mb.toFixed(1)} MB): ${d.by} does the same`); continue; }
    await query(`DROP INDEX CONCURRENTLY IF EXISTS public."${d.name}"`);
    log(`dropped  ${d.name} (${have.mb.toFixed(1)} MB)`);
  }
  return !failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dotenv = (await import('dotenv')).default;
  dotenv.config({ path: '.env.local', quiet: true });
  dotenv.config({ quiet: true });
  const pg = (await import('pg')).default;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
  await client.connect();
  const apply = process.env.APPLY === '1';
  const size = async () => ((await client.query('select pg_database_size(current_database())::float8 / 1e6 as mb')).rows[0].mb).toFixed(1);
  try {
    const before = await size();
    const ok = await ensureIndexes(async (sql, params) => (await client.query(sql, params)).rows, { apply });
    console.log(apply ? `database ${before} → ${await size()} MB` : `database ${before} MB, nothing changed (APPLY=1 to do it)`);
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error('❌ stopped, run it again:', error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
