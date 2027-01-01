// The order of every list nobody sorted: «Προσφορές», the home rows, «Για σένα»
// for someone new. One number per offer, highest first.
//
// Rewritten 2027-01-01 (owner: «so it knows what people want»). Three questions,
// in the order a shopper asks them:
//   1. Do people buy this at all, and how often?  lib/demand, by the product's shelf.
//   2. Do they know it?  Sold by many stores, or a name everybody knows.
//   3. Is it a good price?  What our own price history and the other stores' prices
//      prove, not the word «προσφορά»: of 1,500 shoppers asked by ΙΕΛΚΑ (2/2025)
//      only 19 % want offers more than plainly low prices. So also: is it cheap per
//      kilo, beside everything else on its shelf?  lib/unit-rank.
// Then `spreadScores` mixes the list: a tenth packet of pasta says less than the
// first litre of oil, and no store fills the screen because it prints more labels.
//
// Before, words in the name decided (on 2027-01-01, of the 70 top offers 25 were
// nappies and the second was a body lotion, «Γαλάκτωμα», read as milk).
//
// Pure and strip-safe (no enums): both the server actions and the .mjs scripts
// load this file. The nightly recompute is the authority; a score written by an
// importer is an estimate that lasts until then.

import { demandOf, plain, shelfKey, STAPLE_DEMAND, type Shelf } from './demand.ts';
import { familyKey } from './deal-family.ts';
import { isSoldOutOnline } from './sticker.ts';

export type HotInput = {
  productName?: string | null;
  description?: string | null;
  /** The product's shelf (products.browse_*). Without one, `category` stands in. */
  shelf?: Shelf | null;
  /** Department (lib/categories DEPARTMENTS). */
  category?: string | null;
  /** The saving the card prints (lib/displayed-saving). */
  saving?: { percent: number; euros: number } | null;
  createdAt?: Date | string | null;
  /** How many of the stores we follow sell this product. */
  stores?: number | null;
  /** How many different shoppers opened it lately (the nightly recompute counts them). */
  clicks?: number | null;
  /** How many put it on their list: stronger than opening it. */
  listAdds?: number | null;
  /** Discount.priceVerdict: today's price against the product's own history. */
  priceVerdict?: string | null;
  /** Discount.isCheapestInCluster / comparisonCount: against the other stores. */
  cheapestInCluster?: boolean | null;
  comparisonCount?: number | null;
  /** Its place among its own kind by price per kilo, litre, piece: 0 cheapest, 1 dearest (lib/unit-rank). */
  unitRank?: number | null;
  /** Keeps equal offers in one steady order (the discount id). */
  jitterKey?: string | null;
  /** For what sells by season; today when missing. */
  now?: Date;
};

const DEMAND_WEIGHT = 1.6; // demand 0–10 → 0–16 points: the biggest single voice

// Names every home knows. +2, once, however many of them one name holds.
const KNOWN_BRAND = 2;
const BRAND_TERMS: string[] = [
  'coca', 'pepsi', 'amita', 'lacta', 'ιον ', 'παυλιδ', 'nestle', 'nescafe', 'jacobs', 'λουμιδ', 'bravo', 'lavazza',
  'φαγε', 'total', 'δελτα', 'μεβγαλ', 'ολυμπος', 'νουνου', 'nounou', 'noynoy', 'δωδων', 'κρι κρι', 'βλαχα', 'παπαδοπουλ', 'καραμολεγκ', 'misko', 'μελισσα', 'melissa',
  'barilla', 'μακβελ', 'agrino', 'knorr', 'hellmann', 'heinz', 'pummaro', 'κυκνος', 'kyknos', 'ariel', 'skip', 'dixan', 'persil', 'lenor', 'soupline',
  'fairy', 'ajax', 'klinex', 'softex', 'zewa', 'pampers', 'babylino', 'always', 'colgate', 'aim ', 'gillette', 'nivea', 'dove', 'palmolive',
  'pantene', 'αλτις', 'μινερβα', 'amstel', 'αμστελ', 'μυθος', 'heineken', 'rio mare', 'μπαρμπα σταθης', 'υφαντης', 'ifantis', 'creta farms', 'νικας', 'μιμικος', 'πινδος',
];
// Shelves where the store's own piece has no maker to recognise, and stores whose
// products no one else can sell: «sold in one store» says nothing against them.
const UNBRANDED = /^(fresh|meat|cheese|dairy\/eggs|bakery\/bread)/;
const ONE_STORE = 1.5;

