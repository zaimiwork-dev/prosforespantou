// One product, several barcodes (owner 2026-12-07: «yes do the barcode aliases»).
//
// A store item often answers to two or three universal GTINs: a new pack
// design, a Greek and an imported code, a promo pack (Blue Dragon soy sauce
// 5010338013974 + 5010338404826; Axe Africa roll-on 59092520 + 50228041). Each
// GTIN had become its own Product record, so the item could not join either
// (gtin-fold skipped 1,800 such items as «several GTINs») and the stores that
// sell one code never met the stores that sell the other.
//
// planBarcodeAliases decides which of those Products are one product: every
// GTIN of the item must already name a Product, and every pair of those
// Products must agree by name — same net size (sizeAgrees), no flavour /
// quantity / number conflict, same brand word, similar wording — and no item on
// one may have been judged «different» from an item on the other. A store item
// with more than MAX_GTINS codes, or a code on several of one store's items,
// is a shelf code for a range («Diana Καλσόν … Medium / Large / XLarge»), not
// proof. scripts/merge-barcode-aliases.mjs applies the plan: the other records
// fold into the one most stores already use, and their GTINs are kept in
// product_barcodes so every later barcode lookup lands on it
// (lib/barcode-products).
import { isUniversalGtin } from './gtin.ts';
import { MAX_ITEMS_PER_BARCODE_PER_STORE } from './barcode-links.ts';
import { sizeAgrees } from './barcode-inference.ts';
import { mentionsWord } from './gtin-fold.ts';
import {
  COMPARISON_SIMILARITY_FLOOR,
  nameSimilarity,
  numberConflict,
  quantityConflict,
  variantConflict,
} from './offer-similarity.ts';

export type AliasProduct = { id: string; name: string; brand?: string | null; barcode: string | null; mergedIntoId: string | null };
export type AliasMapping = { chain: string; code: string; productId: string };
export type AliasMerge = { from: string; into: string; barcode: string | null; fromName: string; intoName: string; evidence: string };
export type AliasSkip = 'crowded' | 'tooMany' | 'unknown' | 'size' | 'variant' | 'brand' | 'words' | 'apart' | 'verdict' | 'group';
export type AliasPlan = {
  merges: AliasMerge[];
  // GTIN → the Product it now names (the merged records' own GTINs).
  aliases: { barcode: string; productId: string }[];
  // Items whose GTINs already all name one Product.
  already: number;
  skipped: Record<AliasSkip, number>;
  // A few refused pairs per reason, for the run log.
  refused: { reason: AliasSkip; a: string; b: string }[];
};

// More codes than this on one store item = a range under one shelf code.
export const MAX_GTINS_PER_ITEM = 3;
// A chain of agreements larger than this is suspect, whatever each pair says.
export const MAX_PRODUCTS_PER_GROUP = 4;

const itemKey = (chain: string, code: string) => `${chain}#${code}`;

// Stricter than the comparison floor (0.5): between 0.5 and 0.6 about one
// merge in ten was two products (Carefree «Normal Fresh» / «Flexiform»,
// Natura soap in two scents) — measured 2026-12-07 on 45 samples.
export const ALIAS_SIMILARITY_FLOOR = 0.6;

