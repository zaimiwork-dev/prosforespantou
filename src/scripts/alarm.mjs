// The owner's alarm: looks at everything a shopper depends on and writes to the
// owner only when something is really broken (rules and words: lib/alarm).
//
// The last job of data-check.yml: around 13:30 in Athens, started by Vercel, and
// once more in the evening, when GitHub's own late timer gets to it. That second
// look still works when Vercel stops starting things; the other way round, Vercel
// notices when this script stops (api/cron/dispatch).
//
//   node src/scripts/alarm.mjs              look, tell what is new, remember it
//   DRY_RUN=1 node src/scripts/alarm.mjs    look and print; sends and writes nothing
//
// Env: OWNER_EMAIL, RESEND_API_KEY, EMAIL_FROM. FINDINGS = findings.json of the
// data check, CHECK_RESULT = how that job ended (neither: it did not run now).
// A message that cannot be sent turns the run red, and GitHub writes instead.
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

import fs from 'node:fs';
import { JOBS, aisleTroubles, brokenCheck, checkLooked, checkWasDue, emptyStores, feedTroubles, findingTroubles, jobTroubles, keyTroubles, ownerMail, silentApp, spaceTroubles } from '../lib/alarm.ts';
import { readMissingLine } from '../lib/aisle-watch.ts';
import { fetchFeedHealth } from '../lib/pipeline-health.ts';
import { sendOwnerMail } from '../lib/email.ts';
import { tellOwner } from '../lib/tell-owner.ts';

const { default: prisma } = await import('../lib/prisma.ts');
const { withDbRetry } = await import('./lib/ingest-offers.mjs');

const DRY_RUN = process.env.DRY_RUN === '1';
const BASE = (process.env.BASE || 'https://prosforespantou.gr').replace(/\/$/, '');
const now = new Date();
const say = (s) => console.log(s);

/** The offers per store as the app gives them, or null after three tries. */
async function askTheApp() {
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 20_000));
    try {
      const res = await fetch(`${BASE}/api/v1/meta?_w=${Date.now()}`, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'prosforespantou-alarm' } });
      const { chains = [] } = await res.json();
      const shown = Object.fromEntries(chains.map((c) => [c.id, c.offers ?? 0]));
      if (res.ok && Object.values(shown).some((n) => n > 0)) return shown;
      say(`the app answered ${res.status} with ${chains.length} stores`);
    } catch (e) { say(`the app did not answer: ${e.message}`); }
  }
  return null;
}

const troubles = [];
const looked = [];
/** One question that fails must not hide the answers to the others. */
async function look(groups, ask, name = groups.join(', ')) {
  try {
    const found = await withDbRetry(name, ask);
    troubles.push(...found);
    looked.push(...groups);
    say(`${name}: ${found.length ? found.map((t) => t.title).join(' | ') : 'fine'}`);
  } catch (e) { say(`could not look at ${name}: ${e.message}`); }
}

/** What the data check of this run has written, null when it did not get that far. */
function checkReport() {
  try { return JSON.parse(fs.readFileSync(process.env.FINDINGS, 'utf8')); } catch { return null; }
}

async function run() {
  const shown = await askTheApp();
  await look(['app'], async () => silentApp(shown !== null));

  let feeds;
  try {
    feeds = await withDbRetry('feeds', () => fetchFeedHealth(prisma, now));
  } catch (e) {
    // Without the database there is no memory either: told twice a day while it lasts.
    say(`the database does not answer: ${e.message}`);
    const mail = ownerMail({
      fresh: [...troubles, { id: 'app:database', title: 'The database does not answer', text: 'Without it the app shows no offers.', todo: 'Open prosforespantou.gr on your phone. If it stays empty, open Claude on the laptop and write: «the database is down»' }],
      still: [], over: [],
    });
    say(`\n${mail.subject}\n\n${mail.text}`);
    return DRY_RUN ? null : (await sendOwnerMail(mail)).error ?? null;
  }

  await look(['offers', 'prices'], async () => feedTroubles(feeds, now));
  if (shown) await look(['few'], async () => emptyStores(shown, feeds));
  // A catalogue that was not read to the end does not count its aisles (ingest-catalog): none of them is «back».
  const read = feeds.filter((f) => f.spec.source === 'catalog' && f.lastRun);
  await look(read.filter((f) => f.lastRun.healthOk).map((f) => `aisles:${f.spec.chain}`), async () => aisleTroubles(read
    .map((f) => ({ chain: f.spec.chain, missing: f.lastRun.warnings.map(readMissingLine).filter(Boolean) })), now), 'aisles');
  await look(['job'], async () => {
    const marks = await prisma.scraperState.findMany({ where: { key: { startsWith: 'done.' } } });
    const done = Object.fromEntries(marks.map((m) => [m.key.slice(5), m.updatedAt]));
    for (const job of Object.keys(JOBS)) {
      say(`  ${job}: ${done[job]?.toISOString() ?? 'no mark yet'}`);
      // Its time starts now, or a job that never goes through would never be told.
      if (!done[job] && !DRY_RUN) await prisma.scraperState.create({ data: { key: `done.${job}`, value: now.toISOString(), note: 'first seen by the alarm' } });
    }
    return jobTroubles(done, now);
  });
  await look(['space'], async () => {
    const [{ mb }] = await prisma.$queryRaw`SELECT pg_database_size(current_database())::float8 / 1048576 AS mb`;
    say(`  database: ${Math.round(mb)} MB`);
    return spaceTroubles(mb);
  });
  await look(['key'], async () => {
    const ends = new Date((await prisma.scraperState.findUnique({ where: { key: 'github.key' } }))?.value ?? NaN);
    say(`  the key ends: ${Number.isNaN(ends.getTime()) ? 'not known' : ends.toISOString()}`);
    return keyTroubles(Number.isNaN(ends.getTime()) ? null : ends, now);
  });

  const report = checkReport();
  if (report) {
    await look(checkLooked(report.unread), async () => findingTroubles(report.findings), 'the data check');
  } else if (checkWasDue(process.env.CHECK_RESULT)) {
    await look(['look'], async () => brokenCheck(false));
  }

  const { mail, error } = await tellOwner(prisma, troubles, looked, now, DRY_RUN);
  if (!DRY_RUN) {
    const value = now.toISOString();
    await prisma.scraperState.upsert({ where: { key: 'done.alarm' }, update: { value }, create: { key: 'done.alarm', value } });
  }
  say(mail ? `\n${DRY_RUN ? 'would tell' : error ? `COULD NOT TELL (${error})` : 'told'} the owner:\n\n${mail.subject}\n\n${mail.text}` : '\nnothing new to tell');
  return error ?? null;
}

const failed = await run().catch((e) => e.message);
await prisma.$disconnect().catch(() => {});
if (failed) {
  console.log(`::error::alarm: ${failed}`);
  process.exitCode = 1;
}
