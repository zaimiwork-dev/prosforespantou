// Nightly data check — READ ONLY. Writes nothing to the database.
//
// Owner 2026-12-17: «an agent to see if everything we have is up to date and
// the prices are correct and the comparison is also correct». Five parts:
//
//   1. Fresh      every feed ran on time (pipeline-health), and no offer is
//                 still shown that the store's latest run did not list.
//   2. Prices     prices that cannot be right: ≤ 0, «was» price not above the
//                 offer price, −85 % and more, one store 3× off the others for
//                 the same product.
//   3. Stores     what the store's own site shows NOW (adapters run with
//                 CAPTURE_DIR, see ingest-offers.mjs) against what we show:
//                 same price? offers we miss? offers we show that ended?
//   4. Compare    the live app API, as a user sees it: a sample of offer pages,
//                 every comparison row checked for size / variant / name,
//                 for the same price as the database, for a «Φθηνότερο» that is
//                 not true, for old shelf prices, for card ≠ page.
//   5. Counts     the app's numbers (store totals, category counts) against
//                 the database and against the lists they open.
//
// The report goes to OUT (default data-check.md) and to the job summary. What a
// shopper would really suffer from goes to FINDINGS as well: the alarm that runs
// after this one (scripts/alarm.mjs) writes to the owner when it is still so the
// next day. A single wrong row is in the report, not in their mailbox.
//
//   node src/scripts/check-data-truth.mjs
//   CAPTURE_DIR=captures node src/scripts/check-data-truth.mjs   # with part 3
//   SAMPLE=300 BASE=https://prosforespantou.gr node src/scripts/check-data-truth.mjs
//
// dotenv first (ESM hoist trap — see CLAUDE.md).
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import { unreadStores } from '../lib/alarm.ts';
import { isSoldOutOnline } from '../lib/sticker.ts';
import { samePack, sameProvenPack } from '../lib/packaging.ts';
import { netQuantity, sameNetSize } from '../lib/pack-info.ts';
import { nameSimilarity, variantConflict, quantityConflict } from '../lib/offer-similarity.ts';
import { withPublicDealVisibility } from '../lib/public-deal-filters.ts';
import { freeFromConflict } from '../lib/free-from.ts';
import { fetchFeedHealth, feedAlarms } from '../lib/pipeline-health.ts';

const { default: client } = await import('../lib/prisma.ts');
const { withDbRetry } = await import('./lib/ingest-offers.mjs');
// Only reads here, so anything may be asked again: on 2026-12-21 one slow
// answer («statement timeout») ended the check before it had checked anything.
const prisma = client.$extends({
  query: { $allOperations: ({ model, operation, args, query }) => withDbRetry(`${model ?? ''} ${operation}`.trim(), () => query(args)) },
});


const BASE = (process.env.BASE || 'https://prosforespantou.gr').replace(/\/$/, '');
const SAMPLE = parseInt(process.env.SAMPLE || '200', 10);
const OUT = process.env.OUT || 'data-check.md';
const CAPTURE_DIR = process.env.CAPTURE_DIR || '';

const now = new Date();
const serious = [];
const warns = [];
const findings = []; // for lib/alarm: { kind, store, text }
/** Serious, and worth a message if it lasts. */
const alarming = (kind, store, text) => { serious.push(store ? `${store}: ${text}` : text); findings.push({ kind, ...(store && { store: store.split('/')[0] }), text }); };
const md = [];
const out = (s = '') => md.push(s);
const eur = (n) => (n == null ? '—' : `${Number(n).toFixed(2).replace('.', ',')} €`);
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '0%');
const short = (s, n = 60) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s ?? '');
const ago = (d) => {
  const h = (now - new Date(d)) / 36e5;
  return h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
};
const sameMoney = (a, b) => Math.abs(Number(a) - Number(b)) < 0.011;

// Cold serverless pages can take a while: two tries, 60 s each.
async function getJson(url, tries = 2) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'prosforespantou-data-check' } });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const j = await r.json();
    return j && typeof j === 'object' && 'data' in j && j.data && !Array.isArray(j.data) ? j.data : j;
  } catch (e) {
    if (tries > 1) return getJson(url, tries - 1);
    throw new Error(`${e.message} — ${url}`);
  }
}
const step = (s) => console.error(`[data-check] ${s}`);

async function pool(items, n, fn) {
  const res = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const k = i++;
      try { res[k] = await fn(items[k]); } catch (e) { res[k] = { error: e.message }; }
    }
  }));
  return res;
}

