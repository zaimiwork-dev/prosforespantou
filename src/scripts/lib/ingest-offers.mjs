// Shared offer-ingestion pipeline.
//
// Every chain adapter (src/scripts/adapters/*.mjs) produces a list of OfferItem
// objects and hands them here. This file is the ONLY place that writes Discount,
// PriceSnapshot, ChainProductMapping and PendingMatch rows for chain-direct
// ingestion — so the matching logic and the safety rules live in one spot.
//
// See src/scripts/adapters/CONTRACT.md for the OfferItem shape.

import 'dotenv/config';
import { computeHotScore } from '../../lib/hotness.ts';
import { alertMatchesDiscount } from '../../lib/alert-match.ts';
import { categorizeForChain, hasChainMap } from '../../lib/categories.ts';
import { isUniversalGtin } from '../../lib/gtin.ts';
import { sizeConflict, sizeLinkAction } from '../../lib/pack-info.ts';
import { productIdByBarcode, productIdsByBarcode } from '../../lib/barcode-products.ts';
import { snapshotLookupWhere, pickSnapshotIdsToBump, fetchLatestRows, bumpLastSeen, offerReappeared } from './snapshot-seen.mjs';
import { pickUnchanged, saveUnchanged } from './unchanged-offers.mjs';
import { revalidateSite } from './revalidate-site.mjs';

// Chain slug → Store.name (must match what's already in the DB).
export const SM_MAPPING = {
  ab: 'AB Vassilopoulos',
  lidl: 'Lidl',
  sklavenitis: 'Σκλαβενίτης',
  mymarket: 'My Market',
  masoutis: 'Μασούτης',
  bazaar: 'Bazaar',
  kritikos: 'Κρητικός',
  marketin: 'Market In',
  galaxias: 'Γαλαξίας',
  efresh: 'e-fresh',
  discountmarkt: 'Discount Markt',
};

// ── Barcode normalization (GTIN-14 → GTIN-13) ───────────────────────────────
// Same logic as wolt-canonical-scraper.mjs — kept identical so a barcode from
// any source normalizes to the same canonical key.
function gtin13CheckDigit(twelve) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(twelve[i], 10) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}
export function normalizeBarcode(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) return null;
  if (s.length === 14 && /^[01]/.test(s)) {
    const twelve = s.slice(1, 13);
    return twelve + gtin13CheckDigit(twelve);
  }
  return s;
}
// The barcode that may tie an item to a Product: a universal GTIN only. An
// in-store code (2…, weight/price in the digits — lib/gtin) is the store's own
// number and can mean a different item in another store, so it never proves a
// match. normalizeBarcode itself keeps it (catalogs filter on "has a code").
export function matchableBarcode(raw) {
  const bc = normalizeBarcode(raw);
  return bc && isUniversalGtin(bc) ? bc : null;
}

