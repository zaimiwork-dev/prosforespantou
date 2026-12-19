// One card per store item in search results (2026-12-19, tester round 8:
// «Φέτα ΠΟΠ Αμφιλοχίας» twice at Μασούτης, 9,45 € and 10,95 €, «ποια είναι η
// φθηνή;»). An item on the store's website AND in its leaflet is two Discount
// rows on purpose (one per source, CLAUDE.md «Multi-source coexistence»): the
// data keeps both, the screen shows one card with both source tags.
//
// The first (best-ranked) row keeps the place and the score; the cheaper row
// gives the price, as dedupe-deals does for the home rails. `ids` lists every
// row folded into the card so its sources can be joined.
//
// The key is the STORE'S ITEM CODE, not the product: a wrong old name link can
// put two different items under one product (My Market De Cecco Fettuccelle and
// Fusilli, Skip 54 and 37 scoops — measured 2026-12-19); folding by product
// would hide a real offer. Measured the same day: 528 Μασούτης items had a web
// and a leaflet row, same name and price; no other store had any.
export type SameItemRow = {
  id: string;
  supermarket: string | null;
  itemCode: string | null;
  price: number | null;
};

export function collapseSameItem<T extends { deal: SameItemRow }>(ranked: T[]): { rows: T[]; ids: Map<string, string[]> } {
  const rows: T[] = [];
  const ids = new Map<string, string[]>();
  const slotOf = new Map<string, number>();
  for (const r of ranked) {
    const key = r.deal.itemCode && r.deal.supermarket ? `${r.deal.supermarket}:${r.deal.itemCode}` : null;
    const slot = key ? slotOf.get(key) : undefined;
    if (slot === undefined) {
      if (key) slotOf.set(key, rows.length);
      rows.push(r);
      ids.set(r.deal.id, [r.deal.id]);
      continue;
    }
    const kept = rows[slot];
    const group = ids.get(kept.deal.id) ?? [kept.deal.id];
    group.push(r.deal.id);
    const cheaper = (r.deal.price ?? Infinity) < (kept.deal.price ?? Infinity);
    if (cheaper) {
      ids.delete(kept.deal.id);
      rows[slot] = { ...kept, deal: r.deal };
    }
    ids.set(rows[slot].deal.id, group);
  }
  return { rows, ids };
}