step('database');
out(`# Data check — ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
out();

// Every offer the public can see right now.
const live = await prisma.discount.findMany({
  where: withPublicDealVisibility({ isActive: true, validUntil: { gt: now } }),
  select: {
    id: true, productName: true, description: true, supermarket: true, source: true, chainItemcode: true, productId: true,
    discountedPrice: true, originalPrice: true, discountPercent: true, updatedAt: true, validFrom: true,
  },
});
const liveById = new Map(live.map((d) => [d.id, d]));

step(`live offers: ${live.length}`);
// ─────────────────────────────────────────────────────────────── 1. fresh ──
out('## 1. Up to date');
out();
const feeds = await fetchFeedHealth(prisma);
out('| store | feed | state | last good run | items |');
out('|---|---|---|---|---|');
for (const f of feeds) {
  out(`| ${f.spec.chain} | ${f.spec.source} | ${f.status}${f.volumeStatus === 'collapsed' ? ' (came back small)' : ''} | ${f.lastOkAt ? ago(f.lastOkAt) + ' ago' : 'never'} | ${f.lastOkItems ?? '—'} |`);
  if (feedAlarms(f)) serious.push(`${f.spec.chain}/${f.spec.source} import is ${f.status}${f.volumeStatus === 'collapsed' ? ' / came back small' : ''} (last good run ${f.lastOkAt ? ago(f.lastOkAt) + ' ago' : 'never'}).`);
}
out();

// Offers still shown that the store's latest run did not list. A healthy run
// switches those off at its end, so any left mean a skipped or partial run.
const feedsLive = new Map();
for (const d of live) {
  if (d.source === 'manual') continue;
  const k = `${d.supermarket}|${d.source}`;
  if (!feedsLive.has(k)) feedsLive.set(k, []);
  feedsLive.get(k).push(d);
}
out('| store | feed | shown now | not in the store\'s latest run | latest run |');
out('|---|---|---|---|---|');
for (const [k, rows] of [...feedsLive].sort()) {
  const [chain, source] = k.split('|');
  const run = await prisma.ingestRun.findFirst({ where: { chain, source }, orderBy: { finishedAt: 'desc' } });
  if (!run) { out(`| ${chain} | ${source} | ${rows.length} | — | no run recorded |`); continue; }
  const missed = rows.filter((d) => d.updatedAt < new Date(run.startedAt.getTime() - 5 * 60e3) && !isSoldOutOnline(d.description));
  out(`| ${chain} | ${source} | ${rows.length} | ${missed.length} (${pct(missed.length, rows.length)}) | ${ago(run.finishedAt)} ago${run.healthOk ? '' : ', marked partial'} |`);
  if (missed.length > Math.max(20, rows.length * 0.1)) {
    alarming('gone', `${chain}/${source}`, `${missed.length} of ${rows.length} offers shown were NOT in the store's latest run (${ago(run.finishedAt)} ago) — they may have ended.`);
  }
}
const early = live.filter((d) => d.validFrom > new Date(now.getTime() + 24 * 36e5));
out();
out(`Offers shown more than a day before they start: **${early.length}**.`);
if (early.length > 0) warns.push(`${early.length} offers are shown more than a day before they start (e.g. ${early.slice(0, 3).map((d) => `${d.supermarket} «${short(d.productName, 40)}»`).join(', ')}).`);
out();