// ── Small DB retry — survives Neon/Supabase pooler cold-start ────────────────
const RETRY_DELAYS = [5000, 10000, 20000, 30000];
export async function withDbRetry(label, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      // 2026-09-09: five nightly jobs died on one Supabase pooler blip whose
      // errors (EAUTHQUERY, "auth_query secret check timed out", "canceling
      // statement due to statement timeout") matched none of the old patterns.
      const transient = /EAUTHTIMEOUT|EAUTHQUERY|ECONNREFUSED|ECONNRESET|ETIMEDOUT|Connection terminated|auth_query|statement timeout|08006|57014/i.test(e.message || '');
      if (!transient || attempt >= RETRY_DELAYS.length) throw e;
      const delay = RETRY_DELAYS[attempt];
      console.log(`   ⏳ DB hiccup on ${label} — retry ${attempt + 1} in ${delay / 1000}s`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

// ── Wrong-size link guard (audit 2026-12-13) ─────────────────────────────────
// An offer must not be linked to a canonical Product of a DIFFERENT pack size
// («Parodontax 500ml» → «… 560ml»): the product would carry the wrong price.
// Name-derived links (chain SKU mapping that is not GTIN-proven, MatchCache) are
// REFUSED on a size conflict; a GTIN-proven link is only logged (the GTIN wins,
// the owner reviews). Product {name, unitInfo} are cached per process and
// preloaded per run (preloadProductInfo) so this costs ~no extra queries.
const productInfo = new Map();
async function productInfoOf(prisma, productId) {
  if (!productInfo.has(productId)) {
    productInfo.set(productId, await prisma.product.findUnique({ where: { id: productId }, select: { name: true, unitInfo: true } }));
  }
  return productInfo.get(productId);
}
async function preloadProductInfo(prisma, chain, items) {
  const codes = items.map((i) => (i.chainItemcode != null ? String(i.chainItemcode) : null)).filter(Boolean);
  const names = [...new Set(items.map((i) => i.name))];
  const ids = new Set();
  const mappings = new Map(); // the run's known SKUs, for writeUnchanged
  for (let i = 0; i < codes.length; i += 500) {
    const rows = await withDbRetry('size preload mappings', () => prisma.chainProductMapping.findMany({
      where: { supermarket: chain, chainItemcode: { in: codes.slice(i, i + 500) } }, select: { chainItemcode: true, productId: true, matchedVia: true } }));
    for (const r of rows) { ids.add(r.productId); mappings.set(r.chainItemcode, r); }
  }
  for (let i = 0; i < names.length; i += 500) {
    const rows = await withDbRetry('size preload cache', () => prisma.matchCache.findMany({
      where: { supermarket: chain, rawName: { in: names.slice(i, i + 500) } }, select: { productId: true } }));
    for (const r of rows) ids.add(r.productId);
  }
  const need = [...ids].filter((id) => !productInfo.has(id));
  for (let i = 0; i < need.length; i += 500) {
    const rows = await withDbRetry('size preload products', () => prisma.product.findMany({
      where: { id: { in: need.slice(i, i + 500) } }, select: { id: true, name: true, unitInfo: true } }));
    for (const r of rows) productInfo.set(r.id, { name: r.name, unitInfo: r.unitInfo });
  }
  return mappings;
}
// 'allow' | 'log' | 'refuse' — see sizeLinkAction in lib/pack-info.
async function sizeAction(prisma, item, productId, provenByBarcode) {
  const p = await productInfoOf(prisma, productId);
  if (!p) return 'allow';
  const r = sizeConflict(item.name, p);
  const action = sizeLinkAction(provenByBarcode, r.conflict);
  if (action === 'refuse') console.log(`   [size-conflict] refused: "${item.name}" ↛ "${p.name}" (${r.reason})`);
  else if (action === 'log') console.log(`   [size-conflict:barcode] kept (GTIN-proven): "${item.name}" ~ "${p.name}" (${r.reason})`);
  return action;
}

// ── Per-item match: barcode-first waterfall, never invents a Product ─────────
// Returns { productId } or { productId: null } (→ caller routes to Review Queue).
// When dryRun is true, performs only reads — never writes mappings/cache.
async function matchItem(prisma, item, chain, dryRun) {
  let sizeRefused = false; // a name-based link was refused for its pack size
  // Bind a chain SKU → Product mapping so future runs hit step 1 directly.
  async function bind(productId, via) {
    if (dryRun || !item.chainItemcode) return;
    const stamp = { matchedVia: via, verifiedAt: new Date() };
    await prisma.chainProductMapping.upsert({
      where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: String(item.chainItemcode) } },
      create: { supermarket: chain, chainItemcode: String(item.chainItemcode), productId, ...stamp },
      // A barcode match is proof and may overwrite anything. A name match must
      // never downgrade a mapping that was previously proven by GTIN.
      update: via === 'barcode' ? { productId, ...stamp } : { productId },
    });
  }

  // 1. Known chain SKU → instant hit, no work.
  if (item.chainItemcode) {
    const mapping = await prisma.chainProductMapping.findUnique({
      where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: String(item.chainItemcode) } },
    });
    if (mapping) {
      // A step-1 hit used to return immediately and never re-verify, so
      // `matchedVia` was stamped ONLY on the run that first created the
      // mapping — leaving it NULL on ~98% of rows (measured 2026-09-15) even
      // for chains whose items carry a GTIN on every run. Provenance is what
      // decides whether a comparison is provable, so re-check here whenever the
      // item carries a barcode and the mapping isn't already barcode-proven.
      // Cost: ONE extra product lookup per still-unstamped item, which drops to
      // zero as the stamps land (`matchedVia === 'barcode'` short-circuits).
      const itemBarcode = matchableBarcode(item.barcode);
      if (itemBarcode && mapping.matchedVia !== 'barcode') {
        // Main GTIN, alias, or a merged record's — always the live Product (lib/barcode-products).
        const byBarcodeId = await productIdByBarcode(prisma, itemBarcode);
        const byBarcode = byBarcodeId ? { id: byBarcodeId } : null;
        if (byBarcode && byBarcode.id === mapping.productId) {
          // Same product, now proven. Stamp it.
          if (!dryRun) {
            await prisma.chainProductMapping.update({
              where: { id: mapping.id },
              data: { matchedVia: 'barcode', verifiedAt: new Date() },
            });
          }
          return { productId: mapping.productId, via: 'mapping', restamped: true };
        }
        if (byBarcode) {
          // The chain's own GTIN points at a DIFFERENT product than the stored
          // mapping. A barcode is proof and may overwrite anything (the
          // never-downgrade rule only forbids the reverse), so rebind — this is
          // exactly the stale name-match the provenance work exists to correct.
          await bind(byBarcode.id, 'barcode');
          return { productId: byBarcode.id, via: 'mapping', rebound: true };
        }
        // Barcode unknown to the catalog → nothing proven, leave the mapping.
      }
      const act = await sizeAction(prisma, item, mapping.productId, mapping.matchedVia === 'barcode');
      if (act !== 'refuse') return { productId: mapping.productId, via: 'mapping', sizeLogged: act === 'log' };
      // Refused: the stored mapping is a name-based guess of another size. Keep
      // going — a cache hit that passes the guard may legitimately replace it.
      sizeRefused = true;
    }
  }

  // 2. Barcode → canonical Product. Record a mapping so step 1 hits next time.
  const barcode = matchableBarcode(item.barcode);
  if (barcode) {
    const productId = await productIdByBarcode(prisma, barcode);
    if (productId) {
      // GTIN-proven: never refused, only reported.
      const act = await sizeAction(prisma, item, productId, true);
      await bind(productId, 'barcode');
      return { productId, via: 'barcode', sizeLogged: act === 'log' };
    }
  }

  // 3. MatchCache — a name match a previous LLM run already resolved.
  const cached = await prisma.matchCache.findUnique({
    where: { rawName_supermarket: { rawName: item.name, supermarket: chain } },
  });
  if (cached) {
    if ((await sizeAction(prisma, item, cached.productId, false)) === 'refuse') {
      sizeRefused = true; // no bind, no lastUsedAt bump: the cache row is stale
    } else {
      if (!dryRun) {
        await prisma.matchCache.update({ where: { id: cached.id }, data: { lastUsedAt: new Date() } });
      }
      await bind(cached.productId, 'cache');
      return { productId: cached.productId, via: 'cache' };
    }
  }

  // 4. No deterministic match — the LLM matcher (separate pass) handles these.
  return { productId: null, via: 'none', sizeRefused };
}

