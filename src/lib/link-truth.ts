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
// Before them all:
//   4. a store that always writes the maker first (MAKER_FIRST) is linked, without
//      a shared barcode, only to items that name the same maker. Discount Markt's
//      own «ΧΩΡΙΑΝΟ κεφαλοτύρι τριμμένο 200γρ» was joined to Γαλαξίας's
//      «Κεφαλοτύρι τριμμένο 200g» and so compared with Κολιός (2026-12-24);
//   5. names that say the opposite (lib/opposites) are never linked without a
//      shared barcode, and two such items in one group are walled off like rule
//      0: ΖΑΓΟΡΙ's sparkling water, ROYAL's full-fat and light milk;
//   6. a store does not list one product under two names. Two items it lists today,
//      at least one without a barcode, are walled off too: Σκλαβενίτης' plain
//      Président butter (82%) sat with everyone's 60%, its own included. The one
//      whose name is closer to ALL the names of the barcode group stays;
//   7. nor are two sizes ever linked by name. Names change: «σόδα 330ml 6τεμ» was
//      once taken for the single can, and nobody looked at that link again;
//   8. a name a store uses for two of its items points to neither. Σκλαβενίτης
//      sells «ΑΜΣΤΕΛ Μπίρα Lager 500ml» twice, the bottle at 1,78 and the can at
//      1,55, and the bottle was compared with everyone's can (2027-01-01: 8 of
//      the 15 such links were wrong). Only a barcode, or someone who looked at the
//      packs (WALL_MODELS), links them.
// Every other link joining two barcode groups is a contradiction and is cut.
// Links among items without any barcode are left as they are: nothing here can
// judge them.
//
// The daily step (src/scripts/link-truth.mjs, before the recount) works it all
// out from the start every time, its own earlier cuts included: a cut whose
// reason is gone (a barcode corrected, a new one read) comes back by itself.
//
// Pure + strip-safe.

import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { mentionsWord } from './gtin-fold.ts';
import { nameSimilarity, numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';
import { saysOpposite } from './opposites.ts';
import { sameSizeByName } from './packaging.ts';

export type TruthLink = { pairKey: string; a: string; b: string; model: string };
export type LinkCut = { pairKey: string; why: 'read as different' | 'barcodes differ' | 'between two barcodes' | 'closer to another' | 'another maker' | 'opposite names' | 'another size' | 'two of one store' | 'one name, two items' };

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

/** One spelling per barcode, whatever zeros a store writes before it (lib/gtin). */
export const printedBarcode = agreedGtin;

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
  return nameSimilarity(a, b) === 1 && sameSizeByName(a, b)
    && !variantConflict(a, b) && !quantityConflict(a, b) && !numberConflict(a, b);
}

// Discount Markt: every name on its website and in its leaflet begins with the
// maker in capitals («HELLMANN'S μαγιονέζα 450ml»), its own brands included. A
// name that begins without one is its own unnamed product or loose goods. The
// same test on the other stores only finds sub-brands (DANONE / Activia).
export const MAKER_FIRST = new Set(['discountmarkt']);

