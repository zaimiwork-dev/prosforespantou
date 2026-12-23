// The last step of reading barcodes from a store's own photos, the same for
// every store (Σκλαβενίτης, My Market): decide over everything ever checked
// (lib/photo-barcode-rules) and rebuild the store's item_barcodes rows of
// source 'photo'. A photo read is proof, like a barcode the store gave.
//
// Rows are rebuilt only for the items in `checked`; an item it does not know
// keeps its rows (a lost state costs a re-read, not the barcodes).
import fs from 'node:fs';
import path from 'node:path';

// Codes are kept as read (EAN-13; a UPC-A comes back with its leading 0); a
// 12-digit UPC row of another store matches its 13-digit read.
const alt = (b) => (b.length === 13 && b.startsWith('0') ? b.slice(1) : b);

/** checked: [{ code, name, photos: [{ sha1, codes, hits }] }] */
export async function savePhotoBarcodes(prisma, { chain, checked, reviewFile, dryRun = false }) {
  const { decidePhotoBarcodes } = await import('../../lib/photo-barcode-rules.ts');
  const { isUniversalGtin } = await import('../../lib/gtin.ts');

  const read = [...new Set(checked.flatMap((c) => c.photos.flatMap((p) => p.codes)))].filter(isUniversalGtin);
  const otherRows = read.length ? await prisma.$queryRawUnsafe(
    `SELECT DISTINCT barcode, name FROM item_barcodes
     WHERE barcode = ANY ($1::text[]) AND chain <> $2 AND source NOT IN ('inferred', 'photo')`,
    [...new Set([...read, ...read.map(alt)])], chain) : [];
  const namesOf = new Map();
  for (const r of otherRows) namesOf.set(r.barcode, [...(namesOf.get(r.barcode) ?? []), r.name]);
  const othersOf = new Map(read.map((b) => [b, [...new Set([b, alt(b)])].flatMap((x) => namesOf.get(x) ?? [])]));
  const deducedOf = new Map();
  for (const r of await prisma.$queryRawUnsafe(
    `SELECT chain_itemcode AS code, barcode FROM item_barcodes WHERE source = 'inferred' AND chain = $1 AND chain_itemcode IS NOT NULL`, chain)) {
    deducedOf.set(r.code, (deducedOf.get(r.code) ?? new Set()).add(r.barcode));
  }

  const makers = await prisma.$queryRawUnsafe(
    `SELECT DISTINCT left(lpad(barcode, 13, '0'), 7) AS maker FROM item_barcodes
     WHERE source NOT IN ('inferred', 'photo') AND length(barcode) IN (12, 13)`);
  // An empty list would throw every unconfirmed barcode out: a failed read, not an answer.
  if (makers.length < 1000) throw new Error(`only ${makers.length} makers known: item_barcodes was not read whole`);

  const { accepted, held } = decidePhotoBarcodes({ items: checked, othersOf, deducedOf, knownMakers: new Set(makers.map((m) => m.maker)) });
  const sold = accepted.filter((a) => othersOf.get(a.barcode)?.length).length;
  const confirms = accepted.filter((a) => deducedOf.get(a.code)?.has(a.barcode)).length;
  const reasons = {};
  for (const h of held) {
    const k = h.reason.replace(/«.*»|item .*$|\d{8,}(, \d{8,})*/g, '…').trim();
    reasons[k] = (reasons[k] || 0) + 1;
  }
  console.log(`✅ barcodes accepted: ${accepted.length} of ${checked.length} items checked (${sold} sold in other stores too; ${confirms} confirm the deduced barcode, ${accepted.length - confirms} new)`);
  console.log(`   held for review: ${held.length} ${JSON.stringify(reasons)}`);
  for (const a of [...accepted].sort(() => Math.random() - 0.5).slice(0, 8)) {
    console.log(`     ${a.code} ${a.barcode} «${a.name}»${othersOf.get(a.barcode)?.length ? ` = «${othersOf.get(a.barcode)[0]}»` : ''}`);
  }
  for (const h of held.slice(0, 8)) console.log(`     ✋ ${h.code} ${h.barcodes.join(',')} «${h.name}» — ${h.reason}`);
  if (reviewFile) {
    fs.mkdirSync(path.dirname(reviewFile), { recursive: true });
    fs.writeFileSync(reviewFile, JSON.stringify(held, null, 1));
  }

  const existing = await prisma.$queryRawUnsafe(
    `SELECT source_item_id AS code, barcode FROM item_barcodes WHERE source = 'photo' AND chain = $1`, chain);
  const known = new Set(checked.map((c) => c.code));
  const want = new Map(accepted.map((a) => [a.code, a]));
  const stale = existing.filter((e) => known.has(e.code) && want.get(e.code)?.barcode !== e.barcode);
  const had = new Set(existing.map((e) => `${e.code}#${e.barcode}`));
  const fresh = accepted.filter((a) => !had.has(`${a.code}#${a.barcode}`));
  console.log(`   item_barcodes 'photo': ${existing.length} now → ${fresh.length} new, ${stale.length} dropped`);
  if (dryRun) {
    console.log('🏁 photo barcodes done (DRY_RUN — nothing written)');
    return { accepted, held, fresh, stale };
  }
  await prisma.$transaction(async (tx) => {
    if (stale.length) {
      await tx.$executeRawUnsafe(`DELETE FROM item_barcodes b USING unnest($1::text[], $2::text[]) AS v(code, barcode)
        WHERE b.source = 'photo' AND b.chain = $3 AND b.source_item_id = v.code AND b.barcode = v.barcode`,
      stale.map((e) => e.code), stale.map((e) => e.barcode), chain);
    }
    for (let i = 0; i < accepted.length; i += 1000) {
      const chunk = accepted.slice(i, i + 1000);
      await tx.$executeRawUnsafe(`INSERT INTO item_barcodes (source, chain, source_item_id, name, barcode, chain_itemcode, matched_via)
        SELECT 'photo', $4, v.code, v.name, v.barcode, v.code, 'photo'
        FROM unnest($1::text[], $2::text[], $3::text[]) AS v(code, name, barcode)
        ON CONFLICT (source, chain, source_item_id, barcode) DO UPDATE SET name = EXCLUDED.name, last_seen_at = CURRENT_TIMESTAMP`,
      chunk.map((a) => a.code), chunk.map((a) => a.name), chunk.map((a) => a.barcode), chain);
    }
  }, { timeout: 120_000, maxWait: 30_000 });
  console.log(`🏁 photo barcodes done: ${accepted.length} kept, ${fresh.length} new, ${stale.length} dropped`);
  return { accepted, held, fresh, stale };
}