function normalizeOfferType(raw, originalPrice) {
  const value = String(raw || '').trim().toLowerCase();
  // Loyalty-points promotions (owner 2026-11-23: shown, clearly labelled):
  // the price is the regular one, the reward is card points. Its own kind so
  // cards can say so and no promo-price snapshot is written for it.
  if (value === 'points') return 'points';
  if (value === 'strikethrough') return 'strikethrough';
  if (value === 'mono' || value === 'multibuy') return 'mono';

  // Chain-native labels that mean "published before/after price" when an
  // original price is present. If the adapter could not prove an original
  // price, keep it in the hidden-reference bucket (`mono`).
  if (
    value === 'amount' ||
    value === 'percentage' ||
    value.includes('percent') ||
    value.includes('price promotion') ||
    value.includes('discount')
  ) {
    return originalPrice ? 'strikethrough' : 'mono';
  }

  // Chain-native labels for single-price / mechanic promos where the reference
  // price is hidden or not trustworthy enough to compute a percent.
  if (
    value === 'super' ||
    value.includes('multi') ||
    value.includes('free') ||
    value.includes('grocery')
  ) {
    return 'mono';
  }

  return originalPrice ? 'strikethrough' : 'mono';
}

// What an offer's row says about this item.
function offerData(item, productId, storeId, chain, source, now, unmappedLabels) {
  const validFrom = item.validFrom ? new Date(item.validFrom) : now;
  const validUntil = item.validUntil
    ? new Date(item.validUntil)
    : new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const originalPrice =
    item.originalPrice && item.originalPrice > item.price ? item.originalPrice : null;
  const discountPercent = originalPrice
    ? Math.round((1 - item.price / originalPrice) * 100)
    : null;
  const offerType = normalizeOfferType(item.offerType, originalPrice);

  // The adapter's item.category is the chain's native label → keep it as the
  // subcategory (provenance!) and derive the department through the per-chain
  // native map first, keywords as fallback. Labels the map doesn't know are
  // collected so the run report can surface them for curation.
  const nativeCat = item.category && item.category !== 'Άλλο' ? item.category : null;
  const { dept, mapped } = categorizeForChain(chain, item.name, nativeCat);
  if (!mapped && nativeCat && hasChainMap(chain) && unmappedLabels) unmappedLabels.add(nativeCat);
  return {
    productName: item.name,
    category: dept,
    subcategory: nativeCat,
    discountedPrice: item.price,
    originalPrice,
    discountPercent,
    // Phase 9: persist WHY this is an offer using the shared vocabulary only:
    // strikethrough = published reference price, mono = hidden/implicit reference.
    offerType,
    validFrom,
    validUntil,
    // Honest-dates flag: TRUE only when the CHAIN supplied the end date (AB
    // promo endDate, Lidl badge dates). FALSE = validUntil above is our +14d
    // bookkeeping default and the UI must not present it as a real expiry.
    // Recomputed on every update, so a chain that starts/stops publishing
    // dates self-corrects on the next run.
    datesFromSource: Boolean(item.validUntil),
    imageUrl: item.imageUrl || null,
    // Adapters use `description` for chain-printed sticker text ("-25%",
    // "1+1", "ΧΑΜΗΛΗ ΤΙΜΗ", weight/pack size, etc). The UI surfaces this as
    // a fallback badge when discountPercent is null.
    description: item.description || null,
    storeId,
    productId,
    supermarket: chain,
    source,
    chainItemcode: item.chainItemcode != null ? String(item.chainItemcode) : null,
    isActive: true,
  };
}

// hotScore at write time uses clicks=0 for new rows or the existing lifetime
// clickCount on update; the daily recompute cron is the authoritative pass.
const hotScoreOf = (data, existing, now) => computeHotScore({
  productName: data.productName,
  description: data.description,
  discountPercent: data.discountPercent,
  createdAt: existing ? existing.createdAt : now,
  clicks: existing ? existing.clickCount : 0,
});

// Everything this run saw unchanged, saved in bulk (lib/unchanged-offers).
// Returns the items it saved; the rest go one by one.
async function writeUnchanged(prisma, items, mappings, storeId, chain, source, unmappedLabels) {
  const live = await withDbRetry('live offers', () => prisma.discount.findMany({
    where: { supermarket: chain, source, isActive: true, productId: { not: null }, chainItemcode: { not: null } },
    select: { id: true, chainItemcode: true, productId: true, discountedPrice: true, isActive: true, storeId: true, createdAt: true, clickCount: true } }));
  const unproven = [...new Set(items
    .filter((it) => it.chainItemcode != null && mappings.has(String(it.chainItemcode)) && mappings.get(String(it.chainItemcode)).matchedVia !== 'barcode')
    .map((it) => matchableBarcode(it.barcode)).filter(Boolean))];
  const inCatalog = new Set();
  for (let i = 0; i < unproven.length; i += 500) {
    const found = await withDbRetry('barcodes', () => productIdsByBarcode(prisma, unproven.slice(i, i + 500)));
    for (const [code] of found) inCatalog.add(code);
  }
  const picked = pickUnchanged(items, {
    mappings, storeId, inCatalog,
    existing: new Map(live.map((d) => [d.chainItemcode, d])),
    barcodeOf: (it) => matchableBarcode(it.barcode),
    sizeFits: (it, productId, proven) => {
      const p = productInfo.get(productId);
      return Boolean(p) && sizeLinkAction(proven, sizeConflict(it.name, p).conflict) === 'allow';
    },
  });
  const now = new Date();
  const rows = picked.map(({ item, row }) => {
    const data = offerData(item, row.productId, storeId, chain, source, now, unmappedLabels);
    return { id: row.id, productId: row.productId, data: { ...data, hotScore: hotScoreOf(data, row, now) } };
  });
  const written = await saveUnchanged(prisma, rows, withDbRetry);
  return picked.filter(({ row }) => written.has(row.id)).map(({ item, row }) => ({ item, productId: row.productId }));
}

