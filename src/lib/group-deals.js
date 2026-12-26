// One Product can have multiple active Discount rows — one per source
// ('web' | 'leaflet' | 'manual') as decided in PHASES.md Phase 4. The public
// site groups them into a single card so users don't see duplicates, and the
// card surfaces both source tags ("εβδομαδιαία" / "φυλλάδιο").
//
// Picks the lowest discountedPrice as the primary row, ties broken by
// preferring the row that has a strikethrough originalPrice (more honest %).
//
// The rows of one store complete each other. A list of every store holds the
// same product from several: the cheapest is shown, with its OWN was-price, end
// date and tags. Until 2026-12-25 it could take another store's: «2,20 €» without
// a was-price beside a rival's «3,50 €» read «-37%», which no store had published.

export function groupDealsByProduct(deals) {
  if (!Array.isArray(deals) || deals.length === 0) return [];

  const groups = new Map();
  for (const d of deals) {
    // Rows without a productId stay isolated — keyed by their own id.
    const key = d.productId ?? d.product_id ?? `__nopid_${d.id}`;
    const existing = groups.get(key);

    if (!existing) {
      groups.set(key, { ...d, sources: d.source ? [d.source] : [] });
      continue;
    }

    const sameStore = (existing.supermarket ?? existing.supermarket_id) === (d.supermarket ?? d.supermarket_id);
    if (sameStore && d.source && !existing.sources.includes(d.source)) {
      existing.sources.push(d.source);
    }

    const existingPrice = existing.discountedPrice ?? existing.discounted_price ?? Infinity;
    const newPrice = d.discountedPrice ?? d.discounted_price ?? Infinity;
    
    const existingUntil = existing.validUntil ? new Date(existing.validUntil).getTime() : 0;
    const newUntil = d.validUntil ? new Date(d.validUntil).getTime() : 0;

    // An end date the store gave and one we made up (first seen + 14 days,
    // datesFromSource false: never shown) are not the same kind of fact.
    const [existingReal, newReal] = [Boolean(existing.datesFromSource), Boolean(d.datesFromSource)];

    const newIsBetter =
      newPrice < existingPrice ||
      (newPrice === existingPrice && !existing.originalPrice && d.originalPrice) ||
      (newPrice === existingPrice && !!existing.originalPrice === !!d.originalPrice && newUntil > existingUntil &&
        !(sameStore && existingReal && !newReal));

    if (newIsBetter) {
      const next = { ...d, sources: sameStore ? existing.sources : d.source ? [d.source] : [] };
      // Inherit originalPrice if the new better row doesn't have it but the old one did
      if (sameStore && !next.originalPrice && existing.originalPrice) {
        next.originalPrice = existing.originalPrice;
        if (existing.original_price) next.original_price = existing.original_price;
      }
      groups.set(key, next);
    } else if (sameStore && newPrice === existingPrice) {
      // Prices are equal. Merge beneficial fields into existing.
      if (newUntil > existingUntil && existingReal === newReal) {
        existing.validUntil = d.validUntil;
        if (d.valid_until) existing.valid_until = d.valid_until;
      }
      // If the new row has an original price and the existing doesn't, inherit it.
      if (!existing.originalPrice && d.originalPrice) {
        existing.originalPrice = d.originalPrice;
        if (d.original_price) existing.original_price = d.original_price;
      }
    }
  }

  return Array.from(groups.values());
}