const plainWords = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .split(/[^\p{L}\d]+/u).filter((w) => w.length >= 4 && !/\d/.test(w));
// One word written two ways by the stores (Greek / English, spelling). Without
// these, about 100 true pairs read as «apart» (12-07: «Τσίχλες» / «Τσίκλα»,
// «Σπρέι» / «Spray», «Κρασί» / «Οίνος»).
const SAME_WORD: string[][] = [
  ['σπρει', 'σπρευ', 'spray'], ['τσιχλα', 'τσιχλες', 'τσικλα', 'τσικλες'], ['κρασι', 'οινος'],
  ['μεντα', 'mint'], ['σαμπουαν', 'shampoo'], ['κετσαπ', 'ketchup'], ['φρουτου', 'φρουτα', 'fruit', 'fruits'],
  ['ουισκι', 'ουισκυ', 'whisky', 'whiskey'], ['βοτκα', 'vodka'], ['μπυρα', 'μπιρα', 'beer'],
  ['σοκολατα', 'chocolate'], ['λεμονι', 'lemon'], ['πορτοκαλι', 'orange'], ['φραουλα', 'strawberry'],
];
const synonymsOf = new Map<string, string[]>();
for (const group of SAME_WORD) for (const w of group) synonymsOf.set(w, group);
// Greek endings change with gender and number («Ξύλινο» / «Ξύλινα», «Κλασικό» /
// «Κλασική»): a shared start of ≥ 4 letters, the shorter word missing at most 2
// at the end and the longer at most 4 — «Σπανάκι» is not «Σπανακοτυρόπιτα».
const sameStem = (a: string, b: string) => {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i >= 4 && i >= n - 2 && Math.max(a.length, b.length) - i <= 4;
};
/** Each name holds a word the other lacks («Freddo» / «Americano», «Λάδι» / «Μάσκα»). */
export function wordsApart(x: string, y: string): boolean {
  const lacks = (from: string, other: string) => {
    const others = plainWords(other);
    return plainWords(from).some((w) => !mentionsWord(other, w)
      && !others.some((u) => sameStem(w, u) || synonymsOf.get(w)?.includes(u)));
  };
  return lacks(x, y) && lacks(y, x);
}

/** Why two Products cannot be one, or null when their names agree. */
export function aliasConflict(a: AliasProduct, b: AliasProduct, floor = ALIAS_SIMILARITY_FLOOR): AliasSkip | null {
  const [x, y] = [a.name, b.name];
  if (!sizeAgrees(x, y)) return 'size';
  if (variantConflict(x, y) || quantityConflict(x, y) || numberConflict(x, y)) return 'variant';
  const brandA = a.brand?.trim() || x;
  const brandB = b.brand?.trim() || y;
  if (!mentionsWord(y, brandA) && !mentionsWord(x, brandB)) return 'brand';
  if (nameSimilarity(x, y) < floor) return 'words';
  if (wordsApart(x, y)) return 'apart';
  return null;
}