// ── Write/update one Discount + a PriceSnapshot if the price moved ───────────
// productId may be NULL (display-first): the offer is shown to users with the
// chain's own data, and the resolver/admin claims the row with a productId
// later. The chain's SKU is the dedup key for these rows — without it a
// productless offer can't be written (no stable identity across runs).
async function writeOffer(prisma, item, productId, storeId, chain, source, runStart, unmappedLabels) {
  const now = new Date();
  const matchedProductId = productId;
  const chainItemcode = item.chainItemcode != null ? String(item.chainItemcode) : null;
  if (!productId && !chainItemcode) return { snapshotWritten: false, skipped: true };
  const data = offerData(item, productId, storeId, chain, source, now, unmappedLabels);
  const { originalPrice, discountPercent, category: dept } = data;

  // Dedup: the chain's SKU is the strongest identity (works with or without a
  // product match); fall back to (productId, chain, source) for legacy rows
  // written before chainItemcode existed.
  let existing = chainItemcode
    ? await prisma.discount.findFirst({
        where: { supermarket: chain, source, chainItemcode },
      })
    : null;
  if (!existing && productId) {
    existing = await prisma.discount.findFirst({
      where: { productId, supermarket: chain, source },
    });
  }

  // Two chain SKUs mapped to one productId (usually a stale mis-mapping, e.g.
  // pack-size variants) used to take turns overwriting the same row — the
  // visible price flip-flopped between runs and every flip wrote a bogus
  // PriceSnapshot. First writer this run owns the row; later SKUs are skipped.
  // Keep the disputed chain SKU visible but remove its canonical link. This
  // supersedes the former winner-takes-row behavior described above.
  let mappingCollision = false;
  if (
    existing && chainItemcode && existing.chainItemcode &&
    existing.chainItemcode !== chainItemcode && existing.updatedAt >= runStart
  ) {
    existing = null;
    productId = null;
    data.productId = null;
    mappingCollision = true;
  } else if (existing?.chainItemcode === chainItemcode && existing.productId === null && matchedProductId) {
    const claimedByAnotherSku = await prisma.discount.findFirst({
      where: {
        productId: matchedProductId,
        supermarket: chain,
        source,
        isActive: true,
        chainItemcode: { not: chainItemcode },
      },
      select: { id: true },
    });
    if (claimedByAnotherSku) {
      productId = null;
      data.productId = null;
      mappingCollision = true;
    }
  }
  const hotScore = hotScoreOf(data, existing, now);
  let discountId;
  if (existing) {
    await prisma.discount.update({ where: { id: existing.id }, data: { ...data, hotScore } });
    discountId = existing.id;
  } else {
    const created = await prisma.discount.create({ data: { ...data, hotScore } });
    discountId = created.id;
  }

  // Alertable = the offer just became visible to a watcher: a brand-new row,
  // or a price DROP vs what we last showed. A standing offer (already active,
  // same/higher price) is NOT alertable, so a week-long offer can't re-email
  // nightly. The caller collects these and fires the keyword-alert engine once.
  const alert = (!existing || item.price < existing.discountedPrice)
    ? { discountId, productName: item.name, supermarket: chain, category: dept,
        discountedPrice: item.price, originalPrice, discountPercent }
    : null;

  // PriceSnapshot — only when THIS offer's stored price actually moved
  // (guards against shared-productId rows re-recording each other's price).
  // Snapshots hang off the Product, so productless offers get history only
  // once they're claimed.
  let snapshotWritten = false;
  let seen = null; // present and price unchanged: the caller bumps lastSeenAt in one batch
  const priceMoved = !existing || existing.discountedPrice !== item.price;
  // Back after it had ended: a new offer period, recorded as its own snapshot.
  const reappeared = offerReappeared(existing);
  // A points offer is at the REGULAR price: recording it as a promo price would
  // put a fake offer dot in the price history (the catalogue records the
  // regular price as kind 'normal').
  if (productId && (priceMoved || reappeared) && data.offerType !== 'points') {
    // Per-SKU (SRV-02): with an itemcode the comparison is against THIS SKU's
    // own latest snapshot; without one, today's product-wide rule.
    let last = await prisma.priceSnapshot.findFirst({
      where: snapshotLookupWhere(productId, chain, chainItemcode),
      orderBy: { recordedAt: 'desc' },
    });
    if (!last && chainItemcode) {
      // History written before the column existed has no itemcode: compare with
      // the product's newest such row so the first run does not duplicate it.
      last = await prisma.priceSnapshot.findFirst({
        where: { productId, supermarket: chain, chainItemcode: null },
        orderBy: { recordedAt: 'desc' },
      });
    }
    if (!last || last.price !== item.price || reappeared) {
      // This path only runs for OFFER rows, so the snapshot is a promo price:
      // strikethrough when a reference price was published, else mono. The
      // 'normal' kind comes from the separate full-catalog pass (Phase 9 §2).
      await prisma.priceSnapshot.create({
        data: {
          productId,
          supermarket: chain,
          price: item.price,
          isDiscounted: !!originalPrice,
          kind: data.offerType,
          chainItemcode,
          lastSeenAt: now,
        },
      });
      snapshotWritten = true;
    } else {
      seen = { productId, chainItemcode, price: item.price, snapshotId: last.id };
    }
  } else if (productId) {
    // Price did not move vs the stored Discount: no snapshot read here (that
    // would be a query per item). The latest snapshot is resolved in one batch
    // at the end of the run.
    seen = { productId, chainItemcode, price: item.price };
  }
  return { snapshotWritten, alert, mappingCollision, seen };
}

// ── Full-catalog price baseline (Phase 9) ────────────────────────────────────
// Records a 'normal' PriceSnapshot for catalog items that are NOT on offer, so
// price history has a true shelf-price baseline (prove a "-X%"/ΜΟΝΟ is real;
// fire watch-list alerts when a tracked item actually drops). Same
// deterministic waterfall as offers (chain SKU → barcode → cache); UNMATCHED
// items are skipped — we never write productless baseline rows. NO Discount
// rows: the public UI stays offers-only. On-change only. The caller MUST pass
// only NON-offer items at their shelf price — an on-offer item's price is
// already captured by ingestOffers as mono/strikethrough, and labelling it
// 'normal' would poison the very baseline this exists to build.
async function recordBaselineRun(prisma, chain, runStart, out, dryRun) {
  if (dryRun) return;
  try {
    await withDbRetry('record run', () => prisma.ingestRun.create({
      data: {
        chain,
        source: 'baseline',
        startedAt: runStart,
        scrapedItems: out.total,
        matched: out.matched,
        reviewQueued: out.unmatched,
        unmatchedShown: 0,
        priceChanges: out.written,
        deactivated: 0,
        errors: out.errors,
        healthOk: out.healthOk,
        warnings: out.warnings,
      },
    }));
  } catch (e) {
    console.log(`   ⚠️ could not record baseline IngestRun: ${e.message}`);
  }
}

