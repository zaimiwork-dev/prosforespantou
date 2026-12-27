// Shared FULL-CATALOG ingestion — the canonical-catalog writer.
//
// ingest-offers.mjs writes Discounts and NEVER invents a Product (unmatched →
// Review Queue). This companion is the one place allowed to GROW the Product
// catalog from a chain's complete listing — but only with a DETERMINISTIC
// identity, never an LLM guess:
//   • real barcode (GTIN) when the source exposes one → dedupes cross-chain, or
//   • the chain's own stable SKU via ChainProductMapping → chain-local product
//     (same shape as the existing barcode-less Masoutis catalog rows).
// That deterministic key is the catalog-purity line PHASES.md draws.
//
// It records each item's shelf price as a `kind:'normal'` PriceSnapshot
// (on-change), and — the payoff that compounds — creating ChainProductMapping
// (chain, sku) here means the OFFERS pipeline's step-1 lookup hits instantly on
// the next run, so a chain's offer link-rate climbs toward 100% as its catalog
// fills in.
//
// items: [{ chainItemcode, name, price, imageUrl?, brand?, unitInfo?, barcode?,
//           description?, baseline?, aisle? (or category?), place? }]
//   aisle           → where the store keeps it («Πρωινά > Δημητριακά»), saved for
//                     lib/shelf-aisles; see lib/item-aisles.
//   place           → { cat, sub, leaf } of lib/browse-tree: where a NEW product
//                     stands until backfill-browse places all of them at night.
//                     Without it: by its name and aisle (lib/shelf-aisles).
//   baseline:false  → create/keep the Product + SKU mapping but DON'T snapshot a
//                     shelf price (use for rows whose `price` is a promo price,
//                     e.g. an on-offer card — its real shelf price arrives on a
//                     future run when it's off-offer).
//
// writeMappings:false is for supplemental catalogs whose item id is NOT the
// chain's own SKU (e.g. Wolt venue item ids). Products/baselines can still be
// enriched by barcode, but we do not poison ChainProductMapping with fake SKUs.
// requireBarcode:true skips rows that cannot be deterministically canonicalized.
//
// An item an old name guess filed under another product is let go here and gets a
// product of its own like any new item (lib/item-home, 2026-12-24); its history,
// offers and watchers move along (item-homes.mjs), as they do when the store's
// own barcode corrects a mapping.
//
// A product without a photo gets its item's, and a photo on the store's own server
// follows the store's list (product-photos.mjs).
//
// Batched for 10k–20k-row catalogs. Safety: 0 valid items → no-op, never deletes.

import { writeFileSync } from 'node:fs';
import { revalidateSite } from './revalidate-site.mjs';
import { SM_MAPPING, normalizeBarcode, matchableBarcode, withDbRetry } from './ingest-offers.mjs';
import { recordItemBarcodes, recordItemNames } from './item-barcodes.mjs';
import { aisleText, recordItemAisles } from './item-aisles.mjs';
import { checkAisles } from './aisle-memory.mjs';
import { athensToday } from './athens-dates.mjs';
import { normItemcode, fetchLatestRows, bumpLastSeen, offerPricesOf, pickSnapshotIdsToBump, planNormalSnapshots } from './snapshot-seen.mjs';
import {
  evaluateVolume,
  VOLUME_HISTORY,
  VOLUME_MIN_REFERENCE,
  CATALOG_VOLUME_MIN_SAMPLES,
} from '../../lib/pipeline-health.ts';
import { representativeCatalogCount } from '../../lib/catalog-run-count.ts';
import { productIdsByBarcode } from '../../lib/barcode-products.ts';
import { sizeConflict } from '../../lib/pack-info.ts';
import { oneAlphabet } from '../../lib/one-alphabet.ts';
import { recountAfterImport } from './comparison-marks.mjs';
import { findLeaving, MAX_LEAVING, moveItems } from './item-homes.mjs';
import { photosOfRun, savePhotos } from './product-photos.mjs';
import { categorize } from '../../lib/categories.ts';
import { placeByAisles } from '../../lib/shelf-aisles.ts';

// Its aisles fill and empty with the week's offers: an empty one is no fault.
const NEW_RANGE_EVERY_WEEK = new Set(['lidl']);