export function planBarcodeAliases(input: {
  // Store item → GTIN rows (item_barcodes; deduced ones left out by the caller).
  itemGtins: { chain: string; code: string; barcode: string }[];
  mappings: AliasMapping[];
  products: AliasProduct[];
  // Already recorded aliases (product_barcodes).
  aliases?: { barcode: string; productId: string }[];
  // itemKey → itemKeys it was judged «different» from.
  differentWith?: Map<string, Set<string>>;
  floor?: number;
}): AliasPlan {
  const plan: AliasPlan = {
    merges: [], aliases: [], already: 0, refused: [],
    skipped: { crowded: 0, tooMany: 0, unknown: 0, size: 0, variant: 0, brand: 0, words: 0, apart: 0, verdict: 0, group: 0 },
  };
  const byId = new Map(input.products.map((p) => [p.id, p]));
  const live = (id: string | undefined): AliasProduct | null => {
    let p = id ? byId.get(id) : undefined;
    for (let hop = 0; p?.mergedIntoId && hop < 6; hop++) p = byId.get(p.mergedIntoId);
    return p && !p.mergedIntoId ? p : null;
  };
  const productOfGtin = new Map<string, AliasProduct>();
  for (const p of input.products) {
    if (!p.barcode || !isUniversalGtin(p.barcode)) continue;
    const l = live(p.id);
    if (l) productOfGtin.set(p.barcode, l);
  }
  for (const a of input.aliases ?? []) {
    const l = live(a.productId);
    if (l && !productOfGtin.has(a.barcode)) productOfGtin.set(a.barcode, l);
  }

  const gtinsOf = new Map<string, Set<string>>();
  const perGtinStore = new Map<string, number>();
  for (const r of input.itemGtins) {
    if (!isUniversalGtin(r.barcode)) continue;
    const k = itemKey(r.chain, r.code);
    const set = gtinsOf.get(k) ?? new Set<string>();
    if (!set.has(r.barcode)) perGtinStore.set(`${r.barcode}|${r.chain}`, (perGtinStore.get(`${r.barcode}|${r.chain}`) ?? 0) + 1);
    set.add(r.barcode);
    gtinsOf.set(k, set);
  }
  const itemsOn = new Map<string, Set<string>>();
  for (const m of input.mappings) {
    const l = live(m.productId);
    if (!l) continue;
    itemsOn.set(l.id, (itemsOn.get(l.id) ?? new Set<string>()).add(itemKey(m.chain, m.code)));
  }
  const judgedApart = (a: AliasProduct, b: AliasProduct) => {
    if (!input.differentWith) return false;
    const onB = itemsOn.get(b.id) ?? new Set<string>();
    for (const k of itemsOn.get(a.id) ?? []) {
      const d = input.differentWith.get(k);
      if (d && [...d].some((x) => onB.has(x))) return true;
    }
    return false;
  };
  const refuse = (reason: AliasSkip, a: AliasProduct, b: AliasProduct) => {
    plan.skipped[reason]++;
    if (plan.refused.filter((r) => r.reason === reason).length < 6) plan.refused.push({ reason, a: a.name, b: b.name });
  };
  const check = (a: AliasProduct, b: AliasProduct): AliasSkip | null =>
    aliasConflict(a, b, input.floor) ?? (judgedApart(a, b) ? 'verdict' : null);

  // Union the Products each eligible item ties together.
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; }
    return r;
  };
  const evidenceOf = new Map<string, string>(); // product id → an item that tied it
  for (const [key, gtins] of gtinsOf) {
    if (gtins.size < 2) continue;
    if (gtins.size > MAX_GTINS_PER_ITEM) { plan.skipped.tooMany++; continue; }
    const chain = key.slice(0, key.indexOf('#'));
    if ([...gtins].some((g) => (perGtinStore.get(`${g}|${chain}`) ?? 0) > MAX_ITEMS_PER_BARCODE_PER_STORE)) { plan.skipped.crowded++; continue; }
    const ps = [...gtins].map((g) => productOfGtin.get(g));
    if (ps.some((p) => !p)) { plan.skipped.unknown++; continue; }
    const distinct = [...new Map(ps.map((p) => [p!.id, p!])).values()];
    if (distinct.length === 1) { plan.already++; continue; }
    let why: AliasSkip | null = null;
    let pair: [AliasProduct, AliasProduct] | null = null;
    for (let i = 0; i < distinct.length && !why; i++) {
      for (let j = i + 1; j < distinct.length && !why; j++) {
        why = check(distinct[i], distinct[j]);
        if (why) pair = [distinct[i], distinct[j]];
      }
    }
    if (why) { refuse(why, pair![0], pair![1]); continue; }
    for (const p of distinct) {
      if (!parent.has(p.id)) parent.set(p.id, p.id);
      if (!evidenceOf.has(p.id)) evidenceOf.set(p.id, key);
    }
    for (const p of distinct.slice(1)) parent.set(find(p.id), find(distinct[0].id));
  }

  const groups = new Map<string, AliasProduct[]>();
  for (const id of parent.keys()) {
    const root = find(id);
    groups.set(root, [...(groups.get(root) ?? []), byId.get(id)!]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    if (group.length > MAX_PRODUCTS_PER_GROUP) { plan.skipped.group++; continue; }
    // Agreement is not transitive: A≈B and B≈C does not make A≈C.
    let bad: [AliasProduct, AliasProduct, AliasSkip] | null = null;
    for (let i = 0; i < group.length && !bad; i++) {
      for (let j = i + 1; j < group.length && !bad; j++) {
        const why = check(group[i], group[j]);
        if (why) bad = [group[i], group[j], why];
      }
    }
    if (bad) { refuse('group', bad[0], bad[1]); continue; }
    // The record most store items already hang from stays; ties → the id, so
    // every night picks the same one.
    const into = [...group].sort((a, b) => (itemsOn.get(b.id)?.size ?? 0) - (itemsOn.get(a.id)?.size ?? 0) || a.id.localeCompare(b.id))[0];
    for (const p of group) {
      if (p.id === into.id) continue;
      plan.merges.push({ from: p.id, into: into.id, barcode: p.barcode, fromName: p.name, intoName: into.name, evidence: evidenceOf.get(p.id) ?? '' });
      if (p.barcode && isUniversalGtin(p.barcode)) plan.aliases.push({ barcode: p.barcode, productId: into.id });
    }
  }
  return plan;
}
