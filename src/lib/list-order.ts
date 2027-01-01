// Which of the products that match equally well a shopper most likely means. For the
// «Όλα τα προϊόντα» list and the catalogue search.
//
// Until 2027-01-01 the match alone decided, and a name that STARTS with the word typed
// scores two points more than «Όλυμπος Γάλα»: «γάλα» opened with a tin of caramelised
// milk and nine more that one store sells, «καφές» with three flavoured ones, «ρύζι»
// with black rice. Nobody saw a comparison without scrolling.
//
// So, besides the match (lib/search-rank):
//   • how many homes buy this kind of thing (lib/demand, by its shelf): plain milk
//     before condensed, Greek coffee before hazelnut;
//   • how many stores sell it: what everyone stocks is what most people buy, and it is
//     where there is something to compare;
//   • whether it is cheap per kilo or litre among its own kind (lib/unit-rank): this
//     lifts the stores' own labels, which only one store can sell.
// Pure and strip-safe.
import { demandOf, shelfKey, type Shelf } from './demand.ts';
import { unitRanks } from './unit-rank.ts';
import type { UnitPrice } from './pack-info.ts';

// One store says nothing; the step from one to three says more than from six to eight.
const STORES = [0, 0, 4, 7, 9, 11, 12, 13, 14];
const DEMAND = 1.5;
const UNIT = 8;
const OFFER = 2;
const NO_PHOTO = 4;
// Nine biscuits of one maker in a row say less than three: each one more of the same
// maker stands a little lower. Among themselves they keep their order.
const AGAIN = 1.5;
const AGAIN_MOST = 9;

// Someone who types «ΦΑΓΕ 2% 1kg» has said what they want, so the more words and
// numbers the less the match may be moved.
const weightOf = (words: number) => (words <= 1 ? 1 : words === 2 ? 0.6 : 0.35);

export type Wantable = {
  id: string;
  name: string;
  shelf: Shelf | null;
  /** stores with a price today */
  stores: number;
  offer: boolean;
  photo: boolean;
  /** what a kilo, a litre, a piece costs at its cheapest store */
  unit: UnitPrice | null;
};

/** What a home buys of this kind, alone: for a list that does not know the stores and the units (the website's catalogue). */
export const homePoints = (name: string, shelf: Shelf | null, words: number, now = new Date()): number =>
  demandOf({ name, shelf, month: now.getMonth() + 1 }) * DEMAND * weightOf(words);

const HOT = 12;
/**
 * The same for the search inside the offers, where the order of the offers
 * (lib/hotness) already knows all of this: an offer's place by it among those
 * found. The score itself is no use here: the first hundredth of the offers holds
 * almost all of it.
 */
export function hotPoints(rows: { id: string; hotScore?: number | null }[], words: number): Map<string, number> {
  const sorted = [...rows].sort((a, b) => (b.hotScore ?? 0) - (a.hotScore ?? 0) || (a.id < b.id ? -1 : 1));
  return new Map(sorted.map((r, i) => [r.id, HOT * weightOf(words) * (1 - i / sorted.length)]));
}

/** The same list with the makers mixed. `sorted`: best first; `maker`: lib/product-list brandKey, or null. */
export function mixMakers<T extends { score: number; want: number }>(sorted: T[], maker: (row: T) => string | null): T[] {
  const seen = new Map<string, number>();
  const placed = sorted.map((r, i) => {
    const m = maker(r);
    const before = m ? seen.get(m) ?? 0 : 0;
    if (m) seen.set(m, before + 1);
    return { r, i, at: r.score + r.want - Math.min(AGAIN_MOST, before * AGAIN) };
  });
  return placed.sort((a, b) => b.at - a.at || a.i - b.i).map((x) => x.r);
}

/**
 * Points per product. `words`: how many words and numbers were typed.
 */
export function wantPoints(items: Wantable[], words: number, now = new Date()): Map<string, number> {
  const ranks = unitRanks(items.map((p) => ({ id: p.id, shelf: shelfKey(p.shelf), unit: p.unit })));
  const weight = weightOf(words);
  const month = now.getMonth() + 1;
  return new Map(items.map((p) => {
    const cheap = ranks.get(p.id);
    const points = demandOf({ name: p.name, shelf: p.shelf, month }) * DEMAND
      + STORES[Math.min(p.stores, STORES.length - 1)]
      + (p.offer ? OFFER : 0)
      + (cheap === undefined ? 0 : (0.5 - cheap) * UNIT)
      - (p.photo ? 0 : NO_PHOTO);
    return [p.id, points * weight];
  }));
}
