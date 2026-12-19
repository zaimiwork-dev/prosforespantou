// Σκλαβενίτης barcodes from its own product photos (owner 2026-12-19: «we need
// to somehow extract the barcode from the supermarkets, one way or another»).
// Σκλαβενίτης publishes no GTIN anywhere (pages, JSON-LD, search: checked
// 12-06 and 12-19), but the back of the pack is among its product photos.
// A 100-item test on 12-19 read 29 barcodes: 13 matched the one we had
// deduced, 0 contradicted it.
//
//   node src/scripts/sklavenitis-photo-barcodes.mjs                 # nightly, on the home PC (run-sklavenitis.ps1)
//   DRY_RUN=1 LIMIT=50 node src/scripts/sklavenitis-photo-barcodes.mjs
//   CODES=1506512,1423252 node src/scripts/sklavenitis-photo-barcodes.mjs
//
// Home PC only: Σκλαβενίτης answers GitHub with 403, photos included (run
// 50531319553). Photos are read in memory and dropped; nothing is stored but
// each photo's fingerprint and the barcodes read in it (STATE_FILE, local).
// One request at a time, PACE_MS apart; a 403/429 ends the run (never
// retried around). Photos 1–5 first (0 is the front of the pack), stopping at
// the first barcode, then photo 0 only when 1–5 showed none.
//
// lib/photo-barcode-rules decides which reads count; the rest go to
// REVIEW_FILE. Accepted reads → item_barcodes source 'photo' (proof, like a
// barcode the store gave: barcode-links and fold-onto-gtin link on it, and the
// deduced barcode for the item is dropped by barcodes-from-verdicts). The
// photo rows of every item in the state file are rebuilt from it each run;
// rows of items the state file does not know are never touched (a lost state
// file costs a re-read, not the barcodes).
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
const LIMIT = num(process.env.LIMIT, Infinity);
const MAX_PHOTOS = num(process.env.MAX_PHOTOS, 4500);
const MAX_MINUTES = num(process.env.MAX_MINUTES, 110);
const PACE_MS = num(process.env.PACE_MS, 1200);
const RECHECK_DAYS = num(process.env.RECHECK_DAYS, 90);
const SIZE = process.env.PHOTO_SIZE || '2160x2160';
const CODES = (process.env.CODES || '').split(',').map((s) => s.trim()).filter(Boolean);
const STATE_FILE = process.env.STATE_FILE || 'logs/sklavenitis/photo-state.json';
const REVIEW_FILE = process.env.REVIEW_FILE || 'logs/sklavenitis/photo-review.json';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const photoUrl = (code, n) => `https://www.sklavenitis.gr/images/${SIZE}/1/jpg/files/products/${encodeURIComponent(code)}/${n}.jpg`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return s && typeof s.items === 'object' ? s : { version: 1, items: {} };
  } catch {
    return { version: 1, items: {} };
  }
}
function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(`${STATE_FILE}.tmp`, JSON.stringify(state));
  fs.renameSync(`${STATE_FILE}.tmp`, STATE_FILE);
}

