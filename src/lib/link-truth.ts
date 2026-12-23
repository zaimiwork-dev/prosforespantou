// Which «same product» links do the stores' own barcodes contradict?
// (2026-12-23: 70 comparisons read by eye had 4 wrong rows; the cause was found
// here, not in the judge.)
//
// Items are linked by barcode, by identical names or by the AI judge, and links
// form groups (lib/item-links): A = B and B = C make A = C. One wrong name link
// therefore joins two whole groups. ΑΒ's «BARILLA Μακαρόνι Κοφτό» was linked to
// Γαλαξίας's «MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ» (judged while ΑΒ still wrote no brand), and
// Barilla was compared with Misko at every store.
//
// A maker prints one barcode on one product. So two groups that both hold
// barcodes, and share none, are two products, unless their names are word for
// word the same (a new pack, an import code). The rules, in this order:
//   0. two items judged different by a careful reading (WALL_MODELS) never sit in
//      one group: the weakest link between them is cut, whatever made it. ΑΒ's
//      «Peppa Pig Honey Rings» carries the barcodes of two cereals, and through
//      it Peppa Pig was compared with PJ Masks;
//   1. a link whose two items carry the same barcode stands otherwise; so does
//      one a person decided (FIRM_MODELS);
//   2. two items with different barcodes stay linked only when their names are
//      identical and no store sells both groups under different names;
//   3. an item without a barcode belongs to ONE barcode group: the one whose
//      name is closest. Equally close to two = we do not know = to neither.
// Every other link joining two barcode groups is a contradiction and is cut.
// Links among items without any barcode are left as they are: nothing here can
// judge them.
//
// The daily step (src/scripts/link-truth.mjs, before the recount) works it all
// out from the start every time, its own earlier cuts included: a cut whose
// reason is gone (a barcode corrected, a new one read) comes back by itself.
//
// Pure + strip-safe.

import { isUniversalGtin } from './gtin.ts';
import { sameSize } from './packaging.ts';
import { nameSimilarity, numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';

export type TruthLink = { pairKey: string; a: string; b: string; model: string };
export type LinkCut = { pairKey: string; why: 'read as different' | 'barcodes differ' | 'between two barcodes' | 'closer to another' };

// Decided by a person (admin «Συγκρίσεις»).
export const FIRM_MODELS = new Set(['owner']);

// Whose «different» is a wall no chain of links may cross. The nightly judge is
// not one: it called items with the same barcode different (2026-12-03).
export const WALL_MODELS = new Set(['owner', 'claude-opus-5-6']);

// What the daily step writes on a link it cuts, and reads back the next day.
export const CUT_MODEL = 'link-truth';
export const cutReason = (why: string, was: { model: string; reason?: string | null }) =>
  `${why} · was same (${was.model})${was.reason ? `: ${was.reason}` : ''}`.slice(0, 400);
/** The link as it was before the step cut it. */
export function beforeCut(reason: string | null | undefined): { model: string; reason: string } | null {
  const m = /^[^·]+ · was same \(([^)]+)\)(?:: ([\s\S]*))?$/.exec(reason ?? '');
  return m ? { model: m[1], reason: m[2] ?? '' } : null;
}

// My Market's search put one advertised cream cheese on the answer to 41
// barcodes (chocolates, hams). The most a real item carries is 5.
export const MAX_BARCODES_PER_ITEM = 8;

// Two groups this close for one item: a toss-up, not an answer.
const TIE = 0.02;

/** The barcode as printed: Μασούτης and Wolt pad an EAN-8 with zeros to 13 digits. */
export function printedBarcode(raw: string): string {
  return /^0{5}\d{8}$/.test(raw) ? raw.slice(5) : raw;
}

/** item → the barcodes that may speak for it. */
export function usableBarcodes(rows: Iterable<{ item: string; barcode: string }>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const { item, barcode } of rows) {
    if (!isUniversalGtin(barcode)) continue;
    const set = out.get(item) ?? new Set<string>();
    set.add(printedBarcode(barcode));
    out.set(item, set);
  }
  for (const [item, set] of out) if (set.size > MAX_BARCODES_PER_ITEM) out.delete(item);
  return out;
}

export function identicalNames(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return nameSimilarity(a, b) === 1 && sameSize(a, b)
    && !variantConflict(a, b) && !quantityConflict(a, b) && !numberConflict(a, b);
}

const storeOf = (item: string) => item.slice(0, item.indexOf('#'));

