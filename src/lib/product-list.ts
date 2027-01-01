// The app's «Όλα τα προϊόντα» list, v2 (owner 2026-12-16: «make it easier for
// people to find their product … filter, like instant coffee, maybe espresso,
// maybe Greek coffee … and the brand»). One answer holds every product of a
// search or a browse branch (up to LIST_CAP), each with the price at every
// store we can show today, its kind («Τι είδους;») and its brand, so the phone
// narrows, counts and sorts without asking again. Pure + strip-safe: used by
// actions/get-product-list and by vitest; the types are the API contract
// (mobile imports them through @shared).

export const LIST_CAP = 800;

/** One store's price today: its live offer, else its regular shelf price. */
export type ListPrice = {
  chain: string;
  price: number;
  offer: boolean;
  /** offer only: the store's printed old price and discount */
  was: number | null;
  pct: number | null;
  offerId: string | null;
  /** offer only: last day (ISO) */
  until: string | null;
  /** the store's item code: the card opens /item/<chain>/<code> */
  code: string | null;
};

export type ListProduct = {
  id: string;
  name: string;
  size: string | null;
  image: string | null;
  /** key into `brands`, or null */
  brand: string | null;
  /** key into `types`, or null (only under «Όλα») */
  type: string | null;
  /** cheapest first; never empty */
  prices: ListPrice[];
};

export type ListFacet = { key: string; label: string };

export type ProductListResponse = {
  query: string;
  /** products found (before the cap) */
  total: number;
  products: ListProduct[];
  /** «Τι είδους;» in order; the phone counts them over what it shows */
  types: ListFacet[];
  /** biggest first */
  brands: ListFacet[];
  /** no product has all the words typed; these were looked for instead (2027-01-01) */
  searchedAs?: string;
};

// Greek capitals that look like Latin ones: «ΝΟΥΝΟΥ» and «NOYNOY» are one brand.
const LOOKALIKE: Record<string, string> = {
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
};
const fold = (raw: string) => [...raw
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/['’‘΄`´]/g, '')
  .toUpperCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()
  .replace(/\s+/g, ' ')].map((ch) => LOOKALIKE[ch] ?? ch).join('');
const NOT_A_BRAND = new Set(['NO BRAND', 'NOBRAND', 'ΧΩΡΙΣ ΜΑΡΚΑ', 'ΓΕΝΙΚΗ', 'ΓΕΝΙΚΟ'].map(fold));
// «MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ» (= own label) is Mr Grand.
const PRIVATE_LABEL = ` ${fold('ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ')}`;

/**
 * One spelling per brand: no accents, apostrophes or punctuation, capitals,
 * Greek letters that look Latin written as Latin. «L΄OR», «L'OR» and «LOR» are
 * one key; so are «ΟΛΥΜΠΟΣ» and «Ολυμπος». null for «NO BRAND» and empty.
 */
export function brandKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let key = fold(raw);
  if (key.endsWith(PRIVATE_LABEL)) key = key.slice(0, -PRIVATE_LABEL.length);
  return key && !NOT_A_BRAND.has(key) ? key : null;
}