class Blocked extends Error {}

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { decidePhotoBarcodes } = await import('../lib/photo-barcode-rules.ts');
  const { isUniversalGtin } = await import('../lib/gtin.ts');
  const { readPhotoBarcodes } = await import('./lib/photo-barcode.mjs');

  const state = loadState();
  // Σκλαβενίτης items sold in the last 30 days that have no barcode we can
  // prove (none from a source other than a deduction or these photos).
  const items = await prisma.$queryRawUnsafe(`
    SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name,
      EXISTS (SELECT 1 FROM discounts d WHERE d.supermarket = 'sklavenitis' AND d.chain_itemcode = m.chain_itemcode AND d.is_active) AS "onOffer"
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.supermarket = 'sklavenitis'
      AND EXISTS (SELECT 1 FROM price_snapshots s WHERE s.product_id = m.product_id AND s.supermarket = 'sklavenitis'
                  AND coalesce(s.last_seen_at, s.recorded_at) > now() - interval '30 days')
      AND NOT EXISTS (SELECT 1 FROM item_barcodes b WHERE b.chain = 'sklavenitis' AND b.chain_itemcode = m.chain_itemcode
                      AND b.source NOT IN ('inferred', 'photo'))`);
  const nameOf = new Map(items.map((i) => [i.code, i.name]));
  // Order: never checked (offers first — owner 11-23: offers are the point),
  // then items whose photos showed no barcode RECHECK_DAYS ago (photos change).
  const due = (s) => !s.photos.some((p) => p.codes.length) && Date.now() - Date.parse(s.checkedAt) > RECHECK_DAYS * 864e5;
  const todo = CODES.length
    ? CODES.map((code) => ({ code, name: nameOf.get(code) ?? state.items[code]?.name ?? code, onOffer: false }))
    : [
      ...items.filter((i) => !state.items[i.code]).sort((a, b) => Number(b.onOffer) - Number(a.onOffer) || a.code.localeCompare(b.code)),
      ...items.filter((i) => state.items[i.code] && due(state.items[i.code])),
    ];
  console.log(`🔎 Σκλαβενίτης items without a provable barcode: ${items.length}; already checked: ${Object.keys(state.items).length}; to check now: ${Math.min(todo.length, LIMIT)} (budget ${MAX_PHOTOS} photos / ${MAX_MINUTES} min, ${SIZE})`);

  // ── Read photos ──
  const started = Date.now();
  let nextAt = 0;
  const tally = { items: 0, photos: 0, bytes: 0, withBarcode: 0, errors: 0 };
  let failedInARow = 0;
  let stopReason = null;
  // The pause runs from one request's START to the next, so reading a photo
  // overlaps the wait.
  async function getPhoto(code, n) {
    const wait = nextAt - Date.now();
    if (wait > 0) await sleep(wait);
    nextAt = Date.now() + PACE_MS;
    const res = await fetch(photoUrl(code, n), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (res.status === 403 || res.status === 429) throw new Blocked(`HTTP ${res.status} on ${code}/${n}`);
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${code}/${n}`);
    const buf = Buffer.from(await res.arrayBuffer());
    tally.photos++;
    tally.bytes += buf.length;
    return buf;
  }
  async function readOne(code, n) {
    const buf = await getPhoto(code, n);
    if (!buf) return null;
    const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
    const { codes, hits } = await readPhotoBarcodes(buf);
    return { n, sha1, codes, hits };
  }

  for (const it of todo.slice(0, LIMIT)) {
    if (tally.photos >= MAX_PHOTOS) { stopReason = `photo budget (${MAX_PHOTOS})`; break; }
    if (Date.now() - started > MAX_MINUTES * 60_000) { stopReason = `time budget (${MAX_MINUTES} min)`; break; }
    try {
      const photos = [];
      for (const n of [1, 2, 3, 4, 5]) {
        const p = await readOne(it.code, n);
        if (!p) break;
        photos.push(p);
        if (p.codes.length) break;
      }
      if (!photos.some((p) => p.codes.length)) {
        const p = await readOne(it.code, 0);
        if (p) photos.push(p);
      }
      state.items[it.code] = { name: it.name, checkedAt: new Date().toISOString(), photos };
      tally.items++;
      failedInARow = 0;
      const codes = [...new Set(photos.flatMap((p) => p.codes))];
      if (codes.length) tally.withBarcode++;
      if (CODES.length || tally.items % 50 === 0) {
        console.log(`   ${tally.items} checked · ${tally.photos} photos · ${tally.withBarcode} with a barcode · ${Math.round((Date.now() - started) / 60_000)} min${CODES.length ? ` | ${it.code} ${codes.join(',') || '—'} ${it.name}` : ''}`);
      }
      if (tally.items % 25 === 0 && !DRY_RUN) saveState(state);
    } catch (e) {
      if (e instanceof Blocked) { stopReason = `Σκλαβενίτης refused (${e.message}) — stopped, not retried`; break; }
      tally.errors++;
      console.log(`   ⚠ ${it.code}: ${e.message}`);
      if (++failedInARow >= 5) { stopReason = '5 failures in a row'; break; }
    }
  }
  if (!DRY_RUN) saveState(state);
  console.log(`📷 checked ${tally.items} items, ${tally.photos} photos (${(tally.bytes / 1e6).toFixed(0)} MB, not kept), ${tally.withBarcode} with a barcode, ${tally.errors} errors, ${Math.round((Date.now() - started) / 60_000)} min${stopReason ? ` — stopped: ${stopReason}` : ''}`);

  // ── Decide over everything ever checked ──
  // Codes are kept as read (EAN-13; a UPC-A comes back with its leading 0).
  const checked = Object.entries(state.items).map(([code, s]) => ({ code, name: nameOf.get(code) ?? s.name, photos: s.photos }));
  const read = [...new Set(checked.flatMap((c) => c.photos.flatMap((p) => p.codes)))].filter(isUniversalGtin);
  // Other stores' names for each code — a 12-digit UPC row matches its 13-digit read.
  const alt = (b) => (b.length === 13 && b.startsWith('0') ? b.slice(1) : b);
  const otherRows = read.length ? await prisma.$queryRawUnsafe(
    `SELECT DISTINCT barcode, name FROM item_barcodes
     WHERE barcode = ANY ($1::text[]) AND chain <> 'sklavenitis' AND source NOT IN ('inferred', 'photo')`,
    [...new Set([...read, ...read.map(alt)])]) : [];
  const othersOf = new Map();
  for (const b of read) othersOf.set(b, otherRows.filter((r) => r.barcode === b || r.barcode === alt(b)).map((r) => r.name));
  const deducedOf = new Map();
  for (const r of await prisma.$queryRawUnsafe(`SELECT chain_itemcode AS code, barcode FROM item_barcodes WHERE source = 'inferred' AND chain = 'sklavenitis' AND chain_itemcode IS NOT NULL`)) {
    deducedOf.set(r.code, (deducedOf.get(r.code) ?? new Set()).add(r.barcode));
  }
  const { accepted, held } = decidePhotoBarcodes({ items: checked, othersOf, deducedOf });
  const sold = accepted.filter((a) => othersOf.get(a.barcode)?.length).length;
  const confirms = accepted.filter((a) => deducedOf.get(a.code)?.has(a.barcode)).length;
  const reasons = {};
  for (const h of held) { const k = h.reason.replace(/«.*»|item [\d, ]+|\d{8,}(, \d{8,})*/g, '…').trim(); reasons[k] = (reasons[k] || 0) + 1; }
  console.log(`✅ barcodes accepted: ${accepted.length} of ${checked.length} items checked (${sold} sold in other stores too; ${confirms} confirm the deduced barcode, ${accepted.length - confirms} new)`);
  console.log(`   held for review: ${held.length} ${JSON.stringify(reasons)}`);
  for (const a of [...accepted].sort(() => Math.random() - 0.5).slice(0, 8)) {
    console.log(`     ${a.code} ${a.barcode} «${a.name}»${othersOf.get(a.barcode)?.length ? ` = «${othersOf.get(a.barcode)[0]}»` : ''}`);
  }
  for (const h of held.slice(0, 8)) console.log(`     ✋ ${h.code} ${h.barcodes.join(',')} «${h.name}» — ${h.reason}`);
  fs.mkdirSync(path.dirname(REVIEW_FILE), { recursive: true });
  fs.writeFileSync(REVIEW_FILE, JSON.stringify(held, null, 1));

  // ── Rebuild this store's photo rows for the items in the state file ──
  const existing = await prisma.$queryRawUnsafe(
    `SELECT source_item_id AS code, barcode FROM item_barcodes WHERE source = 'photo' AND chain = 'sklavenitis'`);
  const want = new Map(accepted.map((a) => [a.code, a]));
  const stale = existing.filter((e) => state.items[e.code] && want.get(e.code)?.barcode !== e.barcode);
  const had = new Set(existing.map((e) => `${e.code}#${e.barcode}`));
  const fresh = accepted.filter((a) => !had.has(`${a.code}#${a.barcode}`));
  console.log(`   item_barcodes 'photo': ${existing.length} now → ${fresh.length} new, ${stale.length} dropped`);
  if (DRY_RUN) {
    console.log('🏁 photo barcodes done (DRY_RUN — nothing written)');
    await prisma.$disconnect();
    return;
  }
  await prisma.$transaction(async (tx) => {
    if (stale.length) {
      await tx.$executeRawUnsafe(`DELETE FROM item_barcodes b USING unnest($1::text[], $2::text[]) AS v(code, barcode)
        WHERE b.source = 'photo' AND b.chain = 'sklavenitis' AND b.source_item_id = v.code AND b.barcode = v.barcode`,
      stale.map((e) => e.code), stale.map((e) => e.barcode));
    }
    for (let i = 0; i < accepted.length; i += 1000) {
      const chunk = accepted.slice(i, i + 1000);
      await tx.$executeRawUnsafe(`INSERT INTO item_barcodes (source, chain, source_item_id, name, barcode, chain_itemcode, matched_via)
        SELECT 'photo', 'sklavenitis', v.code, v.name, v.barcode, v.code, 'photo'
        FROM unnest($1::text[], $2::text[], $3::text[]) AS v(code, name, barcode)
        ON CONFLICT (source, chain, source_item_id, barcode) DO UPDATE SET name = EXCLUDED.name, last_seen_at = CURRENT_TIMESTAMP`,
      chunk.map((a) => a.code), chunk.map((a) => a.name), chunk.map((a) => a.barcode));
    }
  }, { timeout: 120_000, maxWait: 30_000 });
  console.log(`🏁 photo barcodes done: ${accepted.length} kept, ${fresh.length} new, ${stale.length} dropped`);
  await prisma.$disconnect();
  if (stopReason?.startsWith('Σκλαβενίτης refused')) process.exitCode = 2;
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
