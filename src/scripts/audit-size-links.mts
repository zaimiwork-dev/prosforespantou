// READ-ONLY audit: active offers linked to a canonical Product of a DIFFERENT
// pack size (Parodontax 500ml → «… 560ml», TOTAL 1kg → «… 3x200g»). The offer
// then puts the wrong price on that product (alerts, lists, browse).
//
// Default = DRY RUN (no DB writes): .local-scratch/size-links-report.json, a
// console summary and the exact counts the cleanup WOULD change.
//
//   node src/scripts/audit-size-links.mts              # dry run
//   APPLY=1 node src/scripts/audit-size-links.mts      # cleanup (owner runs it)
//
// CLEANUP SCOPE: conflicts whose mapping matchedVia is cache / catalog / null
// AND NOT priceLooksLikeSingle (name says «12X250», price is the single's).
// GTIN-proven rows (mapping:barcode) stay report-only.
//
// A Discount does not record HOW it was linked, so the link source is inferred
// from the tables that do:
//   mapping:<via>   ChainProductMapping (chain, chainItemcode) → this product
//                   (via = barcode | catalog | cache | legacy-null)
//   matchcache:<s>  MatchCache (productName, chain) → this product (s = llm | …);
//                   the LLM resolver / admin path, step 3 of ingest-offers
//   mapping-other   a mapping exists but points at ANOTHER product
//   unknown         neither — e.g. an admin edit or a legacy row
//
// CLEANUP per (chain, SKU, product), in ONE transaction:
//   1 delete the ChainProductMapping            2 delete MatchCache (name, chain) → that product
//   3 Discount.productId = null for (chain, source, SKU) — rows stay visible (display-first)
//   4 upsert the PendingMatch (rawName, chain)  → Review queue
//   5 delete PriceSnapshots (product, chain, SKU); legacy snapshots with NO SKU only when
//     no other mapping / active offer of that chain still links to the product.
// BEFORE any write a backup JSON of everything touched is written; failure aborts.
//
// RESTORE: .local-scratch/size-links-backup-<ts>.json holds the full rows —
//   mappings, matchCaches, pendingMatches (previous state, null = did not exist),
//   discounts [{id, productId}], snapshots. Re-create them with prisma `createMany`
//   (mappings, matchCaches, snapshots keep their ids), `discount.update({id}, {productId})`,
//   and delete the pendingMatches whose backup entry is null.
import { config } from 'dotenv';
config({ path: '.env.local' });
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
const APPLY = process.env.APPLY === '1';
const { default: prisma } = await import('../lib/prisma.ts');
const { sizeConflict, netQuantity } = await import('../lib/pack-info.ts');

const now = new Date();
// The pooler sometimes refuses a connection for a moment; every read is retried.
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= 4 || !/ECONNREFUSED|ECONNRESET|ETIMEDOUT|Connection terminated|57014/.test(String((e as Error).message) + String((e as { code?: string }).code))) throw e;
      await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
    }
  }
}
const offers = await retry(() => prisma.discount.findMany({
  where: { isActive: true, validUntil: { gte: now }, productId: { not: null } },
  select: {
    id: true, supermarket: true, source: true, productName: true, chainItemcode: true, discountedPrice: true, productId: true,
    product: { select: { id: true, name: true, unitInfo: true, barcode: true } },
  },
}));

const reasonCounts: Record<string, number> = {};
const conflicts = offers.filter((o) => {
  const r = sizeConflict(o.productName, o.product!);
  const key = r.conflict ? 'CONFLICT' : r.reason;
  reasonCounts[key] = (reasonCounts[key] ?? 0) + 1;
  return r.conflict;
});

const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
const pids = [...new Set(conflicts.map((o) => o.productId!))];

