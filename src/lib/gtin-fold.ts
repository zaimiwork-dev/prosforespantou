// One Product per universal GTIN (owner 2026-12-06: «it's fine if we keep the
// same barcodes that the individual stores have, but we need a universal one
// so we can make a good comparison … products are not all over the place»).
//
// A store item whose own universal GTIN is known (item_barcodes: its feed,
// Wolt, or the store's own search) but which sits on a different Product
// record than the one carrying that GTIN is a duplicate — on 12-06 17,980
// items did, 3,856 of them on offer. planGtinFolds decides which items move
// onto the GTIN's Product; scripts/fold-onto-gtin.mjs applies it. The store
// keeps its own item code (the mapping is per store + code); only the Product
// it hangs from changes.
//
// Barcodes are compared by their number, never by its spelling (lib/gtin). Two
// records can still carry one number in two spellings; joining them is not done
// here, and an item on either of them is at home.
import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { sameProvenPack, sameSize } from './packaging.ts';
import { MAX_ITEMS_PER_BARCODE_PER_STORE } from './barcode-links.ts';
import { foldText, phoneticKey } from './product-linker.ts';
import { greekSoundKey, latinSoundKeys } from './search-query.ts';
import { numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';

export type FoldMapping = { chain: string; code: string; productId: string; itemName: string | null; via?: string | null };
export type FoldProduct = { id: string; name: string; barcode: string | null; mergedIntoId: string | null };
export type Fold = { chain: string; code: string; from: string; to: string; gtin: string; name: string; targetName: string; corrected?: boolean };
export type FoldPlan = {
  folds: Fold[];
  // Records every store item of which moves away → hidden, pointed at `into`.
  shells: { id: string; into: string }[];
  skipped: { severalGtins: number; noTarget: number; conflict: number; crowded: number; size: number; verdict: number };
};

const itemKey = (chain: string, code: string) => `${chain}#${code}`;

// The store's own wording fits the barcode's Product: same net size, no
// flavour / quantity / number conflict, and its first word (the brand) there.
export function wordingFits(itemName: string, productName: string): boolean {
  return sameSize(itemName, productName)
    && !variantConflict(itemName, productName) && !quantityConflict(itemName, productName) && !numberConflict(itemName, productName)
    && mentionsWord(productName, itemName);
}

export function planGtinFolds(input: {
  itemGtins: { chain: string; code: string; barcode: string }[];
  mappings: FoldMapping[];
  products: FoldProduct[];
  // itemKey → itemKeys it was judged «different» from (owner, audit, or an AI
  // verdict the barcode step left standing because the net sizes differ).
  differentWith: Map<string, Set<string>>;
  // A Product's other GTINs (product_barcodes, lib/barcode-aliases).
  aliases?: { barcode: string; productId: string }[];
  // Items with a GTIN of their own that is not merely deduced (item_barcodes
  // source other than 'inferred') — the only ones that may undo a name guess.
  provenItems?: Set<string>;
  // Items nothing ties to their Product any more (lib/gtin-unfold) and that have
  // no older record to go back to: as good as a name guess.
  untied?: Set<string>;
}): FoldPlan {
  const gtinsOf = new Map<string, Set<string>>();
  const perGtinStore = new Map<string, number>();
  for (const r of input.itemGtins) {
    if (!isUniversalGtin(r.barcode)) continue;
    const k = itemKey(r.chain, r.code);
    const gtin = agreedGtin(r.barcode);
    const set = gtinsOf.get(k) ?? new Set<string>();
    if (!set.has(gtin)) perGtinStore.set(`${gtin}|${r.chain}`, (perGtinStore.get(`${gtin}|${r.chain}`) ?? 0) + 1);
    set.add(gtin);
    gtinsOf.set(k, set);
  }
  const productsById = new Map(input.products.map((p) => [p.id, p]));
  // A GTIN names the live Product: its own record, or — for a record already
  // merged away, or an alias — the record it went into (2026-12-07).
  const live = (id: string | undefined): FoldProduct | null => {
    let p = id ? productsById.get(id) : undefined;
    for (let hop = 0; p?.mergedIntoId && hop < 6; hop++) p = productsById.get(p.mergedIntoId);
    return p && !p.mergedIntoId ? p : null;
  };
  const itemsOn = new Map<string, Set<string>>();
  const mappingsOn = new Map<string, number>();
  for (const m of input.mappings) {
    itemsOn.set(m.productId, (itemsOn.get(m.productId) ?? new Set<string>()).add(itemKey(m.chain, m.code)));
    mappingsOn.set(m.productId, (mappingsOn.get(m.productId) ?? 0) + 1);
  }
  // Of two records with one number, the one with most store items (ties: by id).
  const first = (p: FoldProduct, q: FoldProduct | undefined) => {
    if (!q) return p;
    const more = (mappingsOn.get(p.id) ?? 0) - (mappingsOn.get(q.id) ?? 0);
    return more > 0 || (more === 0 && p.id < q.id) ? p : q;
  };
  const productByGtin = new Map<string, FoldProduct>();
  for (const p of input.products) {
    if (!p.barcode || !isUniversalGtin(p.barcode)) continue;
    const l = live(p.id);
    const gtin = agreedGtin(p.barcode);
    if (l) productByGtin.set(gtin, first(l, productByGtin.get(gtin)));
  }
  const byAlias = new Map<string, FoldProduct>();
  for (const a of input.aliases ?? []) {
    const l = live(a.productId);
    const gtin = agreedGtin(a.barcode);
    if (l && !productByGtin.has(gtin)) byAlias.set(gtin, first(l, byAlias.get(gtin)));
  }
  for (const [gtin, p] of byAlias) productByGtin.set(gtin, p);

  const plan: FoldPlan = { folds: [], shells: [], skipped: { severalGtins: 0, noTarget: 0, conflict: 0, crowded: 0, size: 0, verdict: 0 } };
  for (const m of input.mappings) {
    const key = itemKey(m.chain, m.code);
    const gtins = gtinsOf.get(key);
    if (!gtins) continue;
    // Several GTINs are fine when they all name ONE Product (aliases).
    const targets = new Map<string, FoldProduct>();
    let unresolved = 0;
    for (const g of gtins) {
      const t = productByGtin.get(g);
      if (t) targets.set(t.id, t);
      else unresolved++;
    }
    if (gtins.size > 1 && (targets.size > 1 || unresolved > 0)) { plan.skipped.severalGtins++; continue; }
    const target = [...targets.values()][0];
    if (!target) { plan.skipped.noTarget++; continue; }
    const gtin = target.barcode && gtins.has(agreedGtin(target.barcode)) ? target.barcode : [...gtins][0];
    const current = productsById.get(m.productId);
    // At home: on that Product, or on the other record with the same number.
    if (target.id === m.productId || (current?.barcode && !current.mergedIntoId && gtins.has(agreedGtin(current.barcode)))) continue;
    // Its record already carries ANOTHER universal GTIN: one of the two is
    // wrong (a name match, or a multipack/unit barcode) — left for a person,
    // UNLESS the item only sits there by an old name guess (match cache) and
    // its own proven barcode names a Product its own wording agrees with: all
    // 838 such items on 2026-12-07 were cache matches, most onto another
    // flavour or size (Evlogia «Ροδάκινο» on «Βερίκοκο», Coffee Island 84g on
    // 170g, Alpro vanilla on chocolate). A barcode beats a name guess.
    let corrected = false;
    if (current?.barcode && isUniversalGtin(current.barcode)) {
      const guess = m.via === 'cache' || input.untied?.has(key);
      if (!(guess && m.itemName && input.provenItems?.has(key) && wordingFits(m.itemName, target.name))) {
        plan.skipped.conflict++;
        continue;
      }
      corrected = true;
    }
    // A barcode on several of one store's items is a generic code, not proof.
    if ([...gtins].some((g) => (perGtinStore.get(`${g}|${m.chain}`) ?? 0) > MAX_ITEMS_PER_BARCODE_PER_STORE)) { plan.skipped.crowded++; continue; }
    const name = m.itemName || current?.name || '';
    // The store's own barcode proves the item: its label may weigh the tin drained.
    if (!(input.provenItems?.has(key) ? sameProvenPack : sameSize)(name, target.name)) { plan.skipped.size++; continue; }
    const judged = input.differentWith.get(key);
    if (judged && [...(itemsOn.get(target.id) ?? [])].some((k) => judged.has(k))) { plan.skipped.verdict++; continue; }
    plan.folds.push({ chain: m.chain, code: m.code, from: m.productId, to: target.id, gtin, name, targetName: target.name, ...(corrected ? { corrected } : {}) });
  }

  // A record left with no store item at all is hidden and points at the
  // Product most of its items moved to (its other rows — offers, price
  // history — follow there).
  const leaving = new Map<string, Map<string, number>>();
  for (const f of plan.folds) {
    const to = leaving.get(f.from) ?? new Map<string, number>();
    to.set(f.to, (to.get(f.to) ?? 0) + 1);
    leaving.set(f.from, to);
  }
  for (const [id, to] of leaving) {
    const moved = [...to.values()].reduce((a, b) => a + b, 0);
    if (moved < (mappingsOn.get(id) ?? 0)) continue;
    // A record with a universal GTIN of its own is another product (an item
    // left it only because a name guess was corrected): never hidden inside
    // the target, or its GTIN would lead there.
    const own = productsById.get(id)?.barcode;
    if (own && isUniversalGtin(own)) continue;
    const into = [...to.entries()].sort((a, b) => b[1] - a[1])[0][0];
    plan.shells.push({ id, into });
  }
  return plan;
}

// The name the GTIN Product shows when no offer names it (lib/api/product-row).
// Γαλαξίας's catalog writes in capitals («ΜΙΝΕΡΒΑ ΗΛΙΕΛΑΙΟ 1L»); when items
// written normally («Μινέρβα Ηλιέλαιο 1lt.») move onto such a record, the
// record takes one of theirs — AB's and My Market's wording first, Μασούτης'
// last (its names carry label words like «ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ» and a trailing dot).
// Only a wording that states the same size and keeps the brand (the record's
// brand, else its first word, Greek or Latin spelling: «ΑΜΙΤΑ» = «Amita»);
// the first pass took «Σοκολάτα Γάλακτος Φράουλα 100gr» for «ΠΑΥΛΙΔΗΣ …» and a
// 300g wording for a 105g croissant (12-06). Callers pass barcode-proven
// items only. null = keep the current name: capitals with the brand beat a
// tidy name without it.
const NAME_ORDER = ['ab', 'mymarket', 'sklavenitis', 'bazaar', 'masoutis'];
const shouting = (s: string) => /\p{L}/u.test(s) && !/\p{Ll}/u.test(s);
const wordsOf = (s: string) => foldText(s).split(/[^\p{L}\d]+/u).filter((w) => w.length >= 2);
const soundsOf = (w: string) => (/^[α-ω]+$/.test(w) ? [greekSoundKey(w)] : /^[a-z]+$/.test(w) ? latinSoundKeys(w) : [w]);
export function mentionsWord(text: string, word: string): boolean {
  const b = wordsOf(word)[0];
  if (!b) return true;
  const sounds = new Set(soundsOf(b));
  // phoneticKey also mends a word typed in mixed alphabets (Σκλαβενίτης'
  // «SANΟΛΑ» with Greek Ο, Λ, Α = «SANOLA»).
  const pb = phoneticKey(b);
  return wordsOf(text).some((w) => w === b
    || (Math.min(w.length, b.length) >= 3 && (w.startsWith(b) || b.startsWith(w)))
    || soundsOf(w).some((k) => sounds.has(k))
    || phoneticKey(w) === pb);
}
export function betterName(current: string, candidates: { chain: string; name: string }[], brand?: string | null): string | null {
  if (!shouting(current)) return null;
  const keep = brand?.trim() || current;
  const rank = (c: string) => { const i = NAME_ORDER.indexOf(c); return i < 0 ? NAME_ORDER.length : i; };
  const pick = candidates
    .filter((c) => c.name && !shouting(c.name) && (c.name.match(/\p{L}/gu) ?? []).length >= 3
      && sameSize(current, c.name) && mentionsWord(c.name, keep))
    .sort((a, b) => rank(a.chain) - rank(b.chain))[0];
  return pick ? pick.name.trim().replace(/\.$/, '') : null;
}
