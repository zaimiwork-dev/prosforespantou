// Closes Supabase's public web route (the Data API, /rest/v1) to our tables.
//
// Why (2026-12-22): every table in `public` had row security OFF and gave the
// `anon` / `authenticated` roles full read + write, so anyone holding the
// project's publishable key could read or delete everything. The site, the app's
// API and the importers connect as `postgres` (table owner), which row security
// does not restrict, so nothing of ours needs these rights.
//
//   node src/scripts/lock-public-api.mjs            check only; exit 1 if a table is open
//   APPLY=1 node src/scripts/lock-public-api.mjs    turn row security on + take the rights away
//
// Run it again after adding a table: row security is off on a new one. Since
// 2026-12-25 APPLY also takes away the rights Supabase hands out with every table
// we create, so a new one is not open until somebody remembers. One short transaction per table with a lock timeout, so a running
// import is never blocked for long.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const APPLY = process.env.APPLY === '1';
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: dbSsl(),
  connectionTimeoutMillis: 20_000,
});

const STATE = `
  select t.tablename as name, t.rowsecurity as rls, t.tableowner = current_user as owned,
         exists (
           select 1 from unnest(array['anon', 'authenticated']) as r(role),
                         unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) as p(priv)
           where has_table_privilege(r.role, format('public.%I', t.tablename), p.priv)
         ) as reachable
  from pg_tables t where t.schemaname = 'public' order by 1`;
const isOpen = (t) => !t.rls || t.reachable;

async function lockTable(name) {
  const table = `public.${pg.escapeIdentifier(name)}`;
  for (let attempt = 1; ; attempt++) {
    try {
      await client.query('begin');
      await client.query("set local lock_timeout = '3s'");
      await client.query(`alter table ${table} enable row level security`);
      await client.query(`revoke all on ${table} from anon, authenticated`);
      await client.query('commit');
      return;
    } catch (error) {
      await client.query('rollback');
      if (error.code !== '55P03' || attempt >= 5) throw error; // 55P03 = lock timeout
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

await client.connect();
try {
  const before = (await client.query(STATE)).rows;
  const open = before.filter(isOpen);
  console.log(`${before.length} tables, ${open.length} open to the public key`);
  if (APPLY) {
    // Row security would shut us out of a table we do not own.
    const foreign = open.filter((t) => !t.owned);
    if (foreign.length) throw new Error(`not owned by us: ${foreign.map((t) => t.name).join(', ')}`);
    for (const t of open) {
      await lockTable(t.name);
      console.log(`  locked ${t.name}`);
    }
    await client.query('alter default privileges in schema public revoke all on tables from anon, authenticated');
  }
  const left = (await client.query(STATE)).rows.filter(isOpen);
  if (left.length) {
    console.error(`❌ open: ${left.map((t) => t.name).join(', ')}`);
    process.exitCode = 1;
  } else {
    console.log('✅ no table is reachable with the public key');
  }
} finally {
  await client.end();
}