// Mappings for the conflicting (chain, itemcode) pairs.
const mappings = new Map<string, { productId: string; matchedVia: string | null }>();
for (const c of chunks(conflicts.filter((o) => o.chainItemcode), 200)) {
  const rows = await prisma.chainProductMapping.findMany({
    where: { OR: c.map((o) => ({ supermarket: o.supermarket!, chainItemcode: o.chainItemcode! })) },
    select: { supermarket: true, chainItemcode: true, productId: true, matchedVia: true },
  });
  for (const m of rows) mappings.set(`${m.supermarket}|${m.chainItemcode}`, m);
}
// MatchCache by (name, chain).
const cache = new Map<string, { productId: string; source: string | null }>();
for (const c of chunks([...new Set(conflicts.map((o) => o.productName))], 200)) {
  const rows = await prisma.matchCache.findMany({
    where: { rawName: { in: c } },
    select: { rawName: true, supermarket: true, productId: true, source: true },
  });
  for (const m of rows) cache.set(`${m.supermarket}|${m.rawName}`, m);
}
// Other active offers of the same products (price context for case packs).
const others = new Map<string, { id: string; supermarket: string | null; price: number; name: string }[]>();
for (const c of chunks(pids, 200)) {
  const rows = await prisma.discount.findMany({
    where: { productId: { in: c }, isActive: true, validUntil: { gte: now } },
    select: { id: true, productId: true, supermarket: true, discountedPrice: true, productName: true },
  });
  for (const r of rows) {
    const list = others.get(r.productId!) ?? [];
    list.push({ id: r.id, supermarket: r.supermarket, price: r.discountedPrice, name: r.productName });
    others.set(r.productId!, list);
  }
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

const rows = conflicts.map((o) => {
  const m = o.chainItemcode ? mappings.get(`${o.supermarket}|${o.chainItemcode}`) : undefined;
  const mc = cache.get(`${o.supermarket}|${o.productName}`);
  let linkSource = 'unknown';
  if (m && m.productId === o.productId) linkSource = `mapping:${m.matchedVia ?? 'legacy-null'}`;
  else if (mc && mc.productId === o.productId) linkSource = `matchcache:${mc.source ?? 'null'}`;
  else if (m) linkSource = 'mapping-other';
  const otherPrices = (others.get(o.productId!) ?? []).filter((x) => x.id !== o.id).map((x) => ({ chain: x.supermarket, price: x.price, name: x.name }));
  const med = median(otherPrices.map((x) => x.price));
  const oq = netQuantity(o.productName)?.qty ?? null;
  const pq = (netQuantity(o.product!.name) ?? netQuantity(o.product!.unitInfo))?.qty ?? null;
  const sizeRatio = oq && pq ? Number((oq / pq).toFixed(2)) : null;
  const priceRatio = med ? Number((o.discountedPrice / med).toFixed(2)) : null;
  // Case pack: the offer is N× the product's size AND priced roughly N× the other stores.
  const casePackLikely = !!(sizeRatio && priceRatio && sizeRatio >= 1.8 && priceRatio >= sizeRatio * 0.6 && priceRatio <= sizeRatio * 1.4);
  // The name says «12X250» but the price is the single's: the leaflet labels the case, the shelf price is per unit.
  const priceLooksLikeSingle = !!(sizeRatio && priceRatio && sizeRatio >= 1.8 && priceRatio >= 0.6 && priceRatio <= 1.5);
  return {
    discountId: o.id, supermarket: o.supermarket, source: o.source, chainItemcode: o.chainItemcode,
    offerName: o.productName, offerPrice: o.discountedPrice,
    productId: o.productId, productName: o.product!.name, productUnitInfo: o.product!.unitInfo, productHasBarcode: !!o.product!.barcode,
    reason: sizeConflict(o.productName, o.product!).reason,
    linkSource,
    mappingExistsForThisProduct: !!m && m.productId === o.productId,
    otherOfferPrices: otherPrices.slice(0, 6), medianOtherPrice: med,
    sizeRatio, priceRatio, casePackLikely, priceLooksLikeSingle,
  };
});

const tally = (key: (r: (typeof rows)[number]) => string) => {
  const t: Record<string, number> = {};
  for (const r of rows) t[key(r)] = (t[key(r)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(t).sort((a, b) => b[1] - a[1]));
};
const summary = {
  activeLinkedOffers: offers.length,
  conflicts: rows.length,
  byVerdictCode: reasonCounts,
  perChain: tally((r) => r.supermarket ?? '?'),
  perSource: tally((r) => r.source ?? '?'),
  perLinkSource: tally((r) => r.linkSource),
  casePackLikely: rows.filter((r) => r.casePackLikely).length,
  priceLooksLikeSingle: rows.filter((r) => r.priceLooksLikeSingle).length,
  barcodeProvenConflicts: rows.filter((r) => r.linkSource === 'mapping:barcode').length,
  withOtherOffers: rows.filter((r) => r.otherOfferPrices.length > 0).length,
};
mkdirSync('.local-scratch', { recursive: true });
writeFileSync('.local-scratch/size-links-report.json', JSON.stringify({ generatedAt: now.toISOString(), summary, rows }, null, 2));
console.log(JSON.stringify(summary, null, 2));

// 40 representative rows: round-robin across chains so every chain shows up.
const byChain = new Map<string, typeof rows>();
for (const r of rows) byChain.set(r.supermarket ?? '?', [...(byChain.get(r.supermarket ?? '?') ?? []), r]);
const sample: typeof rows = [];
for (let i = 0; sample.length < Math.min(40, rows.length); i++) {
  let any = false;
  for (const list of byChain.values()) if (list[i] && sample.length < 40) { sample.push(list[i]); any = true; }
  if (!any) break;
}
for (const r of sample) {
  console.log(`${r.supermarket}/${r.source} [${r.linkSource}] ${r.offerPrice}€ | ${r.offerName}\n    → ${r.productName} [${r.productUnitInfo ?? ''}] (${r.reason}; others ${r.otherOfferPrices.map((x) => x.price).join('/') || '-'}${r.casePackLikely ? '; CASE?' : ''})`);
}

// ───────────────────────── Cleanup (dry run by default) ─────────────────────────
const targets = rows.filter((r) => ['mapping:cache', 'mapping:catalog', 'mapping:legacy-null'].includes(r.linkSource) && !r.priceLooksLikeSingle && r.chainItemcode);
type Group = { supermarket: string; chainItemcode: string; productId: string; rows: typeof rows };
const groups = new Map<string, Group>();
for (const r of targets) {
  const k = `${r.supermarket}|${r.chainItemcode}|${r.productId}`;
  const g = groups.get(k) ?? { supermarket: r.supermarket!, chainItemcode: r.chainItemcode!, productId: r.productId!, rows: [] };
  g.rows.push(r);
  groups.set(k, g);
}
const G = [...groups.values()];
const groupKey = (g: Group) => `${g.supermarket}|${g.productId}`;
console.log(`\nCLEANUP scope: ${targets.length} offers in ${G.length} (chain, SKU, product) groups; ${rows.length - targets.length} conflicts left report-only (GTIN-proven ${rows.filter((r) => r.linkSource === 'mapping:barcode').length}, price-looks-single ${rows.filter((r) => r.priceLooksLikeSingle && r.linkSource !== 'mapping:barcode').length})`);

const imageOf = new Map<string, string | null>();
for (const c of chunks(targets.map((r) => r.discountId), 200)) {
  for (const d of await prisma.discount.findMany({ where: { id: { in: c } }, select: { id: true, imageUrl: true } })) imageOf.set(d.id, d.imageUrl);
}

// Everything that will be touched, read now (the backup, and the dry-run counts).
const mapRows = await prisma.chainProductMapping.findMany({ where: { OR: G.map((g) => ({ supermarket: g.supermarket, chainItemcode: g.chainItemcode, productId: g.productId })) } });
const cacheRows = await prisma.matchCache.findMany({ where: { OR: targets.map((r) => ({ rawName: r.offerName, supermarket: r.supermarket!, productId: r.productId! })) } });
const pendingBefore = await prisma.pendingMatch.findMany({ where: { OR: targets.map((r) => ({ rawName: r.offerName, supermarket: r.supermarket! })) } });
const discountRows = await prisma.discount.findMany({
  where: { OR: targets.map((r) => ({ supermarket: r.supermarket!, source: r.source!, chainItemcode: r.chainItemcode!, productId: r.productId! })) },
  select: { id: true, supermarket: true, source: true, chainItemcode: true, productId: true, isActive: true },
});
const snapExact = await prisma.priceSnapshot.findMany({ where: { OR: G.map((g) => ({ productId: g.productId, supermarket: g.supermarket, chainItemcode: g.chainItemcode })) } });
const snapLegacyAll = await prisma.priceSnapshot.findMany({ where: { OR: [...new Set(G.map(groupKey))].map((k) => { const [supermarket, productId] = k.split('|'); return { productId, supermarket, chainItemcode: null }; }) } });
// Legacy (no-SKU) snapshots go only when the chain keeps NO other link to the product.
const delMap = new Set(mapRows.map((m) => m.id));
const unlinkIds = new Set(discountRows.map((d) => d.id));
const legacyPairs = [...new Set(G.map(groupKey))];
const legacyDeletable = new Set<string>();
for (const k of legacyPairs) {
  const [supermarket, productId] = k.split('|');
  const otherMap = (await prisma.chainProductMapping.findMany({ where: { supermarket, productId }, select: { id: true } })).filter((m) => !delMap.has(m.id));
  const otherDisc = (await prisma.discount.findMany({ where: { supermarket, productId, isActive: true }, select: { id: true } })).filter((d) => !unlinkIds.has(d.id));
  if (!otherMap.length && !otherDisc.length) legacyDeletable.add(k);
}
const snapLegacy = snapLegacyAll.filter((x) => legacyDeletable.has(`${x.supermarket}|${x.productId}`));
const snapsToDelete = [...snapExact, ...snapLegacy];
const sibling = (await prisma.discount.count({ where: { OR: G.map((g) => ({ supermarket: g.supermarket, chainItemcode: g.chainItemcode, productId: g.productId, NOT: { id: { in: [...unlinkIds] } } })) } }));

console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — would change:`);
console.log(`  chain_product_mappings  DELETE ${mapRows.length}`);
console.log(`  match_cache             DELETE ${cacheRows.length}`);
console.log(`  discounts               SET product_id = NULL on ${discountRows.length} (${discountRows.filter((d) => d.isActive).length} active)   [sibling rows of the same SKU on another source left alone: ${sibling}]`);
console.log(`  pending_matches         UPSERT ${targets.length} (${pendingBefore.length} already exist → update, ${targets.length - pendingBefore.length} create)`);
console.log(`  price_snapshots         DELETE ${snapsToDelete.length} (${snapExact.length} by SKU, ${snapLegacy.length} legacy no-SKU from ${legacyDeletable.size}/${legacyPairs.length} product+chain pairs with no other link; ${snapLegacyAll.length - snapLegacy.length} legacy kept)`);
const ten = <T,>(a: T[]) => a.slice(0, 10);
console.log('  sample mappings :', ten(mapRows).map((m) => `${m.supermarket}/${m.chainItemcode}→${m.productId.slice(0, 8)} via=${m.matchedVia}`).join(' | '));
console.log('  sample matchcache:', ten(cacheRows).map((m) => `${m.supermarket}:"${m.rawName.slice(0, 40)}" src=${m.source}`).join(' | '));
console.log('  sample discounts :', ten(discountRows).map((d) => `${d.id.slice(0, 8)} ${d.supermarket}/${d.source}/${d.chainItemcode}`).join(' | '));
console.log('  sample pending   :', ten(targets).map((r) => `${r.supermarket}:"${r.offerName.slice(0, 40)}" ${r.offerPrice}€`).join(' | '));
console.log('  sample snapshots :', ten(snapsToDelete).map((x) => `${x.supermarket}/${x.chainItemcode ?? 'legacy'} ${x.price}€ ${x.kind ?? '-'} ${x.recordedAt.toISOString().slice(0, 10)}`).join(' | '));

if (APPLY) {
  // 1 — backup first; any failure aborts before a single write.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `.local-scratch/size-links-backup-${stamp}.json`;
  try {
    writeFileSync(backupPath, JSON.stringify({
      createdAt: new Date().toISOString(),
      mappings: mapRows, matchCaches: cacheRows,
      pendingMatches: targets.map((r) => ({ rawName: r.offerName, supermarket: r.supermarket, before: pendingBefore.find((p) => p.rawName === r.offerName && p.supermarket === r.supermarket) ?? null })),
      discounts: discountRows.map((d) => ({ id: d.id, productId: d.productId })),
      snapshots: snapsToDelete,
    }));
    if (statSync(backupPath).size < 10) throw new Error('backup file is empty');
  } catch (e) {
    console.error(`BACKUP FAILED — nothing was changed: ${(e as Error).message}`);
    process.exit(1);
  }
  console.log(`\nBackup written: ${backupPath} (restore: see header of this script)`);

  // 2 — one transaction per group.
  let done = 0;
  for (const g of G) {
    await prisma.$transaction(async (tx) => {
      await tx.chainProductMapping.deleteMany({ where: { supermarket: g.supermarket, chainItemcode: g.chainItemcode, productId: g.productId } });
      for (const r of g.rows) {
        await tx.matchCache.deleteMany({ where: { rawName: r.offerName, supermarket: g.supermarket, productId: g.productId } });
        // Raw SQL: Prisma would also move updated_at, «the store still had this offer».
        await tx.$executeRaw`UPDATE discounts SET product_id = NULL
          WHERE supermarket = ${g.supermarket} AND source = ${r.source!} AND chain_itemcode = ${g.chainItemcode} AND product_id = ${g.productId}::uuid`;
        await tx.pendingMatch.upsert({
          where: { rawName_supermarket: { rawName: r.offerName, supermarket: g.supermarket } },
          create: { rawName: r.offerName, rawPrice: r.offerPrice, supermarket: g.supermarket, imageUrl: imageOf.get(r.discountId) ?? null },
          update: { rawPrice: r.offerPrice },
        });
      }
      await tx.priceSnapshot.deleteMany({ where: { productId: g.productId, supermarket: g.supermarket, chainItemcode: g.chainItemcode } });
      const linked = (await tx.chainProductMapping.count({ where: { supermarket: g.supermarket, productId: g.productId } }))
        + (await tx.discount.count({ where: { supermarket: g.supermarket, productId: g.productId, isActive: true } }));
      if (linked === 0) await tx.priceSnapshot.deleteMany({ where: { productId: g.productId, supermarket: g.supermarket, chainItemcode: null } });
    });
    done++;
  }
  console.log(`Cleanup done: ${done}/${G.length} groups. Now recompute (see hand-off notes).`);
} else {
  console.log('\nDry run — nothing written. APPLY=1 writes a backup first, then cleans.');
}
await prisma.$disconnect();