function known(name: string, shelf: string | null, stores: number): number {
  const many = Math.min(4, Math.max(0, stores - 1) * 0.7);
  const fair = shelf && UNBRANDED.test(shelf) ? ONE_STORE : 0;
  return Math.max(many, fair) + (BRAND_TERMS.some((t) => name.includes(t)) ? KNOWN_BRAND : 0);
}

// How good the price is, proven: 0 up to about 20.
export const CHEAPEST_BOOST = 5;
const DEARER_ELSEWHERE = -2; // another store has the same product cheaper today
// Against its own history (lib/price-verdict). «usual»: on the offer page at the
// price it always has.
const VERDICT: Record<string, number> = { lowest: 5, good: 3, fair: 0, meh: -2, high: -6, usual: -6 };

/** «1+1» is half price and «2+1» a third off, even when the card prints no percent. */
function giftPercent(text: string): number {
  if (/(^|\D)1\s*\+\s*1(\D|$)/.test(text)) return 45;
  if (/(^|\D)2\s*\+\s*1(\D|$)|3 για 2|3 στην τιμη/.test(text)) return 30;
  return 0;
}

function dealQuality(o: HotInput, text: string): number {
  const percent = Math.min(50, Math.max(o.saving?.percent ?? 0, giftPercent(text)));
  const euros = Math.min(3, Math.log2(1 + Math.max(0, o.saving?.euros ?? 0)));
  const others = o.cheapestInCluster ? CHEAPEST_BOOST : (o.comparisonCount ?? 0) > 0 ? DEARER_ELSEWHERE : 0;
  return percent * 0.14 + euros + (VERDICT[o.priceVerdict ?? ''] ?? 0) + others;
}

// Cheap or dear per kilo for what it is: +3,5 to −3,5.
const UNIT_WEIGHT = 7;
const unitValue = (rank: number | null | undefined) => (rank == null ? 0 : (0.5 - rank) * UNIT_WEIGHT);

/** Half off chewing gum is not the news that half off olive oil is. */
const dealWeight = (demand: number) => 0.4 + 0.06 * demand;

// Small freshness nudge: +1,5 on day 0, gone after about 10 days.
function recency(createdAt: Date | string | null | undefined, now: Date): number {
  if (!createdAt) return 0;
  const days = (now.getTime() - new Date(createdAt).getTime()) / 86_400_000;
  return Math.max(0, 1.5 - Math.max(0, days) * 0.15);
}

// One shopper says nothing (owner 2026-12-14: «NOT from one click that could be a
// mistake»: on 2027-01-01 one tap and one list add had a bread on top of 18,259
// offers). Two begin to, and each doubling counts the same, so nothing runs away.
const popularity = (shoppers: number, listed: number) => Math.log2(Math.max(shoppers, 1)) * 7 + Math.log2(Math.max(listed, 1)) * 10;

// Sold out in the store's e-shop (lib/sticker): the shops may have run out too, so
// it leads no list.
const SOLD_OUT_PENALTY = 14;