// ────────────────────────────────────────────────────────────── 2. prices ──
out('## 2. Prices that cannot be right');
out();
const bad = { zero: [], notLower: [], huge: [], steep: [], wrongPct: [], outlier: [] };
for (const d of live) {
  const p = d.discountedPrice;
  const o = d.originalPrice;
  if (!(p > 0)) bad.zero.push(d);
  else if (p > 300) bad.huge.push(d);
  if (o != null && p > 0) {
    if (o <= p + 0.001) bad.notLower.push(d);
    else {
      const off = Math.round(100 * (1 - p / o));
      if (off >= 85) bad.steep.push(d);
      if (d.discountPercent != null && Math.abs(d.discountPercent - off) > 2) bad.wrongPct.push({ d, off });
    }
  }
}
// Same product, one store 3× cheaper or dearer than the median of the others.
const byProduct = new Map();
for (const d of live) {
  if (!d.productId || !(d.discountedPrice > 0)) continue;
  if (!byProduct.has(d.productId)) byProduct.set(d.productId, []);
  byProduct.get(d.productId).push(d);
}
for (const rows of byProduct.values()) {
  if (new Set(rows.map((r) => r.supermarket)).size < 3) continue;
  for (const d of rows) {
    const others = rows.filter((r) => r.supermarket !== d.supermarket).map((r) => r.discountedPrice).sort((a, b) => a - b);
    const med = others[Math.floor(others.length / 2)];
    const ratio = d.discountedPrice / med;
    if (ratio < 0.34 || ratio > 3) bad.outlier.push({ d, med, ratio });
  }
}
const ex = (list, f, n = 8) => list.slice(0, n).map(f).join('; ');
out(`- Price 0 or below: **${bad.zero.length}**${bad.zero.length ? ' — ' + ex(bad.zero, (d) => `${d.supermarket} «${short(d.productName, 40)}»`) : ''}`);
out(`- «Was» price not above the offer price: **${bad.notLower.length}**${bad.notLower.length ? ' — ' + ex(bad.notLower, (d) => `${d.supermarket} «${short(d.productName, 40)}» ${eur(d.originalPrice)} → ${eur(d.discountedPrice)}`) : ''}`);
out(`- −85 % or more: **${bad.steep.length}**${bad.steep.length ? ' — ' + ex(bad.steep, (d) => `${d.supermarket} «${short(d.productName, 40)}» ${eur(d.originalPrice)} → ${eur(d.discountedPrice)}`) : ''}`);
out(`- Shown percent ≠ the two prices (> 2 points): **${bad.wrongPct.length}**${bad.wrongPct.length ? ' — ' + ex(bad.wrongPct, ({ d, off }) => `${d.supermarket} «${short(d.productName, 40)}» says −${d.discountPercent}%, prices give −${off}%`) : ''}`);
out(`- Over 300 €: **${bad.huge.length}**${bad.huge.length ? ' — ' + ex(bad.huge, (d) => `${d.supermarket} «${short(d.productName, 40)}» ${eur(d.discountedPrice)}`) : ''}`);
out(`- One store 3× off the others for the same product: **${bad.outlier.length}**${bad.outlier.length ? ' — ' + ex(bad.outlier, ({ d, med }) => `${d.supermarket} «${short(d.productName, 40)}» ${eur(d.discountedPrice)} vs ${eur(med)} elsewhere`) : ''}`);
out();
if (bad.zero.length) alarming('impossible', '', `${bad.zero.length} offers shown at 0 € or less.`);
if (bad.notLower.length) alarming('impossible', '', `${bad.notLower.length} offers show a «was» price that is not above the offer price.`);
if (bad.steep.length > 5) alarming('impossible', '', `${bad.steep.length} offers claim −85 % or more — check they are real.`);
else if (bad.steep.length) warns.push(`${bad.steep.length} offers claim −85 % or more.`);
if (bad.wrongPct.length) warns.push(`${bad.wrongPct.length} offers show a percent that does not match their two prices.`);
if (bad.outlier.length) warns.push(`${bad.outlier.length} offers are 3× off the other stores for the same product (wrong link or per-kilo vs per-piece?).`);

// ────────────────────────────────────────────────────────────── 3. stores ──
out('## 3. Our prices against the stores\' own sites');
out();
const feedNames = [...feedsLive.keys()].map((k) => k.replace('|', '-'));
const read = new Set(); // the alarm must not call the troubles of the others over
const captures = CAPTURE_DIR && fs.existsSync(CAPTURE_DIR)
  ? fs.readdirSync(CAPTURE_DIR).filter((f) => f.endsWith('.json')).sort()
  : [];
