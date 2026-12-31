// «Όλα τα προϊόντα» v2 on the phone (owner 2026-12-16): the server sends every
// product of a search or a branch once (GET /api/v1/products?v=2,
// lib/product-list on the server); the chips narrow, count and sort here, so a
// tap never waits for the network. Pure: tested in product-list-view.test.ts.
import type { ListFacet, ListPrice, ListProduct } from '@shared/product-list';
import { unitPrice, type UnitPrice } from '@shared/pack-info';

export type ListSort = 'relevance' | 'unit' | 'cheapest' | 'discount';

export type ListFilters = {
  kind: string | null;
  brand: string | null;
  /** «Σε προσφορά»: only offer prices count, so every card shows its offer */
  onOffer: boolean;
  /** «Στα καταστήματά μου»: only these stores' prices; null = every store */
  chains: string[] | null;
  /** «Αναζήτηση εδώ» (owner 2026-12-16): words typed over a shelf; see textMatcher */
  text?: string;
};

export type CountedFacet = ListFacet & { count: number };

export type ListView = {
  /** what the cards show, in order (prices cheapest first, only the ones in scope) */
  products: ListProduct[];
  /** «Τι είδους;» with counts over the offer/store scope, server order; empty = no row */
  kinds: CountedFacet[];
  /** brands of the chosen kind, biggest first; empty = no row */
  brands: CountedFacet[];
  /** the unit «Φθηνότερο ανά …» compares: the commonest one in the list */
  unit: UnitPrice['per'] | null;
};

/** The discount of a price shown on a card (offers only). */
export const pctOf = (x: ListPrice): number =>
  x.offer ? (x.pct ?? (x.was && x.was > x.price ? Math.round((1 - x.price / x.was) * 100) : 0)) : 0;

/** €/κιλό, €/λίτρο … of the price a card shows. */
export const unitOf = (p: ListProduct): UnitPrice | null =>
  p.prices[0] ? unitPrice(p.size ? `${p.name} ${p.size}` : p.name, p.prices[0].price) : null;

/** Each product with only the prices the filters allow; products left with none drop out. */
export function scopeProducts(products: ListProduct[], f: Pick<ListFilters, 'onOffer' | 'chains'>): ListProduct[] {
  if (!f.onOffer && !f.chains) return products;
  const out: ListProduct[] = [];
  for (const p of products) {
    const prices = p.prices.filter((x) => (!f.onOffer || x.offer) && (!f.chains || f.chains.includes(x.chain)));
    if (prices.length > 0) out.push(prices.length === p.prices.length ? p : { ...p, prices });
  }
  return out;
}

const countFacets = (products: ListProduct[], facets: ListFacet[], pick: (p: ListProduct) => string | null, keep: string | null): CountedFacet[] => {
  const n = new Map<string, number>();
  for (const p of products) {
    const k = pick(p);
    if (k) n.set(k, (n.get(k) ?? 0) + 1);
  }
  // A chosen chip stays even when the other filters leave none of it, so it can be turned off.
  return facets.filter((f) => (n.get(f.key) ?? 0) > 0 || f.key === keep).map((f) => ({ ...f, count: n.get(f.key) ?? 0 }));
};

/**
 * The list under the chips. Kinds are counted over the offer/store scope (the
 * whole of what is on sale); brands over the chosen kind. Sorting: the
 * server's order («Πιο σχετικά»), the shown price, the best discount, or the
 * price per unit — products in the commonest unit first, the rest after.
 */