// A steady shuffle of equals, [0, 1).
function stableJitter(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (Math.abs(h) % 100) / 100;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const demandIn = (o: HotInput) => demandOf({ name: o.productName, shelf: o.shelf, category: o.category, month: (o.now ?? new Date()).getMonth() + 1 });

/** One offer on its own, before the list is mixed (spreadScores). */
export function computeHotScore(o: HotInput): number {
  const now = o.now ?? new Date();
  const name = plain(o.productName);
  const demand = demandIn(o);
  return round2(
    demand * DEMAND_WEIGHT +
    known(name, shelfKey(o.shelf), o.stores ?? 1) +
    dealQuality(o, `${name} ${plain(o.description)}`) * dealWeight(demand) +
    unitValue(o.unitRank) +
    popularity(o.clicks ?? 0, o.listAdds ?? 0) +
    recency(o.createdAt, now) -
    (isSoldOutOnline(o.description) ? SOLD_OUT_PENALTY : 0) +
    (o.jitterKey ? stableJitter(o.jitterKey) : 0),
  );
}

// ── Mixing ──────────────────────────────────────────────────────────────────
// Every offer loses points for what stands above it in the same shelf, brand,
// product and store: nothing for the first, a little for the second, and ever
// less for each one more (a logarithm). The stored score already carries the
// variety, so plain `ORDER BY hot_score` gives a mixed first page, and inside one
// shelf, one brand or one store the order stays what the offers themselves earned.
export type Spreadable = { id: string; score: number; store: string | null; shelf: string | null; product: string | null; name: string | null; price?: number | null };

// `twin`: one softener in four scents at one price is one offer to the shopper
// («το ίδιο πράγμα ξανά και ξανά», all sixteen shoppers asked on 2027-01-01).
const W = { product: 7, twin: 9, shelf: 4.5, storeShelf: 2.5, brand: 1.8, store: 4.5 };
const STORE_ROOM = 5; // the first few of a store cost little
// Some stores give us less to prove a price with (Lidl's own products are sold
// nowhere else; Market In and Γαλαξίας print no old price), and their best offers
// would start lower for that alone: half of the gap between the stores' best 20 is
// given back.
const BEST = 20;
const LEVEL = 0.5;

function storeLevel(order: Spreadable[]): Map<string, number> {
  const best = new Map<string, number[]>();
  for (const r of order) {
    const own = best.get(r.store ?? '') ?? [];
    if (own.length < BEST) best.set(r.store ?? '', [...own, r.score]);
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const means = new Map([...best].map(([s, a]) => [s, mean(a)]));
  const all = means.size ? mean([...means.values()]) : 0;
  return new Map([...means].map(([s, m]) => [s, (all - m) * LEVEL]));
}

// The stored number stays above zero and about as large as it always was (search
// adds a tenth of it to a match): the order is untouched, the long tail is pressed.
const SCALE = 20;
const press = (x: number) => Math.round(SCALE * Math.log2(1 + 2 ** (x / SCALE)) * 1000) / 1000;

export function spreadScores(rows: Spreadable[]): Map<string, number> {
  const order = [...rows].sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const level = storeLevel(order);
  const seen = new Map<string, number>();
  const rank = (key: string) => { const n = seen.get(key) ?? 0; seen.set(key, n + 1); return n; };
  const out = new Map<string, number>();
  for (const r of order) {
    const brand = familyKey(r.name);
    const cost =
      W.product * Math.log2(1 + Math.max(r.product ? rank(`p|${r.product}`) : 0, r.name ? rank(`n|${plain(r.name)}`) : 0)) +
      (r.shelf ? W.shelf * Math.log2(1 + rank(`s|${r.shelf}`)) + W.storeShelf * Math.log2(1 + rank(`c|${r.store}|${r.shelf}`)) : 0) +
      (brand ? W.brand * Math.log2(1 + rank(`b|${brand}`)) : 0) +
      (brand && r.price ? W.twin * Math.log2(1 + rank(`t|${r.store}|${r.shelf}|${brand}|${r.price}`)) : 0) +
      W.store * Math.log2(1 + rank(`o|${r.store}`) / STORE_ROOM);
    out.set(r.id, press(r.score + (level.get(r.store ?? '') ?? 0) - cost));
  }
  return out;
}

// What mixing takes off most offers (measured on 18,259: a quarter lose less than 74).
const TYPICAL_COST = 65;

/** What an importer writes for an offer that was not on sale a moment ago: a place in
 *  the better half of the list, never on top of it, until the recompute. */
export const estimateHotScore = (o: HotInput): number => press(computeHotScore(o) - TYPICAL_COST);

/** A basic of the weekly shop: milk, meat, oil, coffee, bread, detergent, toilet
 *  paper. The home's first rows keep to these (owner 2026-12-10: «τα πιο χοτ
 *  προϊόντα που αγοράζονται παραπάνω»). */
export const isStaple = (o: Pick<HotInput, 'productName' | 'shelf' | 'category' | 'now'>): boolean => demandIn(o) >= STAPLE_DEMAND;
