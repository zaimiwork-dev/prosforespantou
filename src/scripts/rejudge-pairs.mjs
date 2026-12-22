// A second look at hidden comparison pairs (owner 2026-12-03: «find why these
// errors happen and fix the core issue»). Two kinds of pair stay hidden today:
//   - «unsure» verdicts (the nightly Groq check, or an earlier agent) — under
//     VERDICT_MODE 'require-same' an «unsure» pair is never shown;
//   - product-record candidates from barcode-links.mjs (PRODUCT_CANDIDATES):
//     an item filed under a barcode product whose name agrees only loosely
//     with the barcode item at another store.
// Both are handed to the Claude judge (src/scripts/comparison-judge-rules.md)
// with the CURRENT names, and the answers are stored like every other verdict.
// An «unsure» may become «same» or «different»; a final verdict (owner,
// barcode) and an existing «same»/«different» are never touched here.
//
//   MODE=export OUT=<dir> [CANDIDATES=<product-candidates.jsonl>] node src/scripts/rejudge-pairs.mjs
//       → <dir>/rejudge-backlog.json  [{id, nameA, nameB}] most visible first
//         <dir>/rejudge-meta.json     id → both sides
//   MODE=import IN=<judged.json> META=<rejudge-meta.json> IMPORT_MODEL=<name> [DRY_RUN=1] node src/scripts/rejudge-pairs.mjs
//
// Only pairs that matter today are exported (as in link-items.mjs): one side is
// a live public offer and the other a live offer or a fresh shelf price.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config({ path: '.env.local' });
dotenv.config();

const MODE = process.env.MODE;
const DRY_RUN = process.env.DRY_RUN === '1';
const VERDICTS = ['same', 'different', 'unsure'];
const FINAL = new Set(['owner', 'barcode']);

const publiclyVisible = (d) => d.supermarket !== 'mymarket' || d.originalPrice != null || d.description != null;

