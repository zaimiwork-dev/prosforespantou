// What a card says about the other stores: «N καταστήματα» (comparison_count) and
// «Φθηνότερο» (is_cheapest_in_cluster).
//
// The offer's page works both out when it is opened; a card reads what was saved.
// Until 2026-12-27 only ../recompute-comparison-counts.mjs saved them, twice in the
// morning: after an import a card could claim «Φθηνότερο» for hours although another
// store had just become cheaper (ΦΑΓΕ without lactose, 3,95 € against 3,45 €). Now
// every import counts again what it touched (recountTouched), and the whole count
// stays as it was, for what changes without an import (new links, an offer's last day).
//
// The rows come from src/lib/store-comparison.ts, as on the offer's page.
import { CHEAPEST_EPSILON, isCheapestInCluster } from '../../lib/comparison-count.ts';
import { loadFreshShelfChains } from '../../lib/feed-freshness.ts';
import { linkedItems, loadLinksFor } from '../../lib/item-links.ts';
import { eachWithGift } from '../../lib/offer-unit.ts';
import { isPaidAtTheTill } from '../../lib/offer-kinds.ts';
import { loadRivals } from '../../lib/store-comparison.ts';
import { updateOffers } from './update-offers.mjs';

export const MARK_FIELDS = {
  id: true, productId: true, productName: true, supermarket: true, chainItemcode: true, discountedPrice: true,
  originalPrice: true, description: true, offerType: true, comparisonCount: true, isCheapestInCluster: true,
  product: { select: { barcode: true } },
};

// JS twin of lib/public-deal-filters PUBLIC_DEAL_VISIBILITY_WHERE — the sheet
// only renders publicly-visible rows, so hidden mymarket rows must not count,
// nor a price that is not paid at the till (Lidl Plus, «Μόνο online»; lib/offer-kinds).
export const publiclyVisible = (d) =>
  isPaidAtTheTill(d.offerType) && (d.supermarket !== 'mymarket' || d.originalPrice != null || d.description != null);

/** offers (MARK_FIELDS) → [{ id, comparisonCount, isCheapestInCluster, wrong }], `wrong`: something else is saved. */
export async function countMarks(prisma, offers, options) {
  const { rivals, unproven } = await loadRivals(prisma, offers.map((d) => ({ ...d, key: d.id, offerId: d.id, barcode: d.product?.barcode ?? null })), options);
  return offers.map((d) => {
    // Both come from the SAME rows, so they cannot disagree.
    const rows = rivals.get(d.id) ?? [];
    const comparisonCount = new Set(rows.map((r) => r.supermarket)).size;
    // A hidden row is never shown, so it cannot be «cheapest» on screen either.
    // A cheaper offer we could not prove to be the same product: no row, and no claim.
    const doubt = unproven.has(d.id) && unproven.get(d.id) < d.discountedPrice - CHEAPEST_EPSILON;
    const cheapest = publiclyVisible(d) && !doubt && isCheapestInCluster(d.discountedPrice, rows, eachWithGift(d.productName, d.description, d.discountedPrice)?.each ?? null);
    return { id: d.id, comparisonCount, isCheapestInCluster: cheapest, wrong: comparisonCount !== d.comparisonCount || cheapest !== d.isCheapestInCluster };
  });
}

/** Saves the ones that are wrong. Returns how many. */
export async function saveMarks(prisma, marks) {
  const rows = marks.filter((m) => m.wrong).map(({ id, comparisonCount, isCheapestInCluster: cheapest }) => ({ id, comparisonCount, isCheapestInCluster: cheapest }));
  return updateOffers(prisma, rows);
}

// A page of the site asks for one item at a time; a night's import can touch 3,000.
const PIECE = 300;

/**
 * After an import: the marks of the offers it touched, and of every offer another
 * store has for the same product. touched: [{ code, productId }], either may be null.
 */
export async function recountTouched(prisma, chain, touched, retry = (_label, fn) => fn(), now = new Date()) {
  const items = [...new Map(touched.filter((t) => t.code != null || t.productId).map((t) => [`${t.code}|${t.productId}`, t])).values()];
  if (items.length === 0) return { offers: 0, changed: 0 };
  const live = { isActive: true, validUntil: { gt: now } };
  const freshChains = await retry('marks: stores read lately', () => loadFreshShelfChains(prisma, now));
  const done = new Set();
  let changed = 0;
  for (let i = 0; i < items.length; i += PIECE) {
    const part = items.slice(i, i + PIECE);
    const codes = [...new Set(part.filter((t) => t.code != null).map((t) => String(t.code)))];
    const [links, own] = await Promise.all([
      retry('marks: links', () => loadLinksFor(prisma, codes.map((code) => ({ chain, code })))),
      retry('marks: own offers', () => prisma.discount.findMany({ where: { ...live, supermarket: chain, chainItemcode: { in: codes } }, select: MARK_FIELDS })),
    ]);
    // The same product elsewhere: on the same record, or tied item to item.
    const products = [...new Set([...part, ...own].map((x) => x.productId).filter(Boolean))];
    const codesOf = new Map();
    for (const code of codes) for (const l of linkedItems(links, { chain, code })) codesOf.set(l.chain, (codesOf.get(l.chain) ?? new Set()).add(l.code));
    const same = [
      ...(products.length ? [{ productId: { in: products } }] : []),
      ...[...codesOf].map(([supermarket, theirs]) => ({ supermarket, chainItemcode: { in: [...theirs] } })),
    ];
    const others = same.length ? await retry('marks: the same elsewhere', () => prisma.discount.findMany({ where: { ...live, OR: same }, select: MARK_FIELDS })) : [];
    const offers = [...new Map([...own, ...others].map((d) => [d.id, d])).values()].filter((d) => !done.has(d.id));
    for (const d of offers) done.add(d.id);
    if (offers.length === 0) continue;
    const marks = await retry('marks: count', () => countMarks(prisma, offers, { now, known: { freshChains } }));
    changed += await retry('marks: save', () => saveMarks(prisma, marks));
  }
  return { offers: done.size, changed };
}

/** The same for an importer: a count that fails never fails the import, the morning's whole count puts it right. */
export async function recountAfterImport(prisma, chain, touched, warnings, retry) {
  const t0 = Date.now();
  try {
    const { offers, changed } = await recountTouched(prisma, chain, touched, retry);
    if (offers) console.log(`   ⚖️ «Φθηνότερο» and «N καταστήματα» counted again: ${offers} offers, ${changed} changed, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (e) {
    warnings.push(`«Φθηνότερο» was not counted again, the morning's count does it: ${e.message}`);
    console.log(`   ⚠️ ${warnings.at(-1)}`);
  }
}
