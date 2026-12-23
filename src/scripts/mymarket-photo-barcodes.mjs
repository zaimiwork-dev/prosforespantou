// My Market barcodes from its own product photos (2026-12-23). My Market gives
// no barcode in its data, and its search was already asked about every barcode
// we hold (barcode-lookup.mjs), but most product pages show the back of the
// pack (lib/mymarket-photos).
//
//   LINKS_FILE=links.json node src/scripts/mymarket-photo-barcodes.mjs
//   STATE_FILE=trial.json LINKS_FILE=links.json node …   # a trial: remembers in a file, writes nothing to the database
//
// LINKS_FILE: { item code: product page }, written by mymarket-catalog.mjs, which
// walks every list page just before this (same workflow job). Only product pages
// and photos are read, never the site's search: its robots.txt asks for that.
// One request at a time, PACE_MS apart; a 403/429 ends the run, never retried around.
//
// Photos are read in memory and dropped. What was read in them stays in
// photo_checks, so an item is asked again only after RECHECK_DAYS; what counts as
// its barcode is decided by the same rules as for Σκλαβενίτης (lib/photo-barcode-save).
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const { envInt, fetchWithBackoff, sleep } = await import('./lib/polite-http.mjs');
const CHAIN = 'mymarket';
const LINKS_FILE = process.env.LINKS_FILE;
const STATE_FILE = process.env.STATE_FILE || null;
const LIMIT = envInt('LIMIT', 100_000);
const MAX_MINUTES = envInt('MAX_MINUTES', 75);
const PACE_MS = envInt('PACE_MS', 1200);
const RECHECK_DAYS = envInt('RECHECK_DAYS', 90);
const MAX_PHOTOS_PER_ITEM = 5;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
};

class Blocked extends Error {}