export async function ingestBaseline({ chain, items, dryRun = false }) {
  if (!chain || !SM_MAPPING[chain]) throw new Error(`Unknown chain slug: "${chain}"`);
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const { default: prisma } = await import('../../lib/prisma.ts');
  const runStart = new Date();
  const out = { total: items.length, matched: 0, written: 0, unchanged: 0, unmatched: 0, errors: 0, healthOk: true, warnings: [] };
  const valid = items.filter((it) => it && it.price > 0);
  if (valid.length === 0) {
    out.healthOk = false;
    out.warnings.push('Baseline adapter returned 0 valid shelf-price items.');
    console.log('   📒 baseline: no valid items');
    await recordBaselineRun(prisma, chain, runStart, out, dryRun);
    return out;
  }

  // Batched, not per-item: a full catalog is 10k–20k rows and per-item queries
  // would blow the CI timeout. Preload the three lookups in a handful of
  // queries, resolve in memory, bulk-insert. Same deterministic waterfall as
  // offers — chain SKU mapping → barcode → name cache — and UNMATCHED items
  // are skipped (never a productless baseline row).
  const [mappings, cache] = await Promise.all([
    withDbRetry('baseline mappings', () =>
      prisma.chainProductMapping.findMany({ where: { supermarket: chain }, select: { chainItemcode: true, productId: true } })),
    withDbRetry('baseline cache', () =>
      prisma.matchCache.findMany({ where: { supermarket: chain }, select: { rawName: true, productId: true } })),
  ]);
  const skuToPid = new Map(mappings.map((m) => [m.chainItemcode, m.productId]));
  const nameToPid = new Map(cache.map((c) => [c.rawName, c.productId]));

  // Barcode lookup only for items the SKU map didn't already resolve.
  const needBarcode = [...new Set(
    valid.filter((it) => !(it.chainItemcode && skuToPid.has(String(it.chainItemcode))))
      .map((it) => matchableBarcode(it.barcode)).filter(Boolean)
  )];
  const barcodeToPid = new Map();
  for (let i = 0; i < needBarcode.length; i += 500) {
    const chunk = needBarcode.slice(i, i + 500);
    // Main GTIN, alias, or a merged record's — always the live Product (lib/barcode-products).
    const found = await withDbRetry('baseline barcodes', () => productIdsByBarcode(prisma, chunk));
    for (const [code, id] of found) barcodeToPid.set(code, id);
  }

  // Resolve each item → productId (one row per product per run).
  const wantPrice = new Map(); // productId → shelf price
  for (const it of valid) {
    const pid = (it.chainItemcode && skuToPid.get(String(it.chainItemcode)))
      || barcodeToPid.get(matchableBarcode(it.barcode))
      || nameToPid.get(it.name);
    if (!pid) { out.unmatched++; continue; }
    out.matched++;
    if (!wantPrice.has(pid)) wantPrice.set(pid, it.price);
  }
  if (dryRun || wantPrice.size === 0) {
    if (wantPrice.size === 0) {
      out.healthOk = false;
      out.warnings.push('No baseline items matched a Product; no normal-price snapshots could be written.');
      await recordBaselineRun(prisma, chain, runStart, out, dryRun);
    }
    console.log(`   📒 baseline (dry=${dryRun}): ${out.matched} matched / ${out.unmatched} unmatched (of ${out.total})`);
    return out;
  }

  // On-change dedup: latest 'normal' snapshot price per product (DISTINCT ON).
  const pids = [...wantPrice.keys()];
  const lastNormal = new Map();
  for (let i = 0; i < pids.length; i += 1000) {
    const chunk = pids.slice(i, i + 1000);
    const snaps = await withDbRetry('baseline last-normal', () =>
      prisma.priceSnapshot.findMany({
        where: { supermarket: chain, kind: 'normal', productId: { in: chunk } },
        orderBy: [{ productId: 'asc' }, { recordedAt: 'desc' }],
        distinct: ['productId'],
        select: { productId: true, price: true },
      }));
    for (const s of snaps) lastNormal.set(s.productId, s.price);
  }

  const toWrite = [];
  for (const [pid, price] of wantPrice) {
    if (lastNormal.get(pid) === price) { out.unchanged++; continue; }
    toWrite.push({ productId: pid, supermarket: chain, price, isDiscounted: false, kind: 'normal' });
  }
  for (let i = 0; i < toWrite.length; i += 1000) {
    const chunk = toWrite.slice(i, i + 1000);
    await withDbRetry('baseline insert', () => prisma.priceSnapshot.createMany({ data: chunk }));
    out.written += chunk.length;
  }
  console.log(`   📒 baseline: ${out.written} written, ${out.unchanged} unchanged, ${out.matched} matched / ${out.unmatched} unmatched (of ${out.total})`);
  await recordBaselineRun(prisma, chain, runStart, out, dryRun);
  return out;
}

