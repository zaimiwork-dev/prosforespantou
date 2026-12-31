// The offers ΑΒ marks on its shelves and keeps out of its own list of promotions
// (2026-12-31). Pure: no internet, no database.
//
// The list the offers importer reads (adapters/ab.mjs) holds ~700 promotions. The catalogue
// shows ΑΒ's label «Μόνο» on ~4,170 of its 11,800 products, and with no crossed-out price:
// on 12-31 the app called some 1,600 of them ordinary prices while our own readings had them
// at least 5 % dearer days before. 805 fell on 12-14, the day its leaflet began; of the 336
// that fell on 12-03, 189 went back up after 11 days, with the next leaflet.
//
// The label alone proves nothing (it stands on a third of the shop, for months on some).
// An offer is what has the label AND cost clearly more within the last month: the rule of
// Bazaar's «Προσφορά» (adapters/bazaar.mjs isOffer). A price that holds a month is the price.

const DAY = 86400000;
const MONTH = 30 * DAY; // lib/baseline-price NEW_NORMAL_DAYS
const CLEARLY = 0.95; // a few cents less are no offer
const HELD = 2 * DAY; // a price of one night may be a slip of the store's
const OTHER_PACK = 3; // three times dearer was another pack, not an offer (BASELINE_MAX_RATIO)

/** ΑΒ's own «Μόνο» on a product of its catalogue: the promotion that carries it, or null. */
export const shelfLabel = (p) => (p.potentialPromotions ?? []).find((x) => x.promotionType === 'Shrinked Pack' && x.toDisplay !== false && /^\s*μ[οό]νο\s*$/i.test(x.title || x.description || '')) ?? null;

/**
 * The dearer regular price this item had within the last month, or null.
 * `readings`: its regular ones, newest first (snapshot-seen fetchRegularReadings).
 */
export function dearerBefore(readings, price, now = new Date()) {
  const held = readings.map((r, i) => ({ price: r.price, from: +new Date(r.recordedAt), until: +new Date(i > 0 ? readings[i - 1].recordedAt : r.lastSeenAt ?? r.recordedAt) }));
  const before = held.filter((r) => price <= r.price * CLEARLY && r.price < price * OTHER_PACK && r.until - r.from >= HELD && now.getTime() - r.until < MONTH);
  return before.length ? Math.max(...before.map((r) => r.price)) : null;
}

/**
 * The catalogue's products → { offers, labelled, left }: what is an offer today, how many
 * carry the label, and how many of those are left out for which reason.
 * `readings`: code → regular readings; `known`: codes that are offers in the app already.
 */
export function shelfOffers(products, { readings, known, now = new Date() }) {
  const left = {};
  const skip = (why) => { left[why] = (left[why] ?? 0) + 1; };
  const offers = [];
  let labelled = 0;
  for (const p of products) {
    const label = shelfLabel(p);
    const price = p.price?.value;
    if (!label || !(price > 0)) continue;
    labelled++;
    const code = String(p.code);
    if (known.has(code)) { skip('in the app already'); continue; }
    const before = dearerBefore(readings.get(code) ?? [], price, now);
    if (!before) { skip('no dearer price within a month'); continue; }
    offers.push({ product: p, label, price, before });
  }
  return { offers, labelled, left };
}
