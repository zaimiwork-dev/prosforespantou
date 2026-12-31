// Bazaar: every product of bazaar-online.gr, its regular price and every offer, from
// one reading of the whole shop. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/bazaar.mjs            # the whole shop, ~35 min
//   DRY_RUN=1 node src/scripts/adapters/bazaar.mjs  # read + match, no DB writes
//   LIMIT=50 node src/scripts/adapters/bazaar.mjs   # smoke test (ends no offer)
//   OFFERS_ONLY=1 ...                               # only the shop's two lists of offers (data-check.yml)
//   PACE_MS=2000 JITTER_MS=1000 ...                 # a page every 2–3 s (it throttles bursts)
//
// The home page's menu names the 16 departments; each is read page by page, card by
// card (lib/bazaar-cards.mjs): ~420 pages. Then the shop's two collections of offers,
// ~130 pages: some of their items stand in no department. Food that is cut to order
// (cheese, cold cuts) shows its price only on its own page: ~90 more.
//
// What is an offer (isOffer):
//   - a crossed-out price, «1+1 ΔΩΡΟ», the leaflet, or a TV offer of this week
//   - the label «Προσφορά» alone only when our own price history agrees. On 2026-12-24
//     it did for 59 of the 105 outside the leaflet (Stella Artois 6x330ml 7,99 € →
//     5,79 €). The label was forgotten on the others: 18 never had another price here,
//     14 had become dearer, 14 cheaper more than a month before.
// Until that day only crossed-out prices were read: 250 of the leaflet's 1,765 items
// were in the app and 1,500 of its prices stood there as Bazaar's regular ones.
//
// The cards have no dates; the home page's banners give the leaflet's days and those
// of the week's TV offers (readPeriods). What has neither shows no date.
//
// Twice a day: a new leaflet comes in parts during its first day (on 15/12 a third of
// the crossed-out prices were there at 04:25, the rest by the next night).
//
// An offer ends in the app when its card says so, and only when every list was read to
// the shop's own count and nothing contradicts it (readShop): a renamed label must
// never look like the end of the leaflet.

import { ingestCatalog } from '../lib/ingest-catalog.mjs';
import { ingestOffers, printReport, withDbRetry } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { installProxyFromEnv } from '../lib/proxy-fetch.mjs';
import { envInt, pace } from '../lib/polite-http.mjs';
import { fetchRegularReadings, regularPriceBefore } from '../lib/snapshot-seen.mjs';
import { cardNote, CROSSED_OUT, departmentsOf, fetchPage, LEAFLET, onTvBanner, periodOf, readHome, readPeriods, walkList, withPrices } from '../lib/bazaar-cards.mjs';
import { PER_KILO_NOTE } from '../../lib/offer-unit.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const OFFERS_ONLY = process.env.OFFERS_ONLY === '1';
const PACE = { paceMs: envInt('PACE_MS', 2000), jitterMs: envInt('JITTER_MS', 1000) };
const MONTH_MS = 30 * 86400000; // lib/baseline-price NEW_NORMAL_DAYS: what holds a month is the price

/**
 * Is this card's price an offer's? `before`: the regular price the item had before the
 * one it has now (regularPriceBefore); only asked for when the label stands alone.
 */
export function isOffer(card, periods, before = null, now = new Date()) {
  if (card.originalPrice || card.gift || card.inLeaflet || card.onTv || onTvBanner(card, periods)) return true;
  return card.labelled && before != null && before.price > card.price && now.getTime() - new Date(before.until).getTime() < MONTH_MS;
}

export const toOffer = (card, periods) => ({
  chainItemcode: card.chainItemcode,
  name: card.name,
  brand: card.brand,
  price: card.price,
  // A crossed-out price is a published reference; one price alone is ΜΟΝΟ-style.
  originalPrice: card.originalPrice,
  offerType: card.originalPrice ? 'strikethrough' : 'mono',
  description: cardNote(card), // «1+1 Δώρο», «Το κιλό»
  barcode: card.barcode,
  imageUrl: card.imageUrl,
  ...periodOf(card, periods), // validFrom, validUntil
});

/** Any card as a product of the shop; an offer's price is not written as the regular one. */
export const toCatalogItem = (card, onOffer) => ({
  chainItemcode: card.chainItemcode,
  name: card.name,
  brand: card.brand,
  price: card.price,
  barcode: card.barcode,
  imageUrl: card.imageUrl,
  category: card.department,
  baseline: !onOffer,
  ...(card.perKilo && { unitInfo: PER_KILO_NOTE, unitStated: true }),
});

/**
 * Every card of the shop with its department, and the days its offers run; `problems`
 * says why it may not be everything.
 * @param {{ limit?: number, offersOnly?: boolean, now?: Date, paceMs?: number, jitterMs?: number, fetcher?: (url: string, label: string) => Promise<string> }} [options]
 */