// ── Watch-list alerts (Phase 9 §4) ───────────────────────────────────────────
// Fire the keyword-alert engine for offers that JUST appeared or dropped this
// run — the SAME engine the admin create-discount path uses, now triggered by
// the scraped pipeline too (it was dormant for scraped offers before). One
// email per alert per run with a 6h cooldown. Best-effort: a no-op without
// confirmed subscribers, and a silent console log without RESEND_API_KEY (see
// lib/email.ts). Caller wraps it so it can never fail the ingest.
async function fireWatchAlerts(prisma, alertable) {
  // Without a mail key every send is a console.log that returns ok:false —
  // but the cooldown below is stamped BEFORE the send, so an unconfigured
  // runner would silently consume each alert's 6h window on emails nobody
  // received. Skip the whole pass instead and say so once per run.
  if (!process.env.RESEND_API_KEY) {
    console.log('   ✉️  watch-alerts skipped — RESEND_API_KEY not set in this runner');
    return { matchedAlerts: 0, sent: 0, skipped: 'no-api-key' };
  }
  const alerts = await prisma.alert.findMany({
    where: { isActive: true, subscriber: { confirmedAt: { not: null }, unsubscribedAt: null } },
    include: { subscriber: true },
  });
  if (alerts.length === 0) return { matchedAlerts: 0, sent: 0 };

  const { sendAlertEmail } = await import('../../lib/email.ts');
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://prosforespantou.gr';
  const COOLDOWN_MS = 6 * 3600000;
  const now = Date.now();
  let matchedAlerts = 0, sent = 0;

  for (const a of alerts) {
    if (a.lastTriggeredAt && now - a.lastTriggeredAt.getTime() < COOLDOWN_MS) continue;
    const hit = alertable.find((d) => alertMatchesDiscount(a, d));
    if (!hit) continue;
    matchedAlerts++;
    // Mark triggered FIRST so the cooldown holds even if the email send fails.
    await prisma.alert.update({ where: { id: a.id }, data: { lastTriggeredAt: new Date() } });
    const r = await sendAlertEmail({
      email: a.subscriber.email,
      unsubToken: a.subscriber.unsubToken,
      keyword: a.keyword,
      productName: hit.productName,
      supermarketName: SM_MAPPING[hit.supermarket] || hit.supermarket,
      discountedPrice: Number(hit.discountedPrice),
      originalPrice: hit.originalPrice != null ? Number(hit.originalPrice) : null,
      discountPercent: hit.discountPercent ?? null,
      offerUrl: hit.discountId ? `${baseUrl}/offer/${hit.discountId}` : baseUrl,
    });
    if (r?.ok) sent++;
  }
  return { matchedAlerts, sent };
}

// ── Main entry point ─────────────────────────────────────────────────────────
// showUnmatched: display-first — items with no Product match are still written
// as visible productless Discounts (the chain's own name/price/image/dates),
// alongside their PendingMatch row. Opt OUT for feeds whose item data isn't
// trustworthy enough to publish unreviewed (e.g. Lidl's vision-OCR output).
// extraWarnings: pre-ingest notes from the adapter (e.g. image-mirror failures)
// that should ride along into the IngestRun record / Υγεία tab.
// partial: true means the adapter KNOWS it missed pages/categories. Writes may
// still happen, but stale deactivation is disabled regardless of item count.
// siteTotal: the list size the chain's own site reports for this feed (e.g.
// Masoutis's PassKey). When the run holds at least that many items, a drop
// below half of what is live is the chain shrinking its list, not a broken
// scrape, so SAFETY 2 lets deactivation run. Masoutis web went 790 → 290 on
// 2026-10-29 and the guard kept ~670 vanished offers live for a week.
// For the comparison of the two paths against real rows, in a transaction that
// is rolled back (never for an importer).
export const forTests = { preloadProductInfo, writeUnchanged, matchItem, writeOffer };

