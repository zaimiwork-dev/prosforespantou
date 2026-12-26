// A joined item goes back to its own record when nothing ties it there any more
// (2026-12-24). Σκλαβενίτης, Market In, Discount Markt and Lidl publish no
// barcodes: an item of theirs moves onto a barcode's Product because a link says
// «same» as an item that carries it (lib/barcode-inference, lib/gtin-fold,
// mapping matched_via 'inferred'). The link can turn out wrong and be cut
// (lib/link-truth), and the join used to stay for ever: Σκλαβενίτης' red
// Γεροβασιλείου sat on the white one, Market In's ΦΑΓΕ 0% on the 5%.
//
// The fold keeps an emptied record hidden (products.merged_into), so the way
// back is known. An item stays when
//   - one of its barcodes, deduced or its own, names the Product, or
//   - its group of links still holds an item that carries the Product's barcode
//     (links that point at two barcodes give no deduction, but the comparison
//     stands: 71 of the 87 items without one on 12-24);
// and its name does not state another size (a 6-pack joined to the single can,
// when the store's name was read better later).
//
// Pure + strip-safe. scripts/fold-onto-gtin.mjs applies it, before the folds.

import { isUniversalGtin } from './gtin.ts';
import type { FoldMapping, FoldProduct } from './gtin-fold.ts';
import { linkedItems, type LinkGraph } from './item-links.ts';
import { printedBarcode } from './link-truth.ts';
import { nameSimilarity } from './offer-similarity.ts';
import { sameTotalWeight } from './pack-info.ts';
import { sameSizeByName } from './packaging.ts';

type Item = { chain: string; code: string };
export type JoinedItem = Item & { name: string; productId: string; why: 'no barcode' | 'size' };
/** `to`: its own old record, or null when it never had one. */
export type Unfold = JoinedItem & { to: string | null };
export type UnfoldInput = {
  // Every barcode of every item; the deduced ones carry source 'inferred'.
  itemGtins: (Item & { barcode: string; source: string })[];
  mappings: FoldMapping[];
  products: (FoldProduct & { home?: string | null })[]; // home = products.supermarket
  aliases?: { barcode: string; productId: string }[];
};

// Another item of the same store may have left its record there too: the names
// must agree. With one item and one record it can be no other, even when the
// store's name was read better since («ΗΒΗ σόδα 330ml 6τεμ» → «ΗΒΗ σόδα 6x330ml»).
const OWN_RECORD = 0.7;
const ONLY_RECORD = 0.4;

const keyOf = (i: Item) => `${i.chain}#${i.code}`;

function liveIdOf(products: UnfoldInput['products']): (id: string) => string {
  const into = new Map(products.map((p) => [p.id, p.mergedIntoId]));
  return (id) => {
    let at = id;
    for (let hop = 0; into.get(at) && hop < 6; hop++) at = into.get(at) as string;
    return at;
  };
}

/** Product → every barcode that names it, as printed on the pack. */
function barcodesNaming({ products, aliases = [] }: UnfoldInput): Map<string, Set<string>> {
  const live = liveIdOf(products);
  const out = new Map<string, Set<string>>();
  for (const { id, barcode } of [...products, ...aliases.map((a) => ({ id: a.productId, barcode: a.barcode }))]) {
    if (!barcode || !isUniversalGtin(barcode)) continue;
    const to = live(id);
    out.set(to, (out.get(to) ?? new Set<string>()).add(printedBarcode(barcode)));
  }
  return out;
}

/** The joined items no barcode of their own holds in place: their links decide (planUnfolds). */
export function joinsToCheck(input: UnfoldInput): JoinedItem[] {
  const naming = barcodesNaming(input);
  const productOf = new Map(input.products.map((p) => [p.id, p]));
  const own = new Map<string, string[]>();
  for (const g of input.itemGtins) own.set(keyOf(g), [...(own.get(keyOf(g)) ?? []), printedBarcode(g.barcode)]);
  const out: JoinedItem[] = [];
  for (const m of input.mappings) {
    if (m.via !== 'inferred') continue;
    const product = productOf.get(m.productId);
    const names = naming.get(m.productId);
    if (!product || !names) continue; // the Product lost its barcode: not for us to judge
    const item = { chain: m.chain, code: m.code, name: m.itemName || product.name, productId: m.productId };
    // «3x9g» is «27gr»: the fold would only join them again (17 items, every night, 12-27).
    if (!sameSizeByName(item.name, product.name) && !sameTotalWeight(item.name, product.name)) out.push({ ...item, why: 'size' });
    else if (!(own.get(keyOf(m)) ?? []).some((b) => names.has(b))) out.push({ ...item, why: 'no barcode' });
  }
  return out;
}

export function planUnfolds(input: UnfoldInput, joins: JoinedItem[], links: LinkGraph): Unfold[] {
  const naming = barcodesNaming(input);
  const proven = new Map<string, string[]>();
  for (const g of input.itemGtins) if (g.source !== 'inferred') proven.set(keyOf(g), [...(proven.get(keyOf(g)) ?? []), printedBarcode(g.barcode)]);
  // An item the Product was made from, or that sits on it by its own barcode, speaks for it too.
  const at = new Map(input.mappings.filter((m) => m.via === 'catalog' || m.via === 'barcode').map((m) => [keyOf(m), m.productId]));
  const tied = (j: JoinedItem) => linkedItems(links, j).some((other) =>
    at.get(keyOf(other)) === j.productId || (proven.get(keyOf(other)) ?? []).some((b) => naming.get(j.productId)?.has(b)));
  const leaving = joins.filter((j) => j.why === 'size' || !tied(j));

  // The records of this store hidden inside the Product, each for one item: the closest names first.
  const live = liveIdOf(input.products);
  const wanted = new Set(leaving.map((j) => `${j.chain}|${j.productId}`));
  const hidden = input.products
    .filter((p) => p.mergedIntoId && !(p.barcode && isUniversalGtin(p.barcode)))
    .map((p) => ({ ...p, into: live(p.id) }))
    .filter((p) => wanted.has(`${p.home}|${p.into}`));
  const itemsThere = new Map<string, number>();
  for (const m of input.mappings) itemsThere.set(`${m.chain}|${m.productId}`, (itemsThere.get(`${m.chain}|${m.productId}`) ?? 0) + 1);
  const pairs = leaving.flatMap((j) => {
    const records = hidden.filter((p) => p.home === j.chain && p.into === j.productId);
    const only = records.length === 1 && itemsThere.get(`${j.chain}|${j.productId}`) === 1;
    return records
      .map((p) => ({ j, id: p.id, sim: nameSimilarity(j.name, p.name) }))
      .filter((x) => x.sim >= (only ? ONLY_RECORD : OWN_RECORD));
  }).sort((x, y) => y.sim - x.sim || (x.id < y.id ? -1 : 1));
  const to = new Map<JoinedItem, string>();
  const taken = new Set<string>();
  for (const x of pairs) {
    if (to.has(x.j) || taken.has(x.id)) continue;
    to.set(x.j, x.id);
    taken.add(x.id);
  }
  return leaving.map((j) => ({ ...j, to: to.get(j) ?? null }));
}