if (captures.length === 0) {
  out('Not run this time (no store captures). The nightly GitHub job reads every store first.');
} else {
  out('| store | feed | on the store now | we show | same price | different price | store has, we don\'t | we show, store doesn\'t |');
  out('|---|---|---|---|---|---|---|---|');
  const details = [];
  for (const file of captures) {
    const cap = JSON.parse(fs.readFileSync(path.join(CAPTURE_DIR, file), 'utf8'));
    const { chain, source } = cap;
    const items = cap.items.filter((it) => it.chainItemcode && it.price > 0
      && (!it.validUntil || new Date(it.validUntil) > now)
      && (!it.validFrom || new Date(it.validFrom) <= now));
    const storeBy = new Map(items.map((it) => [it.chainItemcode, it]));
    const ours = await prisma.discount.findMany({
      where: { supermarket: chain, source, isActive: true, validUntil: { gt: now } },
      select: { id: true, productName: true, description: true, chainItemcode: true, discountedPrice: true, originalPrice: true, updatedAt: true },
    });
    const oursBy = new Map(ours.map((d) => [d.chainItemcode, d]));
    // An almost empty answer is a site that did not let itself be read.
    if (items.length >= Math.min(20, ours.length)) read.add(`${chain}-${source}`);
    const diff = [];
    let same = 0;
    for (const [code, it] of storeBy) {
      const d = oursBy.get(code);
      if (!d) continue;
      if (sameMoney(d.discountedPrice, it.price)) same++;
      else diff.push({ it, d });
    }
    const missing = [...storeBy.values()].filter((it) => !oursBy.has(it.chainItemcode));
    // One we show as «Μη διαθέσιμο online» is not on the store's site, and says so.
    const gone = cap.partial ? [] : ours.filter((d) => d.chainItemcode && !storeBy.has(d.chainItemcode) && !isSoldOutOnline(d.description));
    const matched = same + diff.length;
    out(`| ${chain} | ${source} | ${items.length} | ${ours.length} | ${same} | ${diff.length} (${pct(diff.length, matched)}) | ${missing.length} | ${cap.partial ? 'n/a (partial read)' : gone.length} |`);
    if (diff.length) details.push(`- **${chain}/${source} different price:** ${ex(diff, ({ it, d }) => `«${short(it.name, 40)}» store ${eur(it.price)}, we ${eur(d.discountedPrice)} (ours from ${ago(d.updatedAt)} ago)`, 10)}`);
    if (missing.length) details.push(`- **${chain}/${source} on the store, not with us:** ${ex(missing, (it) => `«${short(it.name, 40)}» ${eur(it.price)}`, 10)}`);
    if (gone.length) details.push(`- **${chain}/${source} we show, the store no longer does:** ${ex(gone, (d) => `«${short(d.productName, 40)}» ${eur(d.discountedPrice)}`, 10)}`);
    if (matched >= 20 && diff.length > matched * 0.05) alarming('price', `${chain}/${source}`, `${diff.length} of ${matched} prices differ from the store's site right now.`);
    else if (diff.length) warns.push(`${chain}/${source}: ${diff.length} prices differ from the store's site right now.`);
    if (items.length >= 20 && missing.length > items.length * 0.15) alarming('missing', `${chain}/${source}`, `we miss ${missing.length} of the ${items.length} offers the store shows.`);
    if (ours.length >= 20 && gone.length > ours.length * 0.1) alarming('gone', `${chain}/${source}`, `we show ${gone.length} offers the store no longer has.`);
  }
  out();
  for (const l of details) out(l);
  // A store whose capture is missing was not re-read (blocked, down, no proxy).
  const unread = feedNames.filter((k) => !read.has(k));
  if (unread.length) {
    out();
    out(`Not re-read this time: ${unread.join(', ')}.`);
    warns.push(`Could not re-read from the store's site: ${unread.join(', ')}.`);
  }
}
out();

