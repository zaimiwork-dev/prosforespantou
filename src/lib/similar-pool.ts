// The offers «Παρόμοιες προσφορές» chooses from: each department's hottest and the
// hottest of every shelf in it, plus every lactose-free and plant drink
// (lib/similar-diet). One list for all
// offer pages: until 2026-12-22 every page read 120 whole offers to show 8, and
// search engines open ~3,000 pages a day — the site's largest use of the
// database (345 ms and ~120 KB each).
//
// By the department alone colas stood under a whisky (persona test r9, 2026-12-31):
// of 700 offers 21% had nothing from their own shelf below them. With the shelves
// 0%, 97% of all rows from the same shelf, and names more alike (0.166 → 0.196).
//
// Server-only.
import { loadLiveOffers, type LiveOffer } from '@/lib/live-offers';
import { sharedList } from '@/lib/shared-list';
import { isLactoseFree, isPlantDrink } from '@/lib/similar-diet';

export type SimilarCandidate = Pick<LiveOffer, 'id' | 'productId' | 'supermarket' | 'productName' | 'discountedPrice' | 'hotScore'> & { shelf: string | null };
export type SimilarPool = {
  aisle: Record<string, SimilarCandidate[]>;
  lactoseFree: Record<string, SimilarCandidate[]>;
  plant: SimilarCandidate[];
};

const PER_AISLE = 100;
const PER_SHELF = 20;
/** What the same shelf is worth beside the likeness of two names (0 to 1). */
export const SAME_SHELF = 0.15;
const SPECIAL = 80;

export function poolOf(offers: LiveOffer[]): SimilarPool {
  const pool: SimilarPool = { aisle: {}, lactoseFree: {}, plant: [] };
  const card = (o: LiveOffer): SimilarCandidate => ({ id: o.id, productId: o.productId, supermarket: o.supermarket, productName: o.productName, discountedPrice: o.discountedPrice, hotScore: o.hotScore, shelf: o.browseSub });
  const add = (list: SimilarCandidate[], o: LiveOffer, max: number) => { if (list.length < max) list.push(card(o)); };
  const seen = new Map<string, number>();
  const nth = (key: string) => { const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return n; };
  const hottest = [...offers].sort((a, b) => b.hotScore - a.hotScore || (a.id < b.id ? -1 : 1));
  for (const o of hottest) {
    const [inAisle, onShelf] = [nth(o.category), o.browseSub ? nth(`${o.browseCat}/${o.browseSub}`) : Infinity];
    if (inAisle <= PER_AISLE || onShelf <= PER_SHELF) (pool.aisle[o.category] ??= []).push(card(o));
    if (isLactoseFree(o.productName)) add((pool.lactoseFree[o.category] ??= []), o, SPECIAL);
    if (isPlantDrink(o.productName)) add(pool.plant, o, SPECIAL);
  }
  return pool;
}

/** Shared by every reader: do not change the rows. */
export const similarPool = sharedList('similar-pool:v2', async () => poolOf(await loadLiveOffers()), { warmed: true, inMemory: true });