export function viewList(all: ListProduct[], types: ListFacet[], brandFacets: ListFacet[], f: ListFilters, sort: ListSort): ListView {
  const match = textMatcher(f.text ?? '', brandFacets);
  const scoped = match ? scopeProducts(all, f).filter(match) : scopeProducts(all, f);
  const kinds = types.length >= 2 ? countFacets(scoped, types, (p) => p.type, f.kind) : [];
  const ofKind = f.kind ? scoped.filter((p) => p.type === f.kind) : scoped;
  const brandsAll = countFacets(ofKind, brandFacets, (p) => p.brand, f.brand).sort((a, b) => b.count - a.count);
  const brands = brandsAll.length >= 2 || f.brand ? brandsAll : [];
  const shown = f.brand ? ofKind.filter((p) => p.brand === f.brand) : ofKind;

  const units = new Map<ListProduct, UnitPrice | null>();
  const per = new Map<string, number>();
  for (const p of shown) {
    const u = unitOf(p);
    units.set(p, u);
    if (u) per.set(u.per, (per.get(u.per) ?? 0) + 1);
  }
  const unit = ([...per.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) as UnitPrice['per'] | null;

  const order = new Map(shown.map((p, i) => [p, i]));
  const byOrder = (a: ListProduct, b: ListProduct) => order.get(a)! - order.get(b)!;
  const best = (p: ListProduct) => Math.max(0, ...p.prices.map(pctOf));
  const products = [...shown];
  if (sort === 'cheapest') products.sort((a, b) => a.prices[0].price - b.prices[0].price || byOrder(a, b));
  if (sort === 'discount') products.sort((a, b) => best(b) - best(a) || a.prices[0].price - b.prices[0].price || byOrder(a, b));
  if (sort === 'unit') {
    const rank = (p: ListProduct) => { const u = units.get(p); return !u ? 2 : u.per === unit ? 0 : 1; };
    products.sort((a, b) => rank(a) - rank(b)
      || (units.get(a)?.per ?? '').localeCompare(units.get(b)?.per ?? '')
      || (units.get(a)?.value ?? 0) - (units.get(b)?.value ?? 0)
      || byOrder(a, b));
  }
  return { products, kinds, brands, unit };
}

/**
 * «Αναζήτηση εδώ» over a loaded shelf, instant (no network): every typed word
 * must begin a word of the name or the brand, accents and case aside, any
 * ending («γάλακτος» finds «Γάλα», «καφέ» finds «Καφές»).
 * Null when nothing is typed.
 */
export function textMatcher(text: string, brandFacets: ListFacet[] = []): ((p: ListProduct) => boolean) | null {
  const stems = text.split(/\s+/).map(foldWord).filter(Boolean)
    .map((w) => (w.length >= 5 ? w.slice(0, Math.max(3, w.length - 2)) : w));
  if (stems.length === 0) return null;
  const brandLabel = new Map(brandFacets.map((b) => [b.key, b.label]));
  return (p) => {
    const words = `${p.name} ${p.brand ? brandLabel.get(p.brand) ?? p.brand : ''}`.split(/[\s\-/&,.()]+/).map(foldWord).filter(Boolean);
    return stems.every((st) => words.some((w) => w.startsWith(st)));
  };
}

/** The «+» puts the price the card shows in the list: an offer by its id, else the store item. */
export function listTarget(p: ListProduct): { kind: 'offer'; price: ListPrice } | { kind: 'shelf'; price: ListPrice } | null {
  const x = p.prices[0];
  if (!x) return null;
  if (x.offer && x.offerId) return { kind: 'offer', price: x };
  return x.code ? { kind: 'shelf', price: x } : null;
}

/** Where a tap goes (and what the heart follows): the shown store's item, else another store's, else the offer. */
export function openTarget(p: ListProduct): { chain: string; code: string } | { offerId: string } | null {
  const at = p.prices[0]?.code ? p.prices[0] : p.prices.find((x) => x.code);
  if (at?.code) return { chain: at.chain, code: at.code };
  const offer = p.prices.find((x) => x.offerId);
  return offer?.offerId ? { offerId: offer.offerId } : null;
}

const foldWord = (w: string) => w.toLocaleLowerCase('el').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]/gu, '');
// A pack size at the end of a name («… 500g», «2x250gr», «126,4gr»): the card shows the size on its own line.
const SIZE_END = /\s*[,(]?\s*\d+(?:[.,]\d+)?\s*(?:[xχ×]\s*\d+(?:[.,]\d+)?\s*)?(?:g|gr|grs|γρ|kg|κιλ[όο]?|ml|lt|l|λιτ|λίτρα?)\.?\)?\s*$/iu;