async function exportBacklog(prisma) {
  const out = process.env.OUT;
  if (!out) throw new Error('OUT is required');
  const { pairKeyOf } = await import('../lib/comparison-verdict.ts');
  const { loadFreshShelfChains } = await import('../lib/feed-freshness.ts');
  const { SHELF_LAST_SEEN_MAX_AGE_DAYS } = await import('../lib/shelf-comparison.ts');
  const { RETIRED_SUPERMARKET_IDS } = await import('../lib/constants.js');
  const now = new Date();

  const live = await prisma.discount.findMany({
    where: { isActive: true, validUntil: { gt: now }, chainItemcode: { not: null } },
    select: { supermarket: true, chainItemcode: true, productName: true, originalPrice: true, description: true, hotScore: true },
  });
  const offerName = new Map();
  const hot = new Map();
  for (const d of live) {
    if (!publiclyVisible(d)) continue;
    const k = `${d.supermarket}#${d.chainItemcode}`;
    offerName.set(k, d.productName);
    hot.set(k, Math.max(hot.get(k) ?? 0, d.hotScore ?? 0));
  }

  const mappings = await prisma.$queryRawUnsafe(
    `SELECT m.supermarket AS chain, m.chain_itemcode AS code, m.product_id AS "productId", COALESCE(m.item_name, p.name) AS name
     FROM chain_product_mappings m JOIN products p ON p.id = m.product_id`);
  const itemOf = new Map(mappings.map((m) => [`${m.chain}#${m.code}`, m]));

  const fresh = await loadFreshShelfChains(prisma, now);
  const since = new Date(now.getTime() - SHELF_LAST_SEEN_MAX_AGE_DAYS * 86400000);
  const snaps = await prisma.$queryRawUnsafe(
    `SELECT DISTINCT product_id AS "productId", supermarket FROM price_snapshots WHERE kind = 'normal' AND COALESCE(last_seen_at, recorded_at) >= $1`, since);
  const shelf = new Set(snaps.filter((s) => fresh.has(s.supermarket)).map((s) => `${s.productId}|${s.supermarket}`));
  const hasShelf = (chain, code) => {
    const m = itemOf.get(`${chain}#${code}`);
    return Boolean(m && shelf.has(`${m.productId}|${chain}`));
  };

  const existing = new Map((await prisma.comparisonVerdict.findMany({ select: { pairKey: true, verdict: true, model: true } })).map((r) => [r.pairKey, r]));
  const meta = {};
  const counts = { unsure: 0, candidates: 0, irrelevant: 0, alreadyDecided: 0, exported: 0 };
  const consider = (id, a, b, kind) => {
    if (meta[id]) return;
    if (RETIRED_SUPERMARKET_IDS.has(a.chain) || RETIRED_SUPERMARKET_IDS.has(b.chain)) return;
    const offerA = offerName.get(`${a.chain}#${a.code}`);
    const offerB = offerName.get(`${b.chain}#${b.code}`);
    const rivalForA = offerB != null || hasShelf(b.chain, b.code);
    const rivalForB = offerA != null || hasShelf(a.chain, a.code);
    if (!((offerA != null && rivalForA) || (offerB != null && rivalForB))) { counts.irrelevant++; return; }
    // The names a shopper sees today (an offer's own wording, else the store's item name).
    const nameA = offerA ?? itemOf.get(`${a.chain}#${a.code}`)?.name ?? a.name;
    const nameB = offerB ?? itemOf.get(`${b.chain}#${b.code}`)?.name ?? b.name;
    const priority = Math.max(hot.get(`${a.chain}#${a.code}`) ?? 0, hot.get(`${b.chain}#${b.code}`) ?? 0);
    meta[id] = { a: { chain: a.chain, code: a.code, name: nameA }, b: { chain: b.chain, code: b.code, name: nameB }, kind, priority };
    counts.exported++;
  };

  const unsure = await prisma.comparisonVerdict.findMany({
    where: { verdict: 'unsure', codeA: { not: null }, codeB: { not: null } },
    select: { pairKey: true, chainA: true, codeA: true, nameA: true, chainB: true, codeB: true, nameB: true, model: true },
  });
  for (const r of unsure) {
    if (FINAL.has(r.model)) continue;
    counts.unsure++;
    consider(r.pairKey, { chain: r.chainA, code: r.codeA, name: r.nameA }, { chain: r.chainB, code: r.codeB, name: r.nameB }, 'unsure');
  }

  if (process.env.CANDIDATES) {
    const lines = fs.readFileSync(process.env.CANDIDATES, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    for (const c of lines) {
      counts.candidates++;
      const id = pairKeyOf(c.a, c.b);
      const e = existing.get(id);
      if (e && (FINAL.has(e.model) || e.verdict !== 'unsure')) { counts.alreadyDecided++; continue; }
      consider(id, c.a, c.b, 'product-record');
    }
  }

  fs.mkdirSync(out, { recursive: true });
  const ordered = Object.entries(meta).sort((x, y) => y[1].priority - x[1].priority);
  fs.writeFileSync(path.join(out, 'rejudge-backlog.json'), JSON.stringify(ordered.map(([id, m]) => ({ id, nameA: m.a.name, nameB: m.b.name })), null, 1));
  fs.writeFileSync(path.join(out, 'rejudge-meta.json'), JSON.stringify(meta, null, 1));
  console.log('🔁 re-judge backlog:', JSON.stringify(counts));
}

async function importVerdicts(prisma) {
  const { inFile, metaFile, model } = { inFile: process.env.IN, metaFile: process.env.META, model: process.env.IMPORT_MODEL };
  if (!inFile || !metaFile || !model) throw new Error('IN, META and IMPORT_MODEL are required');
  const { mergeVerdict } = await import('../lib/comparison-verdict.ts');
  const judged = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  const existing = new Map((await prisma.comparisonVerdict.findMany({ select: { pairKey: true, verdict: true, model: true } })).map((r) => [r.pairKey, r]));
  const words = (w) => (Array.isArray(w) ? w.filter((s) => typeof s === 'string').join(', ') : '');
  const creates = [];
  const updates = [];
  const counts = { created: 0, upgraded: 0, unchanged: 0, unknown: 0, same: 0, different: 0, unsure: 0 };
  for (const r of judged) {
    const m = meta[r.id];
    if (!m) { counts.unknown++; continue; }
    const v = VERDICTS.includes(r.v) ? r.v : 'unsure';
    const e = existing.get(r.id);
    const next = mergeVerdict(e, v, { replaceUnsure: true });
    if (next === null) { counts.unchanged++; continue; }
    counts[next]++;
    const row = {
      chainA: m.a.chain, codeA: m.a.code, nameA: m.a.name,
      chainB: m.b.chain, codeB: m.b.code, nameB: m.b.name,
      verdict: next,
      reason: `${m.kind} · ${typeof r.why === 'string' ? r.why : ''} [A: ${words(r.onlyA) || '-'} | B: ${words(r.onlyB) || '-'}]${e ? ` · was ${e.verdict} (${e.model})` : ''}`.slice(0, 300),
      model,
    };
    if (e) { counts.upgraded++; updates.push({ pairKey: r.id, ...row }); } else { counts.created++; creates.push({ pairKey: r.id, ...row }); }
  }
  console.log(`🔁 import as «${model}»${DRY_RUN ? ' — DRY_RUN' : ''}: ${JSON.stringify(counts)}`);
  if (DRY_RUN) return;
  for (let i = 0; i < creates.length; i += 500) await prisma.comparisonVerdict.createMany({ data: creates.slice(i, i + 500), skipDuplicates: true });
  for (const u of updates) {
    const { pairKey, ...data } = u;
    // Only while still «unsure»: a verdict written meanwhile (owner, barcode) wins.
    await prisma.comparisonVerdict.updateMany({ where: { pairKey, verdict: 'unsure', model: { notIn: [...FINAL] } }, data });
  }
}

const { default: prisma } = await import('../lib/prisma.ts');
try {
  if (MODE === 'export') await exportBacklog(prisma);
  else if (MODE === 'import') await importVerdicts(prisma);
  else throw new Error('MODE=export or MODE=import');
} finally {
  await prisma.$disconnect();
}