/** The maker's words at the start of such a name: «HEAD & SHOULDERS σαμπουάν» → HEAD, SHOULDERS. */
export function makerWords(name: string): string[] {
  const out: string[] = [];
  for (const word of name.trim().split(/[\s/]+/)) {
    if (/\p{Lu}['’]?\p{Lu}/u.test(word)) out.push(word); // McVITIES, L'OREAL, 7DAYS
    else if (!/^(?:\p{Lu}|[&+-]|\d+)$/u.test(word)) break; // «Ο ΜΠΑΞΕΣ», «HEAD & SHOULDERS»
  }
  return out;
}

const storeOf = (item: string) => item.slice(0, item.indexOf('#'));
// A code we made from a printed name (abl-…, dm-…), not the store's own number:
// ΑΒ's leaflet writes «COROΛA» for the oil its shop calls «COROLLA».
const codeByUs = (item: string) => /#[a-z]+-/.test(item);

// «Σνίτσελ 420γρ -20%» beside «Σνίτσελ 420γρ»: the offer written into the name, not a second product.
const OFFER_IN_NAME = /\(?[-–−]\s?\d{1,2}\s?%(?:\s?φθην\p{L}*)?\)?|\d{1,2}\s?%\s?φθην\p{L}*/giu;
const oneListing = (a: string | null | undefined, b: string | null | undefined) =>
  !a || !b || identicalNames(a.replace(OFFER_IN_NAME, ' '), b.replace(OFFER_IN_NAME, ' '));

/** The items that meet through these links, group by group. */
function meeting(links: readonly { a: string; b: string }[]): string[][] {
  const next = new Map<string, string[]>();
  for (const { a, b } of links) {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const groups: string[][] = [];
  const seen = new Set<string>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const group = [start];
    for (const item of group) for (const other of next.get(item) as string[]) if (!seen.has(other)) { seen.add(other); group.push(other); }
    groups.push(group);
  }
  return groups;
}

export function contradictedLinks({ links: given, apart = [], barcodesOf, nameOf, brandOf = () => null, listed = () => false, namesakes = () => [] }: {
  links: TruthLink[];
  apart?: readonly (readonly [string, string])[];
  barcodesOf: Map<string, Set<string>>;
  nameOf: (item: string) => string | null | undefined;
  /** What the store's data says beside the name: ΑΒ's «Μπύρα Άνευ 330ml» is a FIX. */
  brandOf?: (item: string) => string | null | undefined;
  /** The store lists it today. */
  listed?: (item: string) => boolean;
  /** The other items the store lists today under the very same name. */
  namesakes?: (item: string) => readonly string[];
}): LinkCut[] {
  const shareBarcode = (a: string, b: string) => {
    const [x, y] = [barcodesOf.get(a), barcodesOf.get(b)];
    return !!x && !!y && [...x].some((c) => y.has(c));
  };
  const cuts: LinkCut[] = [];

  // Two codes of one product (an old and a new pack) are no riddle: barcodes join them.
  const oneProduct = new Map<string, number>();
  meeting(given.filter((l) => shareBarcode(l.a, l.b))).forEach((group, i) => { for (const item of group) oneProduct.set(item, i); });
  const nameOfTwo = (item: string) => namesakes(item).some((other) => !shareBarcode(item, other)
    && (!oneProduct.has(item) || oneProduct.get(item) !== oneProduct.get(other)));

  // Rules 4, 5, 7 and 8 first: such a link must not speak for its neighbours either.
  const namesMaker = (item: string, other: string) => {
    const name = nameOf(item);
    if (!name || !MAKER_FIRST.has(storeOf(item))) return true;
    const said = `${nameOf(other) ?? ''} ${brandOf(other) ?? ''}`;
    return makerWords(name).some((word) => mentionsWord(said, word));
  };
  const opposite = (a: string, b: string) => !shareBarcode(a, b) && saysOpposite(nameOf(a), nameOf(b), { slips: true }) !== null;
  const links = given.filter((l) => {
    if (FIRM_MODELS.has(l.model) || shareBarcode(l.a, l.b)) return true;
    const why = opposite(l.a, l.b) ? 'opposite names'
      : !namesMaker(l.a, l.b) || !namesMaker(l.b, l.a) ? 'another maker'
      : !sameSizeByName(nameOf(l.a), nameOf(l.b)) ? 'another size'
      : !WALL_MODELS.has(l.model) && (nameOfTwo(l.a) || nameOfTwo(l.b)) ? 'one name, two items' : null;
    if (why) cuts.push({ pairKey: l.pairKey, why });
    return !why;
  });
  const twoOfOneStore = (a: string, b: string) => storeOf(a) === storeOf(b) && !codeByUs(a) && !codeByUs(b)
    && listed(a) && listed(b) && !(barcodesOf.has(a) && barcodesOf.has(b)) && !oneListing(nameOf(a), nameOf(b));
  const walledOff: [string, string, LinkCut['why']][] = apart.map(([a, b]) => [a, b, 'read as different']);
  for (const items of meeting(links)) {
    items.forEach((a, i) => {
      for (const b of items.slice(i + 1)) {
        if (opposite(a, b)) walledOff.push([a, b, 'opposite names']);
        else if (twoOfOneStore(a, b)) walledOff.push([a, b, 'two of one store']);
      }
    });
  }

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
  const walls = new Map<string, { item: string; why: LinkCut['why'] }[]>();
  const wall = (a: string, b: string, why: LinkCut['why']) => {
    walls.set(find(a), [...(walls.get(find(a)) ?? []), { item: b, why }]);
    walls.set(find(b), [...(walls.get(find(b)) ?? []), { item: a, why }]);
  };
  for (const [a, b, why] of walledOff) wall(a, b, why);
  // Items linked to both sides of a wall (ΑΒ's Essex Multi, with the barcodes
  // of Multi and Touch). They choose last, when each side is whole.
  const neighbours = new Map<string, Set<string>>();
  for (const l of links) for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) neighbours.set(x, (neighbours.get(x) ?? new Set<string>()).add(y));
  const between = new Set<string>();
  for (const [a, b, why] of walledOff) {
    if (why !== 'two of one store') for (const x of neighbours.get(a) ?? []) if (neighbours.get(b)?.has(x)) between.add(x);
  }
  const walled = (a: string, b: string) => {
    const y = find(b);
    return (walls.get(find(a)) ?? []).find((w) => find(w.item) === y)?.why;
  };
  const codedOf = (item: string) => coded.get(find(item)) as string[];
  // One store lists both groups under different names: it sells two products.
  const soldApart = (a: string, b: string) => {
    const other = codedOf(b);
    return codedOf(a).some((x) => other.some((y) => storeOf(x) === storeOf(y) && !identicalNames(nameOf(x), nameOf(y))));
  };

  const proven: (TruthLink & { sim: number })[] = [];
  const rest: typeof proven = [];
  for (const l of links) {
    if (FIRM_MODELS.has(l.model)) { join(l.a, l.b); continue; }
    (shareBarcode(l.a, l.b) ? proven : rest).push({ ...l, sim: nameSimilarity(nameOf(l.a) ?? '', nameOf(l.b) ?? '') });
  }
  const late = (l: TruthLink) => Number(between.has(l.a) || between.has(l.b));
  const closestFirst = (p: (typeof proven)[number], q: (typeof proven)[number]) => late(p) - late(q) || q.sim - p.sim || (p.pairKey < q.pairKey ? -1 : 1);
  for (const l of proven.sort(closestFirst)) {
    const why = walled(l.a, l.b);
    if (why) cuts.push({ pairKey: l.pairKey, why });
    else join(l.a, l.b);
  }
  rest.sort(closestFirst);

  const open: typeof rest = [];
  for (const l of rest) {
    if (!barcodesOf.has(l.a) || !barcodesOf.has(l.b)) { open.push(l); continue; }
    if (find(l.a) === find(l.b)) continue;
    const why = walled(l.a, l.b);
    if (why) cuts.push({ pairKey: l.pairKey, why });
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

  // Two items of one store that both want one barcode group (rule 6). By the
  // closest single name Σκλαβενίτης' «Prevention Clean» would stay (My Market
  // writes the same), while three stores and the pack say «Deep Clean».
  // «2σε1» makes no difference to the similarity, so only the same name is a 1.
  const closeTo = (item: string, group: string) => {
    const names = (coded.get(group) as string[]).map((x) => nameOf(x));
    return names.reduce((sum, x) => sum + (identicalNames(nameOf(item), x) ? 1 : 0.9 * nameSimilarity(nameOf(item) ?? '', x ?? '')), 0) / names.length;
  };
  const wanted = new Map<string, Map<string, number>>();
  for (const l of open) {
    for (const [item, to] of [[l.a, l.b], [l.b, l.a]]) {
      if (barcodesOf.has(item) || !barcodesOf.has(to)) continue;
      const groups = wanted.get(item) ?? new Map<string, number>();
      wanted.set(item, groups.set(find(to), groups.get(find(to)) ?? closeTo(item, find(to))));
    }
  }
  // The cookie without cocoa is linked to the one with cocoa too, but has a
  // closer group of its own: no rival there.
  const rival = (item: string, group: string) => {
    const groups = wanted.get(item);
    return !!groups?.has(group) && Math.max(...groups.values()) - (groups.get(group) as number) < TIE;
  };
  for (const [a, b, why] of walledOff) {
    if (why !== 'two of one store') continue;
    for (const group of wanted.get(a)?.keys() ?? []) {
      if (!wanted.get(b)?.has(group)) continue;
      const lead = rival(a, group) !== rival(b, group) ? (rival(a, group) ? 1 : -1)
        : (wanted.get(a)?.get(group) as number) - (wanted.get(b)?.get(group) as number);
      if (lead < TIE) wall(a, group, why);
      if (-lead < TIE) wall(b, group, why);
    }
  }

  // Items without a barcode that are as close to one barcode group as to another.
  const near = new Map<string, Map<string, number>>();
  for (const l of open) {
    for (const [item, to] of [[l.a, l.b], [l.b, l.a]]) {
      if (barcodesOf.has(item) || !barcodesOf.has(to) || walled(item, to)) continue;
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
    const why = walled(l.a, l.b);
    if (why) { cuts.push({ pairKey: l.pairKey, why }); continue; }
    if (codedOf(l.a).length > 0 && codedOf(l.b).length > 0) cuts.push({ pairKey: l.pairKey, why: 'closer to another' });
    else join(l.a, l.b);
  }
  return cuts;
}
