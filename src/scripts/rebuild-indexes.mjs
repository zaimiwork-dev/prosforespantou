// Finds database indexes that have swollen, and rebuilds them.
//
// Why: every change to an offer leaves a dead entry behind in each of its
// indexes. On 2026-12-22 five indexes of `discounts` took 71 MB where 9 MB is
// enough, on a free plan that ends at 500 MB. Rebuilding deletes no data, and
// CONCURRENTLY keeps the site reading and writing meanwhile.
//
//   node src/scripts/rebuild-indexes.mjs                     list only
//   APPLY=1 node src/scripts/rebuild-indexes.mjs             rebuild what is listed
//   APPLY=1 ONLY=<index>,<index> node src/scripts/rebuild-indexes.mjs
//
// Not during imports: an index waits for the open transactions of its table.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const APPLY = process.env.APPLY === '1';
const ONLY = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const MIN_MB = 5; // smaller ones are not worth the work
const SWOLLEN = 3; // times the size it should have

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
const mb = (bytes) => (Number(bytes) / 1e6).toFixed(1);
const databaseSize = async () => (await client.query('select pg_database_size(current_database()) s')).rows[0].s;

// What a full b-tree needs: an 8-byte entry header, a 4-byte pointer and the key
// (rounded up to 8), pages 90% full. Repeated values are stored once, so the
// real figure is often lower: this never calls a healthy index swollen.
const { rows } = await client.query(`
  select i.relname as name, t.relname as tbl, pg_relation_size(i.oid) as size, x.indisvalid as valid,
         t.reltuples * (12 + 8 * ceil(sum(coalesce(s.avg_width, 16)) / 8.0)) / 0.9 as needed
  from pg_index x
  join pg_class i on i.oid = x.indexrelid
  join pg_class t on t.oid = x.indrelid
  join pg_am am on am.oid = i.relam and am.amname = 'btree'
  join pg_attribute a on a.attrelid = t.oid and a.attnum = any (x.indkey)
  left join pg_stats s on s.schemaname = 'public' and s.tablename = t.relname and s.attname = a.attname
  where t.relnamespace = 'public'::regnamespace
  group by i.relname, t.relname, i.oid, x.indisvalid, t.reltuples
  order by pg_relation_size(i.oid) desc`);

const picked = rows.filter((r) => (ONLY.length ? ONLY.includes(r.name) : r.size > MIN_MB * 1e6 && r.size > SWOLLEN * r.needed));
const missing = ONLY.filter((n) => !rows.some((r) => r.name === n));
if (missing.length) { console.error(`❌ no such index: ${missing.join(', ')}`); process.exit(1); }

const before = await databaseSize();
console.log(`database ${mb(before)} MB, ${picked.length} index(es) ${APPLY ? 'to rebuild' : 'swollen'}`);
for (const r of picked) {
  const line = `   ${r.tbl}.${r.name}: ${mb(r.size)} MB (needs about ${mb(r.needed)})`;
  if (!APPLY) { console.log(line); continue; }
  const started = Date.now();
  try {
    await client.query(`REINDEX INDEX CONCURRENTLY public."${r.name}"`);
    const { rows: [now] } = await client.query('select pg_relation_size($1::regclass) s', [`public."${r.name}"`]);
    console.log(`${line} → ${mb(now.s)} MB in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  } catch (e) {
    console.error(`   ❌ ${r.name}: ${e.message}`);
    process.exitCode = 1;
  }
}

// An interrupted rebuild leaves an unused half-built copy behind (…_ccnew/_ccold).
const { rows: broken } = await client.query(`select i.relname as name from pg_index x join pg_class i on i.oid = x.indexrelid
  where not x.indisvalid and i.relnamespace = 'public'::regnamespace`);
if (broken.length) {
  console.error(`❌ unfinished index(es), drop them by hand: ${broken.map((b) => b.name).join(', ')}`);
  process.exitCode = 1;
}
if (APPLY) console.log(`database ${mb(before)} → ${mb(await databaseSize())} MB`);
await client.end();