// Words that say what is NOT in it or which make it is: never dropped, however
// many cards share them. Searching «μακαρόνια χωρίς γλουτένη» showed «Barilla
// No.5», the name of the wheat pasta, and «Χωρίς προσθήκη ζάχαρης» became
// «προσθήκη ζάχαρης» (persona test r9, Ελένη, whose son is lactose intolerant).
const TELLS = /^(γλουτεν|gluten|λακτοζ|lacto|freelact|ζαχαρ|sugar|αλκοολ|αλατ|αναλατ|ολικησ|αλεσησ|integrale|βιολογικ|bio|organic|βρεφικ|παιδικ|νηστισιμ|vegan|φυτικ|light|zero|free|ντεκαφ|decaf|κατσικ|προβει|αμυγδαλ|βρωμησ|σογιασ)/;
const WITHOUT = /^([χx]ωρισ|ανευ|without|no|non|0)$/;

/** Which words of a name may never be left out: TELLS, and what follows a «χωρίς» (with it). */
function telling(words: string[]): Set<number> {
  const keep = new Set<number>();
  words.forEach((w, i) => {
    const f = foldWord(w);
    if (TELLS.test(f)) keep.add(i);
    if (!WITHOUT.test(f)) return;
    // «Χωρίς προσθήκη ζάχαρης», «Χωρίς Ζάχαρη & Γλουτένη»
    for (let j = i; j < Math.min(words.length, i + 5); j++) keep.add(j);
  });
  return keep;
}

/**
 * The name on a small card. Three across a line holds about one word, so
 * «JACOBS / Καφές / Φίλτρου …» five times over hid the only words that tell
 * them apart («Καραμέλα», «Βανίλια»). Dropped here, never the first word: the
 * word that was searched for (any ending: «καφές» drops «Καφές», «Καφέ»), the
 * words most of the list shares (`common`: «Πλυντηρίου Ρούχων» on every
 * detergent), and the size at the end, which the card shows under the name.
 * Never dropped: what it does not contain, or which make it is (`telling`).
 * The full name is read out and shown on the product's page.
 */
export function shortName(name: string, size: string | null, searched: string | null | undefined, common?: ReadonlySet<string>): string {
  let out = name.replace(/\s+/g, ' ').trim();
  if (size) {
    const cut = out.replace(SIZE_END, '').trim();
    if (cut.split(' ').length >= 2) out = cut;
  }
  const stems = (searched ?? '').split(/\s+/).map(foldWord).filter((w) => w.length >= 4)
    .map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (stems.length === 0 && !common?.size) return out;
  const words = out.split(' ');
  const told = telling(words);
  const kept = words.filter((w, i) => {
    if (i === 0 || told.has(i)) return true;
    const f = foldWord(w);
    return !common?.has(f) && !stems.some((st) => f.startsWith(st) && f.length <= st.length + 3);
  });
  return kept.length >= 2 ? kept.join(' ') : out;
}

/** Words (folded) in at least half of the names, besides each name's first: they tell no card apart. */
export function commonWords(products: { name: string }[]): Set<string> {
  const n = new Map<string, number>();
  for (const p of products) {
    const seen = new Set(p.name.trim().split(/\s+/).slice(1).map(foldWord).filter((w) => w.length >= 4 && !/\d/.test(w)));
    for (const w of seen) n.set(w, (n.get(w) ?? 0) + 1);
  }
  const min = Math.max(3, products.length / 2);
  return new Set([...n].filter(([, c]) => c >= min).map(([w]) => w));
}

/** The pack size written at the end of a name («… 92,8gr»), for a product with none on file. */
export function trailingSize(name: string): string | null {
  const m = name.trim().match(SIZE_END);
  const size = m ? m[0].replace(/^[\s,(]+|[\s)]+$/g, '') : '';
  return size && name.trim().length - m![0].length >= 3 ? size : null;
}