async function run() {
  if (!LINKS_FILE || !fs.existsSync(LINKS_FILE)) throw new Error('LINKS_FILE is missing: run mymarket-catalog.mjs with the same LINKS_FILE first');
  const links = JSON.parse(fs.readFileSync(LINKS_FILE, 'utf8'));
  const { default: prisma } = await import('../lib/prisma.ts');
  const { readPhotoBarcodes } = await import('./lib/photo-barcode.mjs');
  const { parseMyMarketPhotos } = await import('./lib/mymarket-photos.mjs');
  const { savePhotoBarcodes } = await import('./lib/photo-barcode-save.mjs');

  // ── What was checked before ──
  const state = new Map(); // code → { checkedAt, photos }
  if (STATE_FILE) {
    if (fs.existsSync(STATE_FILE)) for (const [c, s] of Object.entries(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')))) state.set(c, s);
  } else {
    for (const r of await prisma.$queryRawUnsafe(`SELECT chain_itemcode AS code, checked_at AS "checkedAt", photos FROM photo_checks WHERE chain = $1`, CHAIN)) state.set(r.code, r);
  }
  const unsaved = [];
  async function save() {
    const codes = unsaved.splice(0);
    if (STATE_FILE) { fs.writeFileSync(STATE_FILE, JSON.stringify(Object.fromEntries(state))); return; }
    if (!codes.length) return;
    await prisma.$executeRawUnsafe(
      `INSERT INTO photo_checks (chain, chain_itemcode, photos, checked_at)
       SELECT $1, v.code, v.photos::jsonb, CURRENT_TIMESTAMP FROM unnest($2::text[], $3::text[]) AS v(code, photos)
       ON CONFLICT (chain, chain_itemcode) DO UPDATE SET photos = EXCLUDED.photos, checked_at = EXCLUDED.checked_at`,
      CHAIN, codes, codes.map((c) => JSON.stringify(state.get(c).photos)));
  }

  // ── Which items: on the shelves now, no barcode we can prove; offers first ──
  const items = await prisma.$queryRawUnsafe(`
    SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name,
      EXISTS (SELECT 1 FROM discounts d WHERE d.supermarket = $1 AND d.chain_itemcode = m.chain_itemcode AND d.is_active) AS "onOffer"
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.supermarket = $1
      AND NOT EXISTS (SELECT 1 FROM item_barcodes b WHERE b.chain = $1 AND b.chain_itemcode = m.chain_itemcode
                      AND b.source NOT IN ('inferred', 'photo'))`, CHAIN);
  const nameOf = new Map(items.map((i) => [i.code, i.name]));
  const isDue = (s) => !s || (!s.photos.some((p) => p.codes.length) && Date.now() - new Date(s.checkedAt).getTime() > RECHECK_DAYS * 864e5);
  const todo = items.filter((i) => links[i.code] && isDue(state.get(i.code)))
    .sort((a, b) => Number(!!state.get(a.code)) - Number(!!state.get(b.code)) || Number(b.onOffer) - Number(a.onOffer) || a.code.localeCompare(b.code));
  console.log(`🔎 My Market items without a provable barcode: ${items.length}; checked before: ${state.size}; to check now: ${Math.min(todo.length, LIMIT)} of ${todo.length} (budget ${MAX_MINUTES} min)`);

  // ── Read ──
  const started = Date.now();
  const tally = { items: 0, photos: 0, noBack: 0, withBarcode: 0, otherItem: 0, errors: 0 };
  let nextAt = 0;
  let failedInARow = 0;
  let stopReason = null;
  // The pause runs from one request's start to the next: reading a photo overlaps the wait.
  async function get(url, label) {
    await sleep(Math.max(0, nextAt - Date.now()));
    nextAt = Date.now() + PACE_MS;
    const res = await fetchWithBackoff(url, { headers: HEADERS }, { label });
    if (res.status === 403 || res.status === 429) throw new Blocked(`HTTP ${res.status} on ${label}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${label}`);
    return res;
  }
  for (const it of todo.slice(0, LIMIT)) {
    if (Date.now() - started > MAX_MINUTES * 60_000) { stopReason = `time budget (${MAX_MINUTES} min)`; break; }
    try {
      const page = await get(links[it.code], `item ${it.code}`);
      const found = page ? parseMyMarketPhotos(await page.text()) : { code: null, photos: [] };
      // The link was read minutes ago, but the photos must be this item's.
      if (found.code !== it.code) { tally.otherItem++; continue; }
      const photos = [];
      for (const url of found.photos.slice(0, MAX_PHOTOS_PER_ITEM)) {
        const res = await get(url, `photo of ${it.code}`);
        if (!res) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        tally.photos++;
        photos.push({ sha1: crypto.createHash('sha1').update(buf).digest('hex'), ...(await readPhotoBarcodes(buf)) });
        if (photos.at(-1).codes.length) break;
      }
      state.set(it.code, { checkedAt: new Date().toISOString(), photos });
      unsaved.push(it.code);
      tally.items++;
      failedInARow = 0;
      if (!found.photos.length) tally.noBack++;
      if (photos.some((p) => p.codes.length)) tally.withBarcode++;
      if (tally.items % 25 === 0) await save();
      if (tally.items % 100 === 0) console.log(`   ${tally.items} checked · ${tally.photos} photos · ${tally.withBarcode} with a barcode · ${Math.round((Date.now() - started) / 60_000)} min`);
    } catch (e) {
      if (e instanceof Blocked) { stopReason = `My Market refused (${e.message}) — stopped, not retried`; break; }
      tally.errors++;
      console.log(`   ⚠ ${it.code}: ${e.message}`);
      if (++failedInARow >= 5) { stopReason = '5 failures in a row'; break; }
    }
  }
  await save();
  console.log(`📷 ${JSON.stringify(tally)}, ${Math.round((Date.now() - started) / 60_000)} min${stopReason ? ` — stopped: ${stopReason}` : ''}`);

  // An item that got a barcode from the store itself since, or left the shelves,
  // is not in `items`: its photo row stays as it is.
  const checked = [...state].filter(([code]) => nameOf.has(code)).map(([code, s]) => ({ code, name: nameOf.get(code), photos: s.photos }));
  await savePhotoBarcodes(prisma, { chain: CHAIN, checked, reviewFile: process.env.REVIEW_FILE, dryRun: !!STATE_FILE });
  await prisma.$disconnect();
  if (stopReason && !stopReason.startsWith('time budget')) process.exitCode = 1;
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