export async function ingestOffers({ chain, source, items, dryRun = false, showUnmatched = true, extraWarnings = [], partial = false, siteTotal = null }) {
  if (!chain || !SM_MAPPING[chain]) throw new Error(`Unknown chain slug: "${chain}"`);
  if (source !== 'web' && source !== 'leaflet') throw new Error(`source must be 'web' or 'leaflet', got "${source}"`);
  if (!Array.isArray(items)) throw new Error('items must be an array');

  const report = {
    chain, source, scrapedItems: items.length,
    matched: 0, viaMapping: 0, viaBarcode: 0, viaCache: 0,
    // Provenance repair on existing mappings (see matchItem step 1):
    //   restamped — same product, matchedVia NULL/weaker → stamped 'barcode'
    //   rebound   — the item's GTIN proved a DIFFERENT product; mapping moved
    restamped: 0, rebound: 0,
    // name-based links refused for a pack-size conflict (sizeConflicts) / GTIN-proven ones kept but logged
    sizeConflicts: 0, sizeConflictsBarcode: 0,
    reviewQueued: 0, unmatchedShown: 0, priceChanges: 0, errors: 0, deactivated: 0,
    healthOk: true, warnings: [...extraWarnings],
  };
  if (partial) {
    report.healthOk = false;
    report.warnings.push('Adapter marked this run partial — stale offers will NOT be deactivated.');
  }

  // The nightly data check (src/scripts/check-data-truth.mjs) runs adapters
  // with CAPTURE_DIR set: what the store shows right now is saved to
  // <dir>/<chain>-<source>.json and NOTHING is matched or written.
  if (process.env.CAPTURE_DIR) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    fs.mkdirSync(process.env.CAPTURE_DIR, { recursive: true });
    const file = path.join(process.env.CAPTURE_DIR, `${chain}-${source}.json`);
    const pick = (it) => ({
      chainItemcode: it.chainItemcode == null ? null : String(it.chainItemcode),
      name: it.name, price: it.price, originalPrice: it.originalPrice ?? null,
      validFrom: it.validFrom ?? null, validUntil: it.validUntil ?? null,
    });
    const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).items : [];
    fs.writeFileSync(file, JSON.stringify({
      chain, source, partial, siteTotal, capturedAt: new Date().toISOString(),
      items: [...prev, ...items.map(pick)],
    }));
    report.warnings.push(`CAPTURE — ${items.length} items saved to ${file}; nothing matched or written.`);
    return report;
  }

  const { default: prisma } = await import('../../lib/prisma.ts');
  const runStart = new Date();

  // Flight recorder — one IngestRun row per real run (dry runs skipped).
  // Non-fatal: a recording failure must never fail the ingest itself.
  async function recordRun() {
    if (dryRun) return;
    try {
      await withDbRetry('record run', () => prisma.ingestRun.create({
        data: {
          chain, source, startedAt: runStart,
          scrapedItems: report.scrapedItems, matched: report.matched,
          reviewQueued: report.reviewQueued, unmatchedShown: report.unmatchedShown,
          priceChanges: report.priceChanges,
          deactivated: report.deactivated, errors: report.errors,
          healthOk: report.healthOk, warnings: report.warnings,
        },
      }));
    } catch (e) {
      console.log(`   ⚠️ could not record IngestRun: ${e.message}`);
    }
  }

  try {
    // SAFETY 1: an adapter returning nothing is a broken scrape, not "no offers".
    if (items.length === 0) {
      report.healthOk = false;
      report.warnings.push('Adapter returned 0 items — treated as a broken scrape. Nothing written, nothing deactivated.');
      await recordRun();
      return report;
    }
    const storeName = SM_MAPPING[chain];
    const store = await withDbRetry('ensureStore', () =>
      prisma.store.upsert({ where: { name: storeName }, create: { name: storeName }, update: {} })
    );

    // SAFETY 2: compare this run's size to what's currently live for this chain+source.
    // Only what is still on: on 25-12 Lidl's 156 offers stood against 344 rows, 149 of
    // them past their last day, and offers it had really ended stayed in the app.
    const existingActive = await prisma.discount.count({
      where: { supermarket: chain, source, isActive: true, validUntil: { gt: runStart } },
    });
    const suspiciouslyLow = existingActive > 20 && items.length < existingActive * 0.5;
    // Floor of 50: a glitching API that reports a tiny list must not be
    // able to switch off a whole feed.
    const provenComplete = !partial && Number.isInteger(siteTotal) && siteTotal >= 50 && items.length >= siteTotal;
    if (suspiciouslyLow && provenComplete) {
      report.warnings.push(
        `Run has ${items.length} items but ${existingActive} are currently active for ${chain}/${source}; ` +
        `the site itself reports ${siteTotal}, so the list shrank — stale offers WILL be deactivated.`
      );
    } else if (suspiciouslyLow) {
      report.healthOk = false;
      report.warnings.push(
        `Run has ${items.length} items but ${existingActive} are currently active for ${chain}/${source}. ` +
        `Looks like a partial scrape — stale offers will NOT be deactivated this run.`
      );
    }

    const mappings = await preloadProductInfo(prisma, chain, items);

    if (dryRun) {
      report.warnings.push('DRY_RUN — no DB writes.');
      // still run matching so the report is meaningful
      for (const item of items) {
        try {
          const { via, restamped, rebound, sizeRefused, sizeLogged } = await matchItem(prisma, item, chain, true);
          if (sizeRefused) report.sizeConflicts++;
          if (sizeLogged) report.sizeConflictsBarcode++;
          if (restamped) report.restamped++;
          if (rebound) report.rebound++;
          if (via === 'none') report.reviewQueued++;
          else { report.matched++; report[`via${via[0].toUpperCase()}${via.slice(1)}`]++; }
        } catch { report.errors++; }
      }
      return report;
    }

    let idx = 0;
    let mappingCollisions = 0;
    const unmappedLabels = new Set();
    const alertable = []; // offers that newly appeared / dropped this run
    const seenUnchanged = []; // matched items whose price did not move: lastSeenAt is bumped at the end

    // The unchanged ones first and together. A failure here costs time, not
    // offers: whatever was not saved goes one by one below.
    const saved = new Set();
    try {
      for (const { item, productId } of await writeUnchanged(prisma, items, mappings, store.id, chain, source, unmappedLabels)) {
        saved.add(item);
        seenUnchanged.push({ productId, chainItemcode: String(item.chainItemcode), price: item.price });
      }
      report.matched += saved.size;
      report.viaMapping += saved.size;
      console.log(`   ⚡ ${saved.size}/${items.length} unchanged offers saved together`);
    } catch (e) {
      report.warnings.push(`Saving the unchanged offers together failed, all were saved one by one: ${e.message}`);
    }

    for (const item of items) {
      idx++;
      if (saved.has(item)) continue;
      try {
        const { productId, via, restamped, rebound, sizeRefused, sizeLogged } = await withDbRetry(`match ${item.name}`, () =>
          matchItem(prisma, item, chain, false)
        );
        if (sizeRefused) report.sizeConflicts++;
        if (sizeLogged) report.sizeConflictsBarcode++;
        if (restamped) report.restamped++;
        if (rebound) report.rebound++;
        if (!productId) {
          await prisma.pendingMatch.upsert({
            where: { rawName_supermarket: { rawName: item.name, supermarket: chain } },
            create: {
              rawName: item.name, rawPrice: item.price, supermarket: chain,
              brand: item.brand || null,
              imageUrl: item.imageUrl || null,
            },
            update: {
              rawPrice: item.price,
              brand: item.brand || null,
              imageUrl: item.imageUrl || null,
            },
          });
          report.reviewQueued++;
          // Display-first: the offer is real even before it's matched — write
          // it as a productless Discount so users see it. The resolver/admin
          // claims the row (sets productId) without touching what's shown.
          if (showUnmatched) {
            const { skipped } = await withDbRetry(`write unmatched ${item.name}`, () =>
              writeOffer(prisma, item, null, store.id, chain, source, runStart, unmappedLabels)
            );
            if (!skipped) report.unmatchedShown++;
          } else if (sizeRefused && item.chainItemcode != null) {
            // Not publishing unmatched rows for this feed, but an EXISTING row
            // for this SKU must still lose its wrong link. Same source filter.
            await withDbRetry(`unlink ${item.name}`, () => prisma.discount.updateMany({
              where: { supermarket: chain, source, chainItemcode: String(item.chainItemcode), productId: { not: null } },
              data: { productId: null },
            }));
          }
        } else {
          const { snapshotWritten, mappingCollision, alert, seen } = await withDbRetry(`write ${item.name}`, () =>
            writeOffer(prisma, item, productId, store.id, chain, source, runStart, unmappedLabels)
          );
          if (snapshotWritten) report.priceChanges++;
          if (seen && !mappingCollision) seenUnchanged.push(seen);
          if (mappingCollision) {
            mappingCollisions++;
            report.reviewQueued++;
            await prisma.pendingMatch.upsert({
              where: { rawName_supermarket: { rawName: item.name, supermarket: chain } },
              create: {
                rawName: item.name, rawPrice: item.price, supermarket: chain,
                brand: item.brand || null, imageUrl: item.imageUrl || null,
              },
              update: {
                rawPrice: item.price, brand: item.brand || null, imageUrl: item.imageUrl || null,
              },
            });
          }
          if (alert) alertable.push(alert);
          report.matched++;
          if (via === 'mapping') report.viaMapping++;
          else if (via === 'barcode') report.viaBarcode++;
          else if (via === 'cache') report.viaCache++;
        }
      } catch (e) {
        report.errors++;
        console.log(`   ❌ "${item.name}" — ${e.message}`);
      }
      if (idx % 100 === 0) {
        process.stdout.write(`\r   ${idx}/${items.length} — matched=${report.matched} review=${report.reviewQueued} err=${report.errors}   `);
      }
    }
    if (items.length >= 100) console.log('');

    if (report.sizeConflicts > 0) {
      report.warnings.push(
        `${report.sizeConflicts} item(s) were NOT linked to their product because the pack size differs ` +
        `(shown productless, queued for review). ${report.sizeConflictsBarcode} GTIN-proven link(s) with a size conflict were kept.`
      );
    }
    if (mappingCollisions > 0) {
      report.warnings.push(
        `${mappingCollisions} item(s) share a productId with another chain SKU and were shown productless. ` +
        `Likely stale mis-mappings — audit ChainProductMapping for ${chain}.`
      );
    }

    // New chain taxonomy labels we haven't mapped yet — these rows fell back to
    // keyword guessing. Add them to native-category-maps.ts and re-run the
    // category backfill.
    if (unmappedLabels.size > 0) {
      const sample = [...unmappedLabels].slice(0, 8).map((l) => `"${l}"`).join(', ');
      report.warnings.push(
        `${unmappedLabels.size} native categor${unmappedLabels.size === 1 ? 'y' : 'ies'} have no map entry (keyword fallback used): ${sample}${unmappedLabels.size > 8 ? ', …' : ''}`
      );
    }

    // lastSeenAt (SRV-02): every item this run saw at an unchanged price gets its
    // latest snapshot stamped with the run time - one batched pass, real runs only
    // (dryRun returned above). This runs EVEN when the run is judged partial:
    // having seen an item is a fact whatever else the run missed, and the stamp
    // only widens "last seen"; it never deactivates, deletes or hides anything
    // (that decision stays with the health check below).
    if (seenUnchanged.length > 0) {
      try {
        const latest = await fetchLatestRows(prisma, chain, seenUnchanged.map((x) => x.productId), withDbRetry, 'seen latest snapshots');
        const ids = pickSnapshotIdsToBump(seenUnchanged, latest);
        const n = await bumpLastSeen(prisma, ids, runStart, withDbRetry);
        console.log(`   👁️ lastSeenAt: ${n} snapshot(s) stamped (${seenUnchanged.length} unchanged items seen)`);
      } catch (e) {
        report.warnings.push(`lastSeenAt bump failed (non-fatal): ${e.message}`);
      }
    }

    // End-of-run deactivation — only when the health check is clean.
    if (report.healthOk) {
      const res = await withDbRetry('deactivate stale', () =>
        prisma.discount.updateMany({
          where: { supermarket: chain, source, isActive: true, updatedAt: { lt: runStart } },
          data: { isActive: false },
        })
      );
      report.deactivated = res.count;
    }

    // Fire watch-list alerts for the offers that newly appeared / dropped this
    // run. Best-effort — wrapped so a flaky email provider never fails ingest.
    if (alertable.length > 0) {
      try {
        const { matchedAlerts, sent } = await fireWatchAlerts(prisma, alertable);
        if (matchedAlerts > 0) console.log(`   🔔 alerts: ${sent}/${matchedAlerts} email(s) sent (${alertable.length} new/dropped offers)`);
        report.alertsSent = sent;
      } catch (e) {
        console.log(`   ⚠️ alert pass failed (non-fatal): ${e.message}`);
      }
    }

    await recordRun();
    // Prices changed: the site's cached lists/pages expire now, not after one
    // more stale visit (app/api/revalidate).
    await revalidateSite(`${chain}/${source}`);
    return report;
  } finally {
    await prisma.$disconnect();
  }
}

// ── CLI helper: print a clean summary ────────────────────────────────────────
export function printReport(report) {
  console.log(`\n📊 Ingest report — ${report.chain} / ${report.source}`);
  console.log(`   scraped items:    ${report.scrapedItems}`);
  console.log(`   matched:          ${report.matched}  (mapping=${report.viaMapping} barcode=${report.viaBarcode} cache=${report.viaCache})`);
  console.log(`   provenance:       ${report.restamped ?? 0} stamped 'barcode', ${report.rebound ?? 0} rebound by GTIN`);
  console.log(`   → Review Queue:   ${report.reviewQueued}  (shown unmatched: ${report.unmatchedShown})`);
  console.log(`   price changes:    ${report.priceChanges}`);
  console.log(`   deactivated:      ${report.deactivated}`);
  console.log(`   errors:           ${report.errors}`);
  if (report.warnings.length) {
    console.log(`   ⚠️  warnings:`);
    report.warnings.forEach((w) => console.log(`      - ${w}`));
  }
  console.log(report.healthOk ? '   health: ✅ OK' : '   health: ⚠️  TRIPPED — check the adapter');
}