// ───────────────────────────────────────────────────────────── 4. compare ──
out('## 4. Comparisons, as the app shows them');
out();
step('app API sample');
const meta = await getJson(`${BASE}/api/v1/meta`);
const chains = (meta.chains || []).filter((c) => c.offers > 0);
const pick = new Map();
const hot = await getJson(`${BASE}/api/v1/deals?limit=60&sort=hot`);
for (const c of hot.deals) pick.set(c.id, c);
const perChain = Math.max(6, Math.ceil((SAMPLE - pick.size) / Math.max(1, chains.length) / 2));
for (const c of chains) {
  for (let k = 0; k < 2; k++) {
    const offset = Math.floor(Math.random() * Math.max(1, Math.min(5000, c.offers - perChain)));
    const page = await getJson(`${BASE}/api/v1/deals?limit=${perChain}&chain=${c.id}&sort=hot&offset=${offset}`).catch(() => ({ deals: [] }));
    for (const d of page.deals) pick.set(d.id, d);
  }
}
const cards = [...pick.values()].slice(0, SAMPLE);
step(`offer pages: ${cards.length}`);
const pages = await pool(cards, 4, (c) => getJson(`${BASE}/api/v1/offers/${c.id}`));
const problems = { freeFrom: [], cardPage: [], dbPrice: [], size: [], variant: [], name: [], rowPrice: [], rowEnded: [], falseCheapest: [], shelfOld: [], order: [], spread: [], count: [] };
let compared = 0, rows = 0, failed = 0;
for (let i = 0; i < cards.length; i++) {
  const card = cards[i];
  const p = pages[i];
  if (!p || p.error || !p.offer) { failed++; continue; }
  const o = p.offer;
  const db = liveById.get(o.id);
  const fresh = db && now - db.updatedAt < 2 * 36e5; // a run changed it in the last 2 h: caches may lag
  if (!sameMoney(card.price, o.price) && !fresh) problems.cardPage.push(`«${short(o.name, 40)}» card ${eur(card.price)}, page ${eur(o.price)}`);
  if (db && !sameMoney(db.discountedPrice, o.price) && !fresh) problems.dbPrice.push(`«${short(o.name, 40)}» page ${eur(o.price)}, database ${eur(db.discountedPrice)}`);
  const comp = p.comparison || [];
  if (o.compareChains != null && comp.length !== Math.max(0, o.compareChains - 1)) problems.count.push(`«${short(o.name, 40)}» says ${o.compareChains} stores, page lists ${comp.length + 1}`);
  if (comp.length === 0) continue;
  compared++;
  const prices = [o.price];
  const last = { offer: -Infinity, shelf: -Infinity }; // offers and shelf rows are listed as two runs
  for (const r of comp) {
    rows++;
    const name = r.type === 'offer' ? r.deal?.name : r.name;
    const price = r.type === 'offer' ? r.deal?.price : r.price;
    const chain = r.type === 'offer' ? r.deal?.chain : r.chain;
    const tag = `«${short(o.name, 38)}» (${o.chain}) vs ${chain} «${short(name, 38)}»`;
    // «Χωρίς λακτόζη» compared with ordinary milk is dangerous, not cosmetic
    // (persona r8 Ελένη: ΟΛΥΜΠΟΣ Μεγαλώνω lactose-free vs Μασούτης' regular one).
    // Only on foods sold both ways (lib/free-from — the AI judge's rule; 12-17).
    if (freeFromConflict(o.name, name)) problems.freeFrom.push(tag);
    if (name) {
      // Both sizes stated: compare the totals (12-17: «3x460g» = «1380g» was
      // reported as a different size). Otherwise the pack/quantity guards.
      const qa = netQuantity(o.name), qb = netQuantity(name);
      const sizeDiffers = (qa && qb && qa.per === qb.per ? !sameNetSize(o.name, name) : !samePack(o.name, name) || quantityConflict(o.name, name)) && !sameProvenPack(o.name, name);
      if (sizeDiffers) problems.size.push(tag);
      else if (variantConflict(o.name, name)) problems.variant.push(tag);
      else if (nameSimilarity(o.name, name) < 0.3) problems.name.push(tag);
    }
    if (r.type === 'offer' && r.deal) {
      const rd = liveById.get(r.deal.id);
      if (!rd) problems.rowEnded.push(tag);
      else if (!sameMoney(rd.discountedPrice, price) && now - rd.updatedAt > 2 * 36e5) problems.rowPrice.push(`${tag}: shown ${eur(price)}, database ${eur(rd.discountedPrice)}`);
    }
    if (r.type === 'shelf' && r.checkedAt && now - new Date(r.checkedAt) > 7 * 24 * 36e5) problems.shelfOld.push(`${tag}: shelf price checked ${ago(r.checkedAt)} ago`);
    if (price > 0) {
      prices.push(price);
      const kind = r.type === 'offer' ? 'offer' : 'shelf';
      if (price < last[kind] - 0.005) problems.order.push(`«${short(o.name, 40)}» ${kind} rows not cheapest first`);
      last[kind] = Math.max(last[kind], price);
    }
    if (o.isCheapest && price > 0 && price < o.price - 0.005) problems.falseCheapest.push(`${tag}: «Φθηνότερο» at ${eur(o.price)} but ${chain} ${r.type === 'offer' ? 'offer' : 'shelf'} ${eur(price)}`);
  }
  const lo = Math.min(...prices), hi = Math.max(...prices);
  if (lo > 0 && hi / lo > 3) problems.spread.push(`«${short(o.name, 40)}» ${eur(lo)} – ${eur(hi)}`);
}
const uniq = (a) => [...new Set(a)];
for (const k of Object.keys(problems)) problems[k] = uniq(problems[k]);
out(`Checked **${cards.length}** offer pages (${failed} failed to load); **${compared}** had a comparison, **${rows}** comparison rows.`);
out();
const label = {
  freeFrom: '«Χωρίς λακτόζη / γλουτένη» compared with an ordinary product', size: 'Different size compared', variant: 'Different variant compared', name: 'Names look like different products',
  falseCheapest: '«Φθηνότερο» that is not true', rowEnded: 'Comparison shows an offer that has ended', rowPrice: 'Comparison row price ≠ database',
  cardPage: 'Card price ≠ offer page', dbPrice: 'Offer page ≠ database', count: '«N stores» ≠ rows on the page',
  shelfOld: 'Regular (shelf) price older than 7 days', order: 'Rows not cheapest first', spread: 'Prices 3× apart for the «same» product',
};
for (const [k, l] of Object.entries(label)) {
  out(`- ${l}: **${problems[k].length}**${problems[k].length ? ' — ' + problems[k].slice(0, 6).join('; ') : ''}`);
}
out();
if (failed > cards.length * 0.1) alarming('pages', '', `${failed} of ${cards.length} offer pages failed to load.`);
// Store names differ a lot for the same item («Υψηλής Παστερίωσης» vs «3,6%
// Λιπαρά» on one barcode), so a variant or name doubt is something to look at;
// a different SIZE, a false «Φθηνότερο» or a wrong price is serious.
const seriousKinds = ['freeFrom', 'size', 'falseCheapest', 'rowEnded', 'cardPage', 'dbPrice', 'rowPrice'];
for (const k of seriousKinds) if (problems[k].length) serious.push(`${label[k]}: ${problems[k].length} (e.g. ${problems[k][0]}).`);
// One or two such rows are for the report; a share of them means a step has gone wrong.
const wrongRows = ['freeFrom', 'size', 'falseCheapest', 'rowEnded', 'rowPrice'].reduce((n, k) => n + problems[k].length, 0);
if (wrongRows >= Math.max(10, rows * 0.03)) findings.push({ kind: 'compare', text: `${wrongRows} of ${rows} comparison rows looked at are wrong.` });
const oldCards = problems.cardPage.length + problems.dbPrice.length;
if (oldCards >= Math.max(6, cards.length * 0.03)) findings.push({ kind: 'cache', text: `${oldCards} of ${cards.length} offers show another price than our own data.` });
for (const k of ['variant', 'name', 'count', 'shelfOld', 'order', 'spread']) if (problems[k].length) warns.push(`${label[k]}: ${problems[k].length} (e.g. ${problems[k][0]}).`);

