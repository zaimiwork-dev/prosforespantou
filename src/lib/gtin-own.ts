// A product record without a barcode takes the one its own store item is PROVEN
// to have (the store's data, page, search or photo; never a deduced one).
//
// Until 2026-12-24 a barcode learned after the record was made stayed with the
// store's item: 1,220 items of six stores had one that no record carried, so
// typing or scanning it in the app found nothing, and the other stores' items
// deduced to be the same product had no record to come together on
// (lib/gtin-fold: `noTarget`). scripts/fold-onto-gtin.mjs applies this first.
//
// Given only when nothing speaks against it: no record and no alias carries the
// barcode, it is the item's only one and the only one on the record, and it is
// not a code one store puts on several items. Of several records the one made
// FROM such an item takes it (matched_via 'catalog'); the others' items move
// there by the fold. A record the item only came to by its name takes it when
// the two names say the same: Κύκνος «Πικάντικη» was filed under «Με Φέτα &
// Ρίγανη», and nothing in those words contradicts.
//
// Barcodes are compared, and given, in one spelling (lib/gtin): a record that has
// «54492387» already has Μασούτης' «0000054492387», and a second one would be a twin.
import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { MAX_ITEMS_PER_BARCODE_PER_STORE } from './barcode-links.ts';
import { wordingFits, type FoldMapping, type FoldProduct } from './gtin-fold.ts';
import { nameSimilarity } from './offer-similarity.ts';

export type OwnGtin = { productId: string; barcode: string; chain: string; code: string; name: string };

// From this on two names are one wording (the floor of the automatic links in
// scripts/barcode-links).
const SAME_WORDS = 0.8;

export function planOwnGtins(input: {
  /** Proven ones only: item_barcodes without source 'inferred'. */
  itemGtins: { chain: string; code: string; barcode: string }[];
  mappings: FoldMapping[];
  products: FoldProduct[];
  aliases?: { barcode: string }[];
}): { own: OwnGtin[]; skipped: { severalOnItem: number; severalOnRecord: number; crowded: number; wording: number } } {
  const taken = new Set<string>();
  for (const p of input.products) if (p.barcode) taken.add(agreedGtin(p.barcode));
  for (const a of input.aliases ?? []) taken.add(agreedGtin(a.barcode));

  const gtinsOf = new Map<string, Set<string>>();
  const perStore = new Map<string, number>();
  for (const r of input.itemGtins) {
    if (!isUniversalGtin(r.barcode)) continue;
    const key = `${r.chain}#${r.code}`;
    const barcode = agreedGtin(r.barcode);
    const set = gtinsOf.get(key) ?? new Set<string>();
    if (!set.has(barcode)) perStore.set(`${barcode}|${r.chain}`, (perStore.get(`${barcode}|${r.chain}`) ?? 0) + 1);
    gtinsOf.set(key, set.add(barcode));
  }

  const records = new Map(input.products.map((p) => [p.id, p]));
  const gtinsOn = new Map<string, Set<string>>();
  const itemsOn = new Map<string, number>();
  for (const m of input.mappings) {
    itemsOn.set(m.productId, (itemsOn.get(m.productId) ?? 0) + 1);
    for (const g of gtinsOf.get(`${m.chain}#${m.code}`) ?? []) gtinsOn.set(m.productId, (gtinsOn.get(m.productId) ?? new Set<string>()).add(g));
  }

  const skipped = { severalOnItem: 0, severalOnRecord: 0, crowded: 0, wording: 0 };
  const best = new Map<string, OwnGtin & { rank: number }>();
  for (const m of input.mappings) {
    const gtins = gtinsOf.get(`${m.chain}#${m.code}`);
    const record = records.get(m.productId);
    if (!gtins || !record || record.mergedIntoId || record.barcode) continue;
    const barcode = [...gtins].find((g) => !taken.has(g));
    if (!barcode) continue;
    if (gtins.size > 1) { skipped.severalOnItem++; continue; }
    if (gtinsOn.get(record.id)!.size > 1) { skipped.severalOnRecord++; continue; }
    if ((perStore.get(`${barcode}|${m.chain}`) ?? 0) > MAX_ITEMS_PER_BARCODE_PER_STORE) { skipped.crowded++; continue; }
    const made = m.via === 'catalog';
    if (!made && !(m.itemName && wordingFits(m.itemName, record.name) && nameSimilarity(m.itemName, record.name) >= SAME_WORDS)) { skipped.wording++; continue; }
    // A record made from the item first, then the one with most store items.
    const rank = (made ? 1000 : 0) + Math.min(itemsOn.get(record.id) ?? 0, 999);
    const other = best.get(barcode);
    if (!other || rank > other.rank || (rank === other.rank && record.id < other.productId)) best.set(barcode, { productId: record.id, barcode, chain: m.chain, code: m.code, name: record.name, rank });
  }
  return { own: [...best.values()].map(({ rank: _, ...o }) => o), skipped };
}