export async function readShop({ limit = Infinity, offersOnly = false, now = new Date(), fetcher = fetchPage, ...rest } = {}) {
  const how = { ...PACE, ...rest, fetcher };
  const home = await readHome(fetcher);
  const departments = departmentsOf(home);
  const periods = readPeriods(home, now);
  const until = (p) => p?.validUntil.slice(0, 10) ?? 'not stated';
  console.log(`   ${departments.length} departments; the leaflet ends ${until(periods.leaflet)}, the TV offers ${until(periods.tv)}`);

  const cards = new Map();
  const problems = [];
  const crossedOut = new Set();
  for (const slug of [...(offersOnly ? [] : departments), LEAFLET, CROSSED_OUT]) {
    await pace(how.paceMs, how.jitterMs);
    const list = await walkList(slug, { ...how, limit: limit - cards.size });
    const isCollection = slug === LEAFLET || slug === CROSSED_OUT;
    for (const c of list.cards) {
      const known = cards.get(c.chainItemcode) ?? { ...c, department: isCollection ? null : slug };
      // What the shop lists as its leaflet is in it, whatever its card says.
      cards.set(c.chainItemcode, slug === LEAFLET ? { ...known, inLeaflet: true } : known);
      if (slug === CROSSED_OUT) crossedOut.add(c.chainItemcode);
    }
    // Between two leaflets the collections are empty. A department never is.
    if (list.problem && !(isCollection && list.empty)) problems.push(list.problem);
    if (list.refused || cards.size >= limit) break;
  }
  const priced = await withPrices([...cards.values()], how);
  if (priced.problem) problems.push(priced.problem);

  // Do the cards still say what the shop says elsewhere?
  const inLeaflet = priced.cards.filter((c) => c.inLeaflet).length;
  if (periods.leaflet && !inLeaflet) problems.push(`the leaflet runs until ${until(periods.leaflet)}, but no card is marked as in it`);
  const bare = priced.cards.filter((c) => crossedOut.has(c.chainItemcode) && !c.originalPrice).length;
  if (bare > Math.max(5, crossedOut.size * 0.05)) problems.push(`${CROSSED_OUT}: ${bare} of ${crossedOut.size} items show no crossed-out price`);
  return { cards: priced.cards, seen: cards.size, periods, problems };
}

/**
 * Such a reading ends no offer: a list was cut short, or the shop itself showed far fewer
 * products than it has (on 31/12/2026 2,300 of 6,300 all morning, each list as long as the
 * shop said it was: only an empty department gave it away). ingestCatalog compares with
 * the readings before.
 */
export const isPartial = ({ offersOnly, problems, catalog }) => offersOnly || problems.length > 0 || !catalog?.healthOk;

export async function runBazaarAdapter({ dryRun = DRY_RUN, limit = LIMIT, offersOnly = OFFERS_ONLY } = {}) {
  console.log(`🛒 Bazaar${dryRun ? ' (DRY_RUN)' : ''}, a page every ${PACE.paceMs}–${PACE.paceMs + PACE.jitterMs} ms`);
  installProxyFromEnv();
  const { cards, seen, periods, problems } = await readShop({ limit, offersOnly });
  const { offers, alone, proven } = await offersOf(cards, periods);

  const count = (test) => offers.filter(test).length;
  console.log(`   ${seen} products, ${cards.length} with a price, ${offers.length} on offer: ${count((o) => o.originalPrice)} with a crossed-out price, ${count((o) => /Δώρο/.test(o.description ?? ''))} «1+1», ${count((o) => o.validUntil)} with an end date`);
  console.log(`   the label «Προσφορά» alone: on ${alone} items, ${proven} of them did cost more before`);
  if (problems.length) console.log(`   ⚠️ partial, no offer is ended: ${problems.join('; ')}`);

  // Every product first, so that a new item's offer finds its product.
  const onOffer = new Set(offers.map((o) => o.chainItemcode));
  const catalog = offersOnly ? null : await ingestCatalog({
    chain: 'bazaar',
    items: cards.map((c) => toCatalogItem(c, onOffer.has(c.chainItemcode))),
    dryRun,
    extraWarnings: problems.map((p) => `partial catalog: ${p}`),
  }).catch((e) => ({ healthOk: false, failed: e.stack || e.message }));
  if (catalog) console.log(catalog.failed ? `❌ catalogue: ${catalog.failed}` : `   catalogue: created=${catalog.created} existing=${catalog.existing} mapped=${catalog.mapped} snapshots=${catalog.snapshots} err=${catalog.errors}`);

  // The shop serves its own photos; we keep a copy. No-op without the storage keys.
  const mirror = dryRun ? { warnings: [] } : await mirrorImages({ chain: 'bazaar', items: offers, match: (u) => u.includes('bazaar-online.gr') });
  const partial = isPartial({ offersOnly, problems, catalog });
  const report = await ingestOffers({
    chain: 'bazaar',
    source: 'web',
    items: offers,
    dryRun,
    extraWarnings: mirror.warnings,
    partial,
    // Everything read and nothing contradicts it: far fewer offers are the end of a leaflet.
    siteTotal: partial ? null : offers.length,
  });
  printReport(report);
  return { healthOk: !problems.length && (offersOnly || (catalog.healthOk && report.healthOk)) };
}

/** The cards that are on offer, the label «Προσφορά» checked against our price history. */
export async function offersOf(cards, periods) {
  const alone = cards.filter((c) => c.labelled && !isOffer(c, periods));
  const { default: prisma } = await import('../../lib/prisma.ts');
  const readings = await fetchRegularReadings(prisma, 'bazaar', alone.map((c) => c.chainItemcode), withDbRetry);
  const proven = new Set(alone.filter((c) => isOffer(c, periods, regularPriceBefore(readings.get(c.chainItemcode) ?? [], c.price))));
  const offers = cards.filter((c) => proven.has(c) || isOffer(c, periods)).map((c) => toOffer(c, periods));
  return { offers, alone: alone.length, proven: proven.size };
}

const isMain = import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'));
if (isMain) {
  runBazaarAdapter()
    .then(({ healthOk }) => process.exit(healthOk ? 0 : 1))
    .catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
}