async function recordCatalogRun(prisma, chain, runStart, out, dryRun, sourceLabel) {
  if (dryRun) return;
  try {
    await withDbRetry('record run', () => prisma.ingestRun.create({
      data: {
        chain,
        source: sourceLabel,
        startedAt: runStart,
        scrapedItems: out.total,
        matched: out.existing + out.mapped,
        reviewQueued: out.skipped,
        unmatchedShown: 0,
        priceChanges: out.snapshots,
        deactivated: 0,
        errors: out.errors,
        healthOk: out.healthOk,
        warnings: out.warnings,
      },
    }));
  } catch (e) {
    console.log(`   ⚠️ could not record catalog IngestRun: ${e.message}`);
  }
}

export async function ingestCatalog({
  chain,
  items,
  dryRun = false,
  extraWarnings = [],
  writeMappings = true,
  requireBarcode = false,
  // Opt-in: refresh name/description/image/brand/unitInfo on products we
  // already have. Off by default — a steady-state catalog run should not churn
  // 10k rows every Sunday (the offer scrape and the image mirror keep those
  // fields fresh). kritikos-canonical turns it on because that is exactly what
  // its hand-rolled upsert did before it was routed through here, and it is the
  // richest source of unitInfo/brand we have for that chain. Only rows whose
  // values actually differ are written.
  refreshFields = false,
  // Which IngestRun series this run belongs to. A chain's own catalog walk and
  // a supplemental Wolt enrichment cover different item counts (ab: ~11.7k vs
  // ~4.1k), so filing both under 'catalog' makes the series meaningless and
  // would read as a volume collapse to anything comparing consecutive runs.
  sourceLabel = 'catalog',
  // item_barcodes.source for barcodes this run records. Default: the store
  // itself for its own catalog, else the run's source label (e.g. 'wolt').
  barcodeSource = null,
} = {}) {
  if (!chain || !SM_MAPPING[chain]) throw new Error(`Unknown chain slug: "${chain}"`);
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const runStart = new Date();
  const out = {
    total: items.length,
    created: 0,
    existing: 0,
    mapped: 0,
    // Provenance repair on mappings we already had (see the stamping block).
    stamped: 0,
    rebound: 0,
    rehomed: 0,
    sizeConflicts: 0,
    photos: 0,
    refreshed: 0,
    snapshots: 0,
    unchanged: 0,
    skipped: 0,
    errors: 0,
    healthOk: extraWarnings.length === 0,
    warnings: [...extraWarnings],
  };

  // A catalog item needs a name, a price, and either a stable chain SKU
  // (normal chain catalogs) or a barcode (supplemental canonical catalogs).
  const valid = items.filter((it) => {
    if (!it || !it.name || !(it.price > 0)) return false;
    // An in-store code is no canonical key (lib/gtin): with no SKU mapping to
    // find the row again, it would create a fresh Product every run.
    if (requireBarcode && !matchableBarcode(it.barcode)) return false;
    return writeMappings ? Boolean(it.chainItemcode) : Boolean(it.chainItemcode || normalizeBarcode(it.barcode));
  });
  out.skipped = items.length - valid.length;
  if (valid.length === 0) {
    out.healthOk = false;
    out.warnings.push('Catalog adapter returned 0 valid items — treated as a broken scrape.');
    console.log(`   🗂️ catalog [${chain}]: no valid items — skipping (nothing deleted)`);
    if (!dryRun) {
      const { default: prisma } = await import('../../lib/prisma.ts');
      await recordCatalogRun(prisma, chain, runStart, out, dryRun, sourceLabel);
      await prisma.$disconnect();
    }
    return out;
  }

  const { default: prisma } = await import('../../lib/prisma.ts');

  // VOLUME GUARD — the twin of ingestOffers' SAFETY 2, which this writer never
  // had. A catalog walk that dies half-way (a killed scheduled task, a proxy
  // that starts 403-ing, a site that changes its pagination) still finishes
  // "successfully" with a fraction of the catalog, and was recorded
  // health_ok=true: Sklavenitis logged a 29-item run on 2026-09-13 against a
  // ~7.5k norm and nothing alarmed. Nothing here is destructive (ingestCatalog
  // never deactivates and never deletes), so a collapse does not stop the
  // write — stale shelf prices are worse than a short top-up. It flips the
  // health flag, which is what the Υγεία tab and the watchdog read.
  const priorRuns = await withDbRetry('catalog prior runs', () =>
    prisma.ingestRun.findMany({
      where: { chain, source: sourceLabel, healthOk: true },
      orderBy: { finishedAt: 'desc' },
      take: VOLUME_HISTORY,
      select: { scrapedItems: true },
    })).catch(() => []);
  // Prior runs recorded `scrapedItems` = everything the adapter handed over;
  // we compare the USABLE count against it, which is the stricter of the two
  // readings — a walk that comes back full of unparseable rows is as broken as
  // one that comes back short.
  //
  // Reference = the newest prior run that is itself at least half the recent
  // peak (lib/catalog-run-count), NOT a median: the Sklavenitis series holds
  // months of 29–34-item rows (the Wolt enrichment filed itself under
  // 'catalog' until 2026-09-15), and a median of those would bless the very
  // truncated walk this guard exists to catch.
  const reference = representativeCatalogCount(priorRuns);
  // What only a leaflet has comes and goes with it (Lidl's 36 to 90 a day): no usual size.
  if (
    sourceLabel !== 'leaflet-items' && reference > VOLUME_MIN_REFERENCE &&
    evaluateVolume(valid.length, [reference], CATALOG_VOLUME_MIN_SAMPLES) === 'collapsed'
  ) {
    out.healthOk = false;
    out.warnings.push(
      `partial catalog (${valid.length} vs typical ${reference}) — ` +
      `${valid.length} usable of ${out.total} scraped; the walk returned a fraction of this chain's usual catalog ` +
      `and shelf prices for the missing items keep their previous values.`
    );
    console.log(`   ⚠️ catalog [${chain}]: partial run — ${valid.length} items vs typical ${reference}`);
  }

  // Preload this chain's SKU→productId map + a barcode index in a few queries.
  // matchedVia rides along so the stamping pass below can skip rows that are
  // already barcode-proven without a second query per item.
  const mappings = writeMappings
    ? await withDbRetry('catalog mappings', () =>
        prisma.chainProductMapping.findMany({ where: { supermarket: chain }, select: { chainItemcode: true, productId: true, matchedVia: true, itemName: true } }))
    : [];
  const skuToPid = new Map(mappings.map((m) => [String(m.chainItemcode), m.productId]));
  const skuToVia = new Map(mappings.map((m) => [String(m.chainItemcode), m.matchedVia]));

  // Items that leave the product an old name guess gave them: SKU → that product.
  // Forgotten here, each goes the way of an item seen for the first time.
  const leaving = new Map();
  if (writeMappings && sourceLabel === 'catalog' && out.healthOk) {
    try {
      const found = await findLeaving(prisma, chain, valid, mappings, withDbRetry);
      if (found.length > valid.length * MAX_LEAVING) {
        out.warnings.push(`${found.length} of ${valid.length} items would leave their product: too many at once, none did.`);
        console.log(`   ⚠️ ${out.warnings.at(-1)}`);
      } else {
        for (const l of found) {
          leaving.set(l.code, l.productId);
          skuToPid.delete(l.code);
          skuToVia.delete(l.code);
        }
        if (found.length) console.log(`      ${found.length} item(s) an old name guess filed under another product get their own`);
        for (const l of found.filter((_, i) => i % Math.ceil(found.length / 10) === 0)) console.log(`        «${l.name}» (${l.why})`);
      }
    } catch (e) {
      out.warnings.push(`item homes failed (non-fatal): ${e.message}`);
    }
  }

  // Wrong-size guard (audit 2026-12-13): a shelf price recorded under a product of
  // ANOTHER pack size is a poisoned price. For SKU mappings that are not
  // GTIN-proven (name-based or catalog-created), load the product's name/unitInfo
  // once; a conflict skips this SKU's shelf snapshot (never rebinds, never creates).
  const sizeInfo = new Map();
  {
    const need = [...new Set(valid
      .map((it) => String(it.chainItemcode))
      .filter((sku) => skuToPid.has(sku) && skuToVia.get(sku) !== 'barcode')
      .map((sku) => skuToPid.get(sku)))];
    for (let i = 0; i < need.length; i += 500) {
      const rows = await withDbRetry('catalog size info', () => prisma.product.findMany({
        where: { id: { in: need.slice(i, i + 500) } }, select: { id: true, name: true, unitInfo: true } }));
      for (const r of rows) sizeInfo.set(r.id, r);
    }
  }

  // Only a universal GTIN finds, joins or seeds a Product (matchableBarcode): an
  // in-store code would merge two stores' different items that reuse a number.
  const barcodes = [...new Set(valid.map((it) => matchableBarcode(it.barcode)).filter(Boolean))];
  const barcodeToPid = new Map();
  for (let i = 0; i < barcodes.length; i += 500) {
    const chunk = barcodes.slice(i, i + 500);
    // Main GTIN, alias, or a merged record's — always the live Product (lib/barcode-products).
    const found = await withDbRetry('catalog barcodes', () => productIdsByBarcode(prisma, chunk));
    for (const [code, id] of found) barcodeToPid.set(code, id);
  }

  // The store's own whole list may renew a photo; Wolt's only fills a gap.
  const photoPlan = () => {
    if (sourceLabel !== 'catalog' && sourceLabel !== 'wolt') return [];
    const productOf = (it) => skuToPid.get(String(it.chainItemcode)) ?? barcodeToPid.get(matchableBarcode(it.barcode));
    const viaOf = (it) => (skuToPid.has(String(it.chainItemcode)) ? skuToVia.get(String(it.chainItemcode)) : 'barcode');
    return photosOfRun(prisma, { chain, items: valid, productOf, viaOf, onlyEmpty: !writeMappings }, withDbRetry);
  };

  if (dryRun) {
    let create = 0;
    // The real write loop registers each new barcode as it goes, so two batch
    // items sharing a barcode create ONE product. Mirror that here or the dry
    // run overstates its own yield — which matters now that multi-venue Wolt
    // runs legitimately carry the same product several times.
    const wouldCreate = new Set();
    for (const it of valid) {
      const bc = matchableBarcode(it.barcode);
      if (skuToPid.has(String(it.chainItemcode)) || (bc && barcodeToPid.has(bc))) continue;
      if (bc) {
        if (wouldCreate.has(bc)) continue;
        wouldCreate.add(bc);
      }
      create++;
    }
    console.log(`   🗂️ catalog [${chain}] (dry): ${valid.length} valid → ~${create} new Products, ${valid.length - create} existing`);
    out.photoPlan = await photoPlan();
    out.photos = out.photoPlan.length;
    if (process.env.PHOTO_PLAN_FILE) writeFileSync(process.env.PHOTO_PLAN_FILE, JSON.stringify(out.photoPlan)); // to look at before a first run
    console.log(`      photos: ${out.photoPlan.filter((x) => !x.was).length} products without one would get it, ${out.photoPlan.filter((x) => x.was).length} renewed`);
    return out;
  }

  const store = await withDbRetry('catalog store', () =>
    prisma.store.upsert({ where: { name: SM_MAPPING[chain] }, create: { name: SM_MAPPING[chain] }, update: {} }));

  // Resolve every item → productId (create when neither SKU nor barcode known).
  // Existing rows aren't field-churned every run — only identity, the SKU mapping
  // and a missing or outdated photo — so steady-state runs stay cheap.
  // (productId, SKU) → shelf price to snapshot (first wins). Keyed per SKU since
  // SRV-02: two SKUs sharing a product no longer overwrite each other's price.
  const wantPrice = new Map();
  const toStamp = []; // SKUs whose existing mapping is proven by this run's GTIN
  const toRefresh = []; // [productId, item] — only when refreshFields is on
  const stated = new Map(); // product → what the store says its price is for («Το κιλό», «4x35gr»)
  // An item that changed product takes its history along, in small steps: a run
  // that stops half-way leaves at most one step behind.
  let moves = [];
  const touched = []; // its regular price or its product changed: the comparisons with it are counted again
  const move = async () => {
    const step = moves;
    moves = [];
    touched.push(...step.flatMap(({ code, from, to }) => [{ code, productId: to }, { code, productId: from }]));
    try {
      await moveItems(prisma, chain, step, withDbRetry);
      out.rehomed += step.length;
    } catch (e) {
      out.warnings.push(`history of ${step.length} item(s) stayed on their old product: ${e.message}`);
    }
  };
  const shelfOf = (it) => {
    if (it.place || !writeMappings) return it.place;
    const aisle = aisleText(it);
    return placeByAisles(it.name, categorize(it.name), aisle ? [{ store: chain, aisle }] : [], new Map());
  };
  for (const it of valid) {
    const sku = String(it.chainItemcode);
    const bc = matchableBarcode(it.barcode);
    try {
      let pid = skuToPid.get(sku) || (bc ? barcodeToPid.get(bc) : null);
      if (pid) {
        out.existing++;
        // The SKU mapping already existed and this item carries a GTIN → the
        // catalog can PROVE what the mapping only asserted. Without this the
        // stamp landed once, on the run that created the mapping, and never
        // again (matched_via was NULL on ~98% of rows on 2026-09-15).
        if (writeMappings && skuToPid.has(sku) && bc && skuToVia.get(sku) !== 'barcode') {
          const byBarcode = barcodeToPid.get(bc);
          if (byBarcode && byBarcode === pid) {
            toStamp.push(sku); // batched below
            skuToVia.set(sku, 'barcode');
          } else if (byBarcode) {
            // The chain's own GTIN names a DIFFERENT product than the stored
            // mapping. A barcode is proof: rebind, and say so out loud — a
            // rebind means the previous (name-based) link was wrong and any
            // comparison built on it was too.
            await withDbRetry('catalog rebind', () => prisma.chainProductMapping.update({
              where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: sku } },
              data: { productId: byBarcode, matchedVia: 'barcode', verifiedAt: new Date() },
            }));
            moves.push({ code: sku, name: it.name, from: pid, to: byBarcode });
            pid = byBarcode;
            skuToPid.set(sku, byBarcode);
            skuToVia.set(sku, 'barcode');
            out.rebound++;
          }
        }
        // Matched by barcode but no SKU mapping yet → add it (links offers next run).
        if (writeMappings && !skuToPid.has(sku)) {
          await withDbRetry('catalog map', () => prisma.chainProductMapping.upsert({
            where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: sku } },
            // Reached only when the SKU was unknown and `pid` came from the
            // barcode index — i.e. the chain's own GTIN matched this Product.
            create: { supermarket: chain, chainItemcode: sku, productId: pid, matchedVia: 'barcode', verifiedAt: new Date() },
            update: { productId: pid, matchedVia: 'barcode', verifiedAt: new Date() },
          }));
          skuToPid.set(sku, pid);
          skuToVia.set(sku, 'barcode');
          out.mapped++;
        }
        // Existing Product → optionally refresh its descriptive fields (batched
        // below so a run that changes nothing writes nothing).
        if (refreshFields) toRefresh.push([pid, it]);
        // An item that only came to the record by its name does not speak for the
        // one it was made from, and never over another size.
        const guess = skuToVia.get(sku) === 'cache';
        if (it.unitStated && it.unitInfo && !(guess && (stated.has(pid) || sizeConflict(it.name, sizeInfo.get(pid) ?? { name: '' }).conflict))) stated.set(pid, it.unitInfo);
      } else {
        const place = shelfOf(it);
        const created = await withDbRetry('catalog create', () => prisma.product.create({
          data: {
            name: oneAlphabet(it.name.trim()),
            barcode: bc || null,
            description: it.description?.trim() || null,
            imageUrl: it.imageUrl || null,
            brand: it.brand?.trim() || null,
            unitInfo: it.unitInfo?.trim() || null,
            browseCat: place?.cat ?? null,
            browseSub: place?.sub ?? null,
            browseLeaf: place?.leaf ?? null,
            supermarket: chain,
            storeId: store.id,
          },
        }));
        pid = created.id;
        if (writeMappings) {
          await withDbRetry('catalog map-new', () => prisma.chainProductMapping.upsert({
            where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: sku } },
            // Product was just created FROM this catalog item, so the mapping
            // is right by construction — but only a GTIN makes it comparable
            // across chains.
            create: { supermarket: chain, chainItemcode: sku, productId: pid, matchedVia: bc ? 'barcode' : 'catalog', verifiedAt: new Date() },
            update: { productId: pid, matchedVia: bc ? 'barcode' : 'catalog', verifiedAt: new Date() },
          }));
          skuToPid.set(sku, pid);
          skuToVia.set(sku, bc ? 'barcode' : 'catalog');
        }
        if (bc) barcodeToPid.set(bc, pid);
        out.created++;
      }
      const left = leaving.get(sku);
      if (left && left !== pid) moves.push({ code: sku, name: it.name, from: left, to: pid });
      if (moves.length >= 50) await move();
      // Name-based SKU mapping (not GTIN-proven) whose product has another pack
      // size: record no shelf price for it.
      const sInfo = skuToVia.get(sku) !== 'barcode' ? sizeInfo.get(pid) : null;
      if (sInfo && skuToPid.get(sku) === pid && sizeConflict(it.name, sInfo).conflict) {
        out.sizeConflicts++;
        console.log(`   [size-conflict] catalog: no shelf price for "${it.name}" ↛ "${sInfo.name}"`);
      } else if (it.baseline !== false) {
        const code = normItemcode(it.chainItemcode);
        const key = `${pid}|${code ?? ''}`;
        if (!wantPrice.has(key)) wantPrice.set(key, { productId: pid, chainItemcode: code, price: it.price });
      }
    } catch {
      out.errors++;
    }
  }

  if (moves.length) await move();

  // Provenance stamps for mappings we already had, batched: one UPDATE per 500
  // SKUs instead of one per item. NOT matchedVia:'barcode' is belt-and-braces —
  // the in-memory filter above already excluded those, but the guard means a
  // concurrent run can never downgrade a stamp.
  for (let i = 0; i < toStamp.length; i += 500) {
    const chunk = toStamp.slice(i, i + 500);
    const res = await withDbRetry('catalog stamp', () => prisma.chainProductMapping.updateMany({
      where: { supermarket: chain, chainItemcode: { in: chunk }, NOT: { matchedVia: 'barcode' } },
      data: { matchedVia: 'barcode', verifiedAt: new Date() },
    }));
    out.stamped += res.count;
  }

  // Optional descriptive-field refresh (refreshFields). Reads the current
  // values first and writes only real diffs, so the steady state is ~2 queries
  // per 500 products instead of one UPDATE per product.
  if (toRefresh.length > 0) {
    const byPid = new Map(toRefresh); // last item wins for a duplicated product
    const ids = [...byPid.keys()];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const current = await withDbRetry('catalog refresh read', () => prisma.product.findMany({
        where: { id: { in: chunk } },
        select: { id: true, name: true, description: true, imageUrl: true, brand: true, unitInfo: true },
      }));
      for (const row of current) {
        const it = byPid.get(row.id);
        if (!it) continue;
        const next = {
          name: oneAlphabet(it.name.trim()),
          description: it.description?.trim() || null,
          imageUrl: it.imageUrl || null,
          brand: it.brand?.trim() || null,
          unitInfo: it.unitInfo?.trim() || null,
        };
        // Never blank a field we already have with a null the source omitted.
        for (const k of Object.keys(next)) if (next[k] == null) next[k] = row[k];
        if (Object.keys(next).every((k) => next[k] === row[k])) continue;
        try {
          await withDbRetry('catalog refresh', () => prisma.product.update({ where: { id: row.id }, data: next }));
          out.refreshed++;
        } catch {
          out.errors++;
        }
      }
    }
  }

  // «Τομάτες 2,65 €» in the product list needs «Το κιλό» beside it. The store's
  // own products only: another store may sell the same one by the pack.
  const byUnit = new Map();
  for (const [pid, unit] of stated) byUnit.set(unit, [...(byUnit.get(unit) ?? []), pid]);
  for (const [unit, ids] of byUnit) {
    for (let i = 0; i < ids.length; i += 500) {
      const res = await withDbRetry('catalog stated unit', () => prisma.product.updateMany({
        where: { id: { in: ids.slice(i, i + 500) }, supermarket: chain, OR: [{ unitInfo: null }, { unitInfo: { not: unit } }] },
        data: { unitInfo: unit },
      }));
      out.refreshed += res.count;
    }
  }

  try {
    const plan = await photoPlan();
    out.photos = await savePhotos(prisma, plan, withDbRetry);
    if (out.photos) console.log(`      photos: ${plan.filter((x) => !x.was).length} products without one got it, ${plan.filter((x) => x.was).length} renewed`);
  } catch (e) {
    out.warnings.push(`product photos failed (non-fatal): ${e.message}`);
  }

  // Shelf-price snapshots, on-change, compared per SKU (SRV-02): the latest
  // 'normal' row per (product, SKU); a SKU with no row of its own falls back to
  // the product's newest pre-SRV-02 row (no itemcode) so history is not duplicated.
  // Unchanged SKUs get lastSeenAt = run time in batched UPDATEs.
  const wants = [...wantPrice.values()];
  const latest = await fetchLatestRows(
    prisma, chain, wants.map((w) => w.productId), withDbRetry, 'catalog last-normal', { kind: 'normal' });
  const live = writeMappings ? await withDbRetry('catalog live offers', () => prisma.discount.findMany({
    where: { supermarket: chain, isActive: true, validUntil: { gt: runStart }, productId: { not: null } },
    select: { productId: true, chainItemcode: true, discountedPrice: true, offerType: true, description: true } })) : [];
  const { toWrite, seenUnchanged, onOffer } = planNormalSnapshots(wants, latest, chain, new Date(), offerPricesOf(live));
  out.unchanged += seenUnchanged.length;
  if (onOffer.length) console.log(`      ${onOffer.length} item(s) show the price of their offer: no regular price from them`);
  for (let i = 0; i < toWrite.length; i += 1000) {
    const chunk = toWrite.slice(i, i + 1000);
    await withDbRetry('catalog snap insert', () => prisma.priceSnapshot.createMany({ data: chunk }));
    out.snapshots += chunk.length;
  }
  touched.push(...toWrite.map((s) => ({ code: writeMappings ? s.chainItemcode ?? null : null, productId: s.productId })));
  try {
    await bumpLastSeen(prisma, pickSnapshotIdsToBump(seenUnchanged, latest), runStart, withDbRetry);
  } catch (e) {
    out.warnings.push(`lastSeenAt bump failed (non-fatal): ${e.message}`);
  }

  // What this run learned besides prices (2026-11-23): every barcode the source
  // gave, under its source and item (item_barcodes), and — for a store's own
  // catalog — the store's own name for each item code. Feeds barcode matching
  // (src/scripts/barcode-links.mjs). Non-fatal: prices above are already saved.
  try {
    const source = barcodeSource ?? (writeMappings ? chain : sourceLabel);
    const bc = await recordItemBarcodes(prisma, valid
      .filter((it) => normalizeBarcode(it.barcode))
      .map((it) => ({
        source,
        chain,
        sourceItemId: String(it.chainItemcode ?? normalizeBarcode(it.barcode)),
        name: it.name,
        barcode: it.barcode,
        // Only a store's own catalog names its item code; Wolt ids are not.
        chainItemcode: writeMappings ? String(it.chainItemcode) : null,
        matchedVia: writeMappings ? 'source' : null,
      })));
    out.barcodesRecorded = bc.rows;
    if (writeMappings) out.namesUpdated = (await recordItemNames(prisma, chain, valid)).updated;
    console.log(`      barcodes recorded: ${bc.rows} (source ${source})${writeMappings ? `, store names updated: ${out.namesUpdated}` : ''}`);
  } catch (e) {
    out.warnings.push(`barcode/name recording failed (non-fatal): ${e.message}`);
  }
  // The store's own whole catalogue: did an aisle stop coming in? (lib/aisle-watch)
  if (writeMappings && sourceLabel === 'catalog' && out.healthOk && !NEW_RANGE_EVERY_WEEK.has(chain)) {
    try {
      const missing = await checkAisles(prisma, chain, valid, athensToday(runStart));
      out.warnings.push(...missing);
      for (const line of missing) console.log(`   ⚠️ ${line}`);
    } catch (e) {
      out.warnings.push(`aisle check failed (non-fatal): ${e.message}`);
    }
  }
  if (writeMappings) {
    try {
      const a = await recordItemAisles(prisma, chain, valid);
      if (a.items) console.log(`      aisles: ${a.items} items, ${a.updated} updated`);
    } catch (e) {
      out.warnings.push(`aisle recording failed (non-fatal): ${e.message}`);
    }
  }

  if (out.errors > 0) {
    out.healthOk = false;
    out.warnings.push(`${out.errors} catalog item(s) failed while writing.`);
  }

  console.log(`   🗂️ catalog [${chain}]: ${out.created} created, ${out.existing} existing (+${out.mapped} newly mapped), ${out.snapshots} snapshots, ${out.unchanged} unchanged, ${out.errors} err (of ${out.total})`);
  if (out.sizeConflicts) console.log(`      ${out.sizeConflicts} shelf price(s) NOT recorded: SKU mapped to a product of another pack size`);
  console.log(`      provenance: ${out.stamped} stamped 'barcode', ${out.rebound} rebound by GTIN, ${out.rehomed} item(s) moved with their history${refreshFields ? `, ${out.refreshed} products refreshed` : ''}`);
  if (!dryRun) await recountAfterImport(prisma, chain, touched, out.warnings, withDbRetry);
  await recordCatalogRun(prisma, chain, runStart, out, dryRun, sourceLabel);
  // Regular prices changed: expire the site's cached pages now (app/api/revalidate).
  if (!dryRun) await revalidateSite(`${chain} catalogue`);
  return out;
}
