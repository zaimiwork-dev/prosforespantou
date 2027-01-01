// The database's own timer (pg_cron, free) keeps the app awake: every 5 minutes
// from 05:00 to 01:00 in Athens (winter; an hour later in summer).
//
//   node src/scripts/ensure-keep-awake.mjs            shows what is there, changes nothing
//   APPLY=1 node src/scripts/ensure-keep-awake.mjs    creates the two jobs (safe to repeat)
//   OFF=1 node src/scripts/ensure-keep-awake.mjs      removes them
//
// Why: after a quiet hour the first person to open the app waited 6–10 s
// (measured 2026-12-24). Two things fall asleep: Vercel's server (about 1 s to
// wake) and the free database's memory, 0.5 GB in all: what nobody read for a
// while leaves it, and 2.5 s passed for a read that takes 0.1 s when it is there.
// GitHub's timer came two to five times a day (taken out 2027-01-01). A Vercel
// cron on the free plan runs once a day.
// NOT SWITCHED ON, and not before the cost is measured: every question is computing
// time, and Vercel's free plan has 4 hours in 30 days.
//
//   • keep-app-awake: opens the app's home as a phone does, `ping=1` = answer
//     with a few bytes (pg_net keeps every answer for hours, and the database
//     has little room). At midnight it also builds the new day's lists.
//   • keep-offers-in-memory: reads the running offers, their products and the
//     stores that sell them. A quarter of a second of work.
//
// Switch it off once real visitors keep both awake.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const SITE = 'https://prosforespantou.gr';
const HOURS = '3-22'; // UTC
const JOBS = [
  {
    name: 'keep-app-awake',
    schedule: `*/5 ${HOURS} * * *`,
    sql: `select net.http_get(url := '${SITE}/api/v1/feed?v=2&ping=1&_w=' || extract(epoch from now())::bigint, timeout_milliseconds := 30000)`,
  },
  {
    name: 'keep-offers-in-memory',
    schedule: `2-59/5 ${HOURS} * * *`,
    sql: `select count(d.product_name), count(p.brand), count(m.supermarket) from public.discounts d left join public.products p on p.id = d.product_id left join public.chain_product_mappings m on m.product_id = p.id where d.is_active and d.valid_until > now()`,
  },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
const installed = async () => (await client.query(`select extname from pg_extension where extname in ('pg_cron', 'pg_net')`)).rows.map((r) => r.extname);
const show = async () => {
  const have = await installed();
  console.log('installed:', have.join(', ') || 'neither pg_cron nor pg_net');
  if (!have.includes('pg_cron')) return;
  const { rows } = await client.query(`select j.jobname, j.schedule, j.active,
      (select max(r.start_time)::text from cron.job_run_details r where r.jobid = j.jobid) as last_run,
      (select count(*)::int from cron.job_run_details r where r.jobid = j.jobid and r.status = 'failed' and r.start_time > now() - interval '1 day') as failed_today
    from cron.job j order by 1`);
  console.log(rows.length ? rows.map((r) => `  ${r.jobname}  ${r.schedule}  ${r.active ? 'on' : 'off'}  last ${r.last_run ?? 'never'}  failed today ${r.failed_today}`).join('\n') : '  no jobs');
};
try {
  if (process.env.OFF === '1') {
    if ((await installed()).includes('pg_cron')) await client.query(`select cron.unschedule(jobid) from cron.job where jobname = any($1)`, [JOBS.map((j) => j.name)]);
    console.log('removed');
  } else if (process.env.APPLY === '1') {
    await client.query('BEGIN');
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog');
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions');
    // Same name = same job: a second run replaces it.
    for (const j of JOBS) await client.query('select cron.schedule($1, $2, $3)', [j.name, j.schedule, j.sql]);
    // The history of runs grows by 460 rows a day: a week is enough.
    await client.query('select cron.schedule($1, $2, $3)', ['forget-old-timer-runs', '40 3 * * *', `delete from cron.job_run_details where end_time < now() - interval '7 days'`]);
    await client.query('COMMIT');
    console.log('created');
  } else {
    for (const j of JOBS) console.log(`would run «${j.name}» at ${j.schedule} (UTC):\n    ${j.sql}`);
  }
  await show();
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