export function contradictedLinks({ links, apart = [], barcodesOf, nameOf }: {
  links: TruthLink[];
  apart?: readonly (readonly [string, string])[];
  barcodesOf: Map<string, Set<string>>;
  nameOf: (item: string) => string | null | undefined;
}): LinkCut[] {
  // Groups as they grow. `coded`: the group's items that carry a barcode.
  const parent = new Map<string, string>();
  const coded = new Map<string, string[]>();
  const find = (k: string): string => {
    if (!parent.has(k)) { parent.set(k, k); coded.set(k, barcodesOf.has(k) ? [k] : []); }
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    let c = k;
    while (parent.get(c) !== r) { const n = parent.get(c) as string; parent.set(c, r); c = n; }
    return r;
  };
  const join = (a: string, b: string) => {
    const [x, y] = [find(a), find(b)];
    if (x === y) return;
    parent.set(x, y);
    coded.set(y, [...(coded.get(y) as string[]), ...(coded.get(x) as string[])]);
    walls.set(y, [...(walls.get(y) ?? []), ...(walls.get(x) ?? [])]);
  };
  // group → the items it must never hold.
  const walls = new Map<string, string[]>();
  for (const [a, b] of apart) {
    walls.set(find(a), [...(walls.get(find(a)) ?? []), b]);
    walls.set(find(b), [...(walls.get(find(b)) ?? []), a]);
  }
  // Items linked to both sides of a wall (ΑΒ's Essex Multi, with the barcodes
  // of Multi and Touch). They choose last, when each side is whole.
  const neighbours = new Map<string, Set<string>>();
  for (const l of links) for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) neighbours.set(x, (neighbours.get(x) ?? new Set<string>()).add(y));
  const between = new Set<string>();
  for (const [a, b] of apart) for (const x of neighbours.get(a) ?? []) if (neighbours.get(b)?.has(x)) between.add(x);
  const walled = (a: string, b: string) => {
    const y = find(b);
    return (walls.get(find(a)) ?? []).some((item) => find(item) === y);
  };
  const codedOf = (item: string) => coded.get(find(item)) as string[];
  const shareBarcode = (a: string, b: string) => {
    const [x, y] = [barcodesOf.get(a), barcodesOf.get(b)];
    return !!x && !!y && [...x].some((c) => y.has(c));
  };
  // One store lists both groups under different names: it sells two products.
  const soldApart = (a: string, b: string) => {
    const other = codedOf(b);
    return codedOf(a).some((x) => other.some((y) => storeOf(x) === storeOf(y) && !identicalNames(nameOf(x), nameOf(y))));
  };

  const cuts: LinkCut[] = [];
  const proven: (TruthLink & { sim: number })[] = [];
  const rest: typeof proven = [];
  for (const l of links) {
    if (FIRM_MODELS.has(l.model)) { join(l.a, l.b); continue; }
    (shareBarcode(l.a, l.b) ? proven : rest).push({ ...l, sim: nameSimilarity(nameOf(l.a) ?? '', nameOf(l.b) ?? '') });
  }
  const late = (l: TruthLink) => Number(between.has(l.a) || between.has(l.b));
  const closestFirst = (p: (typeof proven)[number], q: (typeof proven)[number]) => late(p) - late(q) || q.sim - p.sim || (p.pairKey < q.pairKey ? -1 : 1);
  for (const l of proven.sort(closestFirst)) {
    if (walled(l.a, l.b)) cuts.push({ pairKey: l.pairKey, why: 'read as different' });
    else join(l.a, l.b);
  }
  rest.sort(closestFirst);

  const open: typeof rest = [];
  for (const l of rest) {
    if (!barcodesOf.has(l.a) || !barcodesOf.has(l.b)) { open.push(l); continue; }
    if (find(l.a) === find(l.b)) continue;
    if (walled(l.a, l.b)) cuts.push({ pairKey: l.pairKey, why: 'read as different' });
    else if (identicalNames(nameOf(l.a), nameOf(l.b)) && !soldApart(l.a, l.b)) join(l.a, l.b);
    else cuts.push({ pairKey: l.pairKey, why: 'barcodes differ' });
  }

  // An old and a new code of one product: an item without a barcode stands
  // between them, their names are identical, and no store sells both.
  const reach = new Map<string, string[]>();
  for (const l of open) {
    for (const [item, to] of [[l.a, l.b], [l.b, l.a]]) {
      if (!barcodesOf.has(item) && barcodesOf.has(to)) reach.set(item, [...(reach.get(item) ?? []), to]);
    }
  }
  for (const items of reach.values()) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const [x, y] = [items[i], items[j]];
        if (find(x) !== find(y) && identicalNames(nameOf(x), nameOf(y)) && !soldApart(x, y) && !walled(x, y)) join(x, y);
      }
    }
  }

  // Items without a barcode that are as close to one barcode group as to another.
  const near = new Map<string, Map<string, number>>();
  for (const l of open) {
    for (const [item, to] of [[l.a, l.b], [l.b, l.a]]) {
      if (barcodesOf.has(item) || !barcodesOf.has(to)) continue;
      const m = near.get(item) ?? new Map<string, number>();
      m.set(find(to), Math.max(m.get(find(to)) ?? 0, l.sim));
      near.set(item, m);
    }
  }
  const tossUp = new Set<string>();
  for (const [item, m] of near) {
    const [first, second] = [...m.values()].sort((x, y) => y - x);
    if (second !== undefined && first - second < TIE) tossUp.add(item);
  }

  for (const l of open) {
    const unknown = (tossUp.has(l.a) && barcodesOf.has(l.b)) || (tossUp.has(l.b) && barcodesOf.has(l.a));
    if (unknown) { cuts.push({ pairKey: l.pairKey, why: 'between two barcodes' }); continue; }
    if (find(l.a) === find(l.b)) continue;
    if (walled(l.a, l.b)) { cuts.push({ pairKey: l.pairKey, why: 'read as different' }); continue; }
    if (codedOf(l.a).length > 0 && codedOf(l.b).length > 0) cuts.push({ pairKey: l.pairKey, why: 'closer to another' });
    else join(l.a, l.b);
  }
  return cuts;
}