// ────────────────────────────────────────────────────────────── 5. counts ──
out('## 5. The app\'s numbers');
out();
const dbPerChain = new Map();
for (const d of live) dbPerChain.set(d.supermarket, (dbPerChain.get(d.supermarket) ?? 0) + 1);
out('| store | app says | database | ');
out('|---|---|---|');
for (const c of meta.chains || []) {
  const db = dbPerChain.get(c.id) ?? 0;
  out(`| ${c.id} | ${c.offers} | ${db} |`);
  if (Math.abs(c.offers - db) > Math.max(10, db * 0.03)) warns.push(`${c.id}: the app says ${c.offers} offers, the database has ${db}.`);
}
out();
step('counts');
const tree = await getJson(`${BASE}/api/v1/deals/tree`).catch(() => null);
if (tree?.groups) {
  out('| category | tile says | list total |');
  out('|---|---|---|');
  for (const g of tree.groups) {
    const list = await getJson(`${BASE}/api/v1/deals?limit=1&cat=${g.id}`).catch(() => null);
    const total = list?.total ?? null;
    out(`| ${g.label} | ${g.offers} | ${total ?? 'failed'} |`);
    if (total != null && Math.abs(total - g.offers) > Math.max(3, g.offers * 0.02)) warns.push(`Category «${g.label}»: the tile says ${g.offers}, its list has ${total}.`);
  }
  out();
}

// ─────────────────────────────────────────────────────────────── verdict ──
const head = [];
head.push(serious.length ? `**${serious.length} serious, ${warns.length} to look at.**` : `**All good** — ${warns.length} small things to look at.`);
head.push('');
if (serious.length) { head.push('### Serious'); for (const s of serious) head.push(`- ${s}`); head.push(''); }
if (warns.length) { head.push('### To look at'); for (const w of warns) head.push(`- ${w}`); head.push(''); }
md.splice(2, 0, ...head);
const text = md.join('\n');
fs.writeFileSync(OUT, text);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
if (process.env.FINDINGS) fs.writeFileSync(process.env.FINDINGS, JSON.stringify({ unread: unreadStores(feedNames, read), findings }, null, 1));
console.log(text);
await prisma.$disconnect();
