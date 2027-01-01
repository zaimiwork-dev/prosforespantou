// Barcodes → proven matches between stores (owner 2026-11-23). Nightly in the
// resolvers job, before the AI check and the comparison counts.
//
//   node src/scripts/barcode-links.mjs            # attach + write links
//   DRY_RUN=1 node src/scripts/barcode-links.mjs  # report only
//
// 1. ATTACH (lib/barcode-links attachByName): a barcode listing from a source
//    other than the store itself (Wolt) gets the store's own item code when the
//    names are exactly equal within that store → item_barcodes.chain_itemcode,
//    matched_via='exact-name'. Taken back when two items share the name by now.
// 2. LINK (barcodePairs): two stores' items carrying the same barcode → a
//    comparison_verdicts row, verdict 'same', model 'barcode' (final; read by
//    every comparison through lib/item-links + lib/comparison-verdict, so it
//    adds comparisons with no AI call). An existing «unsure» AI verdict yields
//    to the barcode, and so does an AI «different» (2026-12-03) unless the two
//    names state different net sizes; an owner decision or a careful reading
//    (WALL_MODELS) is never overwritten, nor a link that link-truth.mjs cut (it
//    looks at the barcodes again itself).
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import fs from 'node:fs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const MAX_STALE = 100;
// Retired chains (lib/constants RETIRED_SUPERMARKET_IDS) have no shop left.
const SKIP_CHAINS = new Set(['kritikos']);

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { attachByName, barcodePairs, BY_NAME, staleAttachments } = await import('../lib/barcode-links.ts');
  const { pairKeyOf } = await import('../lib/comparison-verdict.ts');
  const { sameSize, sameSizeByName } = await import('../lib/packaging.ts');
  const { isUniversalGtin } = await import('../lib/gtin.ts');
  const { CUT_MODEL, printedBarcode, usableBarcodes, WALL_MODELS } = await import('../lib/link-truth.ts');

  // Universal GTINs only (2026-12-06): an in-store code (prefix 2…, weight or
  // price in the digits) means a different thing in every store — lib/gtin.
  // Deduced barcodes (source 'inferred', barcodes-from-verdicts) are never
  // proof: they came FROM these links and the AI verdicts.
  const allListings = await prisma.$queryRawUnsafe(
    `SELECT id::text, source, chain, name, barcode, chain_itemcode AS "chainItemcode", matched_via AS "matchedVia" FROM item_barcodes WHERE source <> 'inferred'`);
  const listings = allListings.filter((l) => isUniversalGtin(l.barcode));
  const mappings = await prisma.$queryRawUnsafe(
    `SELECT m.supermarket AS chain, m.chain_itemcode AS code, m.item_name AS "itemName", m.matched_via AS via,
            p.name AS "productName", p.barcode AS "productBarcode"
     FROM chain_product_mappings m JOIN products p ON p.id = m.product_id`);
  const live = mappings.filter((m) => !SKIP_CHAINS.has(m.chain));
  // The store's own wording: item_name (kept by catalog runs), else the product
  // name when that product was created FROM this store's catalog.
  const storeName = (m) => m.itemName || (m.via === 'catalog' ? m.productName : null);
  const items = live.map((m) => ({ chain: m.chain, code: m.code, name: storeName(m) })).filter((i) => i.name);
  console.log(`🔎 barcode listings: ${listings.length} (${listings.filter((l) => l.chainItemcode).length} already on a store item; ${allListings.length - listings.length} in-store/invalid codes ignored); store items with their own name: ${items.length} of ${live.length}`);

  // 1. Attach, after taking back what can no longer be told apart. So many at
  //    once would mean the names went wrong, not the barcodes.
  const stale = staleAttachments(listings, items);
  console.log(`   attached before, but two items share the name now: ${stale.length}${stale.length > MAX_STALE ? ' — too many at once, none taken back' : ''}`);
  if (stale.length > 0 && stale.length <= MAX_STALE) {
    const gone = new Set(stale);
    for (const l of listings) if (gone.has(l.id)) { l.chainItemcode = null; l.matchedVia = null; }
    if (!DRY_RUN) {
      await prisma.$executeRawUnsafe(
        `UPDATE item_barcodes SET chain_itemcode = NULL, matched_via = NULL WHERE id = ANY ($1::uuid[]) AND matched_via = '${BY_NAME}'`, stale);
    }
  }
  const attach = attachByName(listings.filter((l) => !SKIP_CHAINS.has(l.chain)), items);
  console.log(`   attach by exact name: ${attach.size}`);
  if (!DRY_RUN && attach.size > 0) {
    const ids = [...attach.keys()];
    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000);
      await prisma.$executeRawUnsafe(
        `UPDATE item_barcodes b SET chain_itemcode = v.code, matched_via = '${BY_NAME}'
         FROM unnest($1::uuid[], $2::text[]) AS v(id, code)
         WHERE b.id = v.id AND b.chain_itemcode IS NULL`,
        chunk, chunk.map((id) => attach.get(id)));
    }
  }

  // 2. Every store item with a barcode: its own feed, an attached listing, or a
  //    mapping the store's own GTIN proved (matched_via 'barcode').
  const nameOf = new Map(live.map((m) => [`${m.chain}#${m.code}`, m.itemName || m.productName]));
  const all = [];
  for (const l of listings) {
    const code = l.chainItemcode || attach.get(l.id);
    if (!code || SKIP_CHAINS.has(l.chain)) continue;
    const name = nameOf.get(`${l.chain}#${code}`);
    if (!name) continue; // the item code is not (or no longer) in our catalog
    all.push({ item: { chain: l.chain, code, name }, barcode: printedBarcode(l.barcode) });
  }
  for (const m of live) {
    if (m.via === 'barcode' && isUniversalGtin(m.productBarcode)) all.push({ item: { chain: m.chain, code: m.code, name: m.itemName || m.productName }, barcode: printedBarcode(m.productBarcode) });
  }
  // An item that «answers» to dozens of barcodes proves nothing (link-truth:
  // My Market's search put one cream cheese on 41).
  const trusted = usableBarcodes(all.map((t) => ({ item: `${t.item.chain}#${t.item.code}`, barcode: t.barcode })));
  const tagged = all.filter((t) => trusted.has(`${t.item.chain}#${t.item.code}`));
  const pairs = barcodePairs(tagged);
  const perChain = {};
  for (const t of tagged) perChain[t.item.chain] = (perChain[t.item.chain] || 0) + 1;
  console.log(`   store items with a barcode: ${JSON.stringify(perChain)}; cross-store pairs sharing one: ${pairs.length}`);

  const existing = new Map((await prisma.comparisonVerdict.findMany({ select: { pairKey: true, verdict: true, model: true } }))
    .map((r) => [r.pairKey, r]));
  const create = [];
  const upgrade = [];
  const conflicts = [];
  let already = 0;
  for (const p of pairs) {
    const key = pairKeyOf({ chain: p.a.chain, code: p.a.code, name: p.a.name }, { chain: p.b.chain, code: p.b.code, name: p.b.name });
    const row = {
      pairKey: key, chainA: p.a.chain, codeA: p.a.code, nameA: p.a.name, chainB: p.b.chain, codeB: p.b.code, nameB: p.b.name,
      verdict: 'same', reason: `barcode ${p.barcode}`, model: 'barcode',
    };
    const e = existing.get(key);
    if (!e) create.push(row);
    else if (e.model === 'barcode' || e.model === CUT_MODEL) already++;
    // Barcode proof beats an AI guess, «unsure» AND «different» (owner
    // 2026-12-03: gpt-oss called same-barcode pairs «different» — Kellogg's
    // Extra 450g, Illy Iper 18 — and they stayed hidden). Never an owner
    // decision, and never two names stating different net sizes (a multipack
    // can carry its unit's barcode). Nor someone who looked at both packs
    // (WALL_MODELS): a store may give one item the barcodes of two.
    else if (!WALL_MODELS.has(e.model) && e.verdict !== 'same' && sameSize(p.a.name, p.b.name)) upgrade.push({ ...row, was: e.verdict });
    else if (e.verdict === 'same') already++;
    else conflicts.push({ ...row, was: `${e.verdict} (${e.model})` });
  }
  console.log(`   links: ${create.length} new, ${upgrade.length} AI «unsure»/«different» → same, ${already} already same, ${conflicts.length} conflicts (read by eye, or different net sizes — left alone)`);
  for (const c of conflicts.slice(0, 15)) console.log(`     ≠ ${c.was}: ${c.chainA} «${c.nameA}» | ${c.chainB} «${c.nameB}» (${c.reason})`);
  if (DRY_RUN) {
    for (const r of create.slice(0, 15)) console.log(`     + ${r.chainA} «${r.nameA}» = ${r.chainB} «${r.nameB}» (${r.reason})`);
  } else {
    for (let i = 0; i < create.length; i += 500) {
      await prisma.comparisonVerdict.createMany({ data: create.slice(i, i + 500), skipDuplicates: true });
    }
    for (const r of upgrade) {
      await prisma.comparisonVerdict.update({ where: { pairKey: r.pairKey }, data: { verdict: 'same', reason: `${r.reason} · was ${r.was}`, model: 'barcode' } });
    }
  }
  // 3. PRODUCT RECORD (2026-12-03): a store item filed under a product whose
  //    barcode another store's item carries is linked to that item when its
  //    own name agrees with it (same pieces + net size, no flavour/quantity/
  //    number conflict, similar names). My Market's «Quaker Τραγανές Μπουκιές
  //    Σοκολάτα Γάλακτος 450gr» sat on the barcode product of Bazaar's and
  //    Γαλαξίας's but had no link, so it compared with one store while the
  //    product is sold at six. Model 'product-barcode' (not final: weaker than
  //    the item's own barcode). New pairs, and AI «unsure» ones; never an AI
  //    «different» or an owner decision.
  const { variantConflict, quantityConflict, numberConflict, nameSimilarity, COMPARISON_SIMILARITY_FLOOR } = await import('../lib/offer-similarity.ts');
  // Auto-link only at high name agreement: similarity cannot tell «Flex 3» from
  // «Flex 3 Sensitive» or «Normal» from «Anatomic» (0.5–0.7, as low as true
  // pairs like «C.POPS» / «Coco Pops»). Lower agreement → a candidate for the
  // AI judge (PRODUCT_CANDIDATES file), never an automatic link.
  const AUTO = 0.8;
  const basicAgree = (a, b) => sameSizeByName(a, b) && !variantConflict(a, b) && !quantityConflict(a, b) && !numberConflict(a, b)
    && nameSimilarity(a, b) >= COMPARISON_SIMILARITY_FLOOR;
  const agree = (a, b) => basicAgree(a, b) && nameSimilarity(a, b) >= AUTO;
  const productCandidates = [];
  const anchorsByBarcode = new Map();
  for (const t of tagged) anchorsByBarcode.set(t.barcode, [...(anchorsByBarcode.get(t.barcode) ?? []), t.item]);
  const withOwnBarcode = new Set(tagged.map((t) => `${t.item.chain}#${t.item.code}`));
  const productLinks = [];
  const productUpgrades = [];
  const seenProductPairs = new Set();
  for (const m of live) {
    if (!isUniversalGtin(m.productBarcode) || withOwnBarcode.has(`${m.chain}#${m.code}`)) continue;
    const name = storeName(m) || m.productName;
    for (const anchor of anchorsByBarcode.get(printedBarcode(m.productBarcode)) ?? []) {
      if (anchor.chain === m.chain) continue;
      if (!agree(name, anchor.name)) {
        if (basicAgree(name, anchor.name)) productCandidates.push({ a: { chain: m.chain, code: m.code, name }, b: anchor, barcode: m.productBarcode });
        continue;
      }
      const key = pairKeyOf({ chain: m.chain, code: m.code, name }, { chain: anchor.chain, code: anchor.code, name: anchor.name });
      if (seenProductPairs.has(key)) continue;
      seenProductPairs.add(key);
      const row = {
        pairKey: key, chainA: m.chain, codeA: m.code, nameA: name, chainB: anchor.chain, codeB: anchor.code, nameB: anchor.name,
        verdict: 'same', reason: `same product record as barcode ${m.productBarcode}`, model: 'product-barcode',
      };
      const e = existing.get(key);
      if (!e) productLinks.push(row);
      else if (e.verdict === 'unsure' && e.model !== 'owner') productUpgrades.push(row);
    }
  }
  console.log(`   product-record links: ${productLinks.length} new, ${productUpgrades.length} AI «unsure» → same; ${productCandidates.length} lower-agreement pairs for the AI judge`);
  if (process.env.PRODUCT_CANDIDATES) {
    fs.writeFileSync(process.env.PRODUCT_CANDIDATES, productCandidates.map((c) => JSON.stringify(c)).join('\n'));
    console.log(`   candidates written to ${process.env.PRODUCT_CANDIDATES}`);
  }
  if (DRY_RUN) {
    for (const r of productLinks.slice(0, 12)) console.log(`     ~ ${r.chainA} «${r.nameA}» = ${r.chainB} «${r.nameB}»`);
  } else {
    for (let i = 0; i < productLinks.length; i += 500) {
      await prisma.comparisonVerdict.createMany({ data: productLinks.slice(i, i + 500), skipDuplicates: true });
    }
    for (const r of productUpgrades) {
      await prisma.comparisonVerdict.update({ where: { pairKey: r.pairKey }, data: { verdict: 'same', reason: `${r.reason} · was unsure`, model: 'product-barcode' } });
    }
  }

  console.log(`🏁 barcode links done${DRY_RUN ? ' (DRY_RUN — nothing written)' : ''}`);
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