const hasLower = (s: string) => s !== s.toUpperCase();
const APOSTROPHE = /['’‘΄`´]/g;
// What a spelling keeps that the key drops: apostrophes, and accents when it has small letters.
const detail = (s: string) => (s.match(APOSTROPHE)?.length ?? 0)
  + (hasLower(s) ? s.normalize('NFD').length - s.normalize('NFC').length : 0);
// «L΄OR» (Greek tonos for an apostrophe) is shown «L’OR»; «… ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ» dropped.
export const tidyLabel = (s: string) => s.trim().replace(/\s+/g, ' ').replace(APOSTROPHE, '’').replace(/\s+ιδιωτικη\s+ετικετα$/i, '').replace(/\s+ΙΔΙΩΤΙΚΗ\s+ΕΤΙΚΕΤΑ$/, '');

/**
 * A name without the stores' own bookkeeping in front: «NO BRAND Bond London Dry Τζιν»,
 * «MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ MrGrand Fish Sticks» (132 products, persona test r9).
 */
export function withoutMakerNote(name: string): string {
  const bare = name.replace(/^\s*no\s?brand\s+(?=\S)/i, '');
  const m = bare.match(/^\s*(\S.*?)\s+ΙΔΙΩΤΙΚΗ\s+ΕΤΙΚΕΤΑ\s+(\S.*)$/i);
  if (!m) return bare;
  const squash = (s: string) => fold(s).replace(/ /g, '');
  return squash(m[2]).startsWith(squash(m[1])) ? m[2] : `${m[1]} ${m[2]}`;
}

/**
 * Brands for a list: each product's brand key (merged: «STARBUCKS ΚΑΦΕΔΕΣ» is
 * Starbucks, «MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ» is Mr Grand, when the short one is in
 * the list too), a product with no brand on file takes one from the first
 * words of its name when they are a brand of this list («Jacobs Καφές …»), and
 * one label per brand — a spelling with small letters when the stores use one
 * («Λουμίδης», not «ΛΟΥΜΙΔΗΣ»; Greek capitals lose their accents).
 */
export function assignBrands(items: { name: string; brand: string | null }[]): { keys: (string | null)[]; brands: ListFacet[] } {
  // «COFFEE WAY» and «Coffeeway», «MR GRAND» and «MRGRAND» are one brand: the most used spacing wins.
  const squash = (k: string) => k.replace(/ /g, '');
  const uses = new Map<string, number>();
  for (const it of items) { const k = brandKey(it.brand); if (k) uses.set(k, (uses.get(k) ?? 0) + 1); }
  const canon = new Map<string, string>();
  for (const [k, n] of uses) { const c = canon.get(squash(k)); if (!c || n > uses.get(c)!) canon.set(squash(k), k); }
  const same = (a: string | null, b: string) => !!a && squash(a) === squash(b);
  const raw = items.map((it) => { const k = brandKey(it.brand); return k ? canon.get(squash(k))! : null; });
  const known = new Set(raw.filter((k): k is string => !!k));
  // The shortest brand of this list that the key starts with (whole words), else itself.
  const shortest = new Map<string, string>();
  for (const k of known) {
    let best = k;
    for (const other of known) if (other.length < best.length && k.startsWith(`${other} `)) best = other;
    shortest.set(k, best);
  }
  const fromName = (name: string): string | null => {
    const words = (brandKey(name) ?? '').split(' ');
    for (let n = Math.min(3, words.length); n >= 1; n--) {
      const k = words.slice(0, n).join(' ');
      const c = canon.get(squash(k));
      if (c && known.has(c)) return shortest.get(c) ?? c;
    }
    return null;
  };
  const keys = items.map((it, i) => (raw[i] ? shortest.get(raw[i]!) ?? raw[i] : fromName(it.name)));

  // Labels: a spelling with small letters first, then the one that keeps
  // apostrophes and accents, then the most used. The brand as written at the
  // start of product names counts too («JACOBS» on file, «Jacobs Καφές …» on
  // the pack → «Jacobs»).
  const spell = new Map<string, Map<string, number>>();
  const note = (k: string, label: string) => {
    const m = spell.get(k) ?? new Map<string, number>();
    m.set(label, (m.get(label) ?? 0) + 1);
    spell.set(k, m);
  };
  items.forEach((it, i) => {
    const k = keys[i];
    if (!k) return;
    if (it.brand && same(brandKey(it.brand), k)) note(k, tidyLabel(it.brand));
    const n = k.split(' ').length;
    const head = it.name.trim().split(/\s+/).slice(0, n).join(' ');
    if (hasLower(head) && same(brandKey(head), k)) note(k, tidyLabel(head));
  });
  const count = new Map<string, number>();
  for (const k of keys) if (k) count.set(k, (count.get(k) ?? 0) + 1);
  const brands = [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'el'))
    .map(([key]) => {
      const options = [...(spell.get(key) ?? new Map<string, number>()).entries()]
        .sort((a, b) => Number(hasLower(b[0])) - Number(hasLower(a[0])) || detail(b[0]) - detail(a[0]) || b[1] - a[1]);
      return { key, label: options[0]?.[0] ?? key };
    });
  return { keys, brands };
}

export type OfferIn = {
  productId: string;
  chain: string;
  price: number;
  was: number | null;
  pct: number | null;
  offerId: string;
  until: Date | string | null;
  code: string | null;
};
export type ShelfIn = { productId: string; chain: string; price: number; code: string | null };

/**
 * Per product, one price per store, cheapest first: the store's cheapest live
 * offer, else its latest regular price. `codes` («productId#chain» → item
 * code) fills an offer or shelf row that carries no item code.
 */
export function storePrices(offers: OfferIn[], shelf: ShelfIn[], codes: Map<string, string> = new Map()): Map<string, ListPrice[]> {
  const by = new Map<string, Map<string, ListPrice>>();
  const slot = (pid: string) => by.get(pid) ?? by.set(pid, new Map()).get(pid)!;
  for (const s of shelf) {
    if (!(s.price > 0)) continue;
    slot(s.productId).set(s.chain, {
      chain: s.chain, price: s.price, offer: false, was: null, pct: null, offerId: null, until: null,
      code: s.code ?? codes.get(`${s.productId}#${s.chain}`) ?? null,
    });
  }
  for (const o of offers) {
    if (!(o.price > 0)) continue;
    const m = slot(o.productId);
    const cur = m.get(o.chain);
    if (cur?.offer && cur.price <= o.price) continue;
    const pct = o.pct ?? (o.was && o.was > o.price ? Math.round((1 - o.price / o.was) * 100) : null);
    m.set(o.chain, {
      chain: o.chain, price: o.price, offer: true, was: o.was && o.was > o.price ? o.was : null, pct: pct && pct > 0 ? pct : null,
      offerId: o.offerId, until: o.until ? new Date(o.until).toISOString() : null,
      code: o.code ?? codes.get(`${o.productId}#${o.chain}`) ?? null,
    });
  }
  const out = new Map<string, ListPrice[]>();
  for (const [pid, m] of by) out.set(pid, [...m.values()].sort((a, b) => a.price - b.price || Number(b.offer) - Number(a.offer)));
  return out;
}

/**
 * The list's own order («Πιο σχετικά»): how well it matches plus how likely it is
 * what people mean (`want`, lib/list-order), then sold in more stores (the coffee
 * everyone buys before a one-store capsule), then on offer, then with a photo, then
 * cheapest. `score` is 0 for a browse branch.
 */
export function orderList<T extends { score: number; want?: number; product: ListProduct }>(rows: T[]): T[] {
  const points = (r: T) => r.score + (r.want ?? 0);
  return [...rows].sort((a, b) =>
    points(b) - points(a)
    || b.product.prices.length - a.product.prices.length
    || Number(b.product.prices.some((p) => p.offer)) - Number(a.product.prices.some((p) => p.offer))
    || Number(!!b.product.image) - Number(!!a.product.image)
    || a.product.prices[0].price - b.product.prices[0].price);
}
