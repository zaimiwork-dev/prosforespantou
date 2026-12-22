// The offers «Παρόμοιες προσφορές» chooses from: each department's hottest,
// plus every lactose-free and plant drink (lib/similar-diet). One list for all
// offer pages: until 2026-12-22 every page read 120 whole offers to show 8, and
// search engines open ~3,000 pages a day — the site's largest use of the
// database (345 ms and ~120 KB each).
//
// Server-only.
import { loadLiveOffers, type LiveOffer } from '@/lib/live-offers';
import { sharedList } from '@/lib/shared-list';
import { isLactoseFree, isPlantDrink } from '@/lib/similar-diet';

export type SimilarCandidate = Pick<LiveOffer, 'id' | 'productId' | 'supermarket' | 'productName' | 'discountedPrice' | 'hotScore'>;
export type SimilarPool = {
  aisle: Record<string, SimilarCandidate[]>;
  lactoseFree: Record<string, SimilarCandidate[]>;
  plant: SimilarCandidate[];
};

// A page looks at 120 after leaving out the offer itself and its product's other rows.
const PER_AISLE = 150;
const SPECIAL = 80;

export function poolOf(offers: LiveOffer[]): SimilarPool {
  const pool: SimilarPool = { aisle: {}, lactoseFree: {}, plant: [] };
  const add = (list: SimilarCandidate[], o: LiveOffer, max: number) => {
    if (list.length < max) list.push({ id: o.id, productId: o.productId, supermarket: o.supermarket, productName: o.productName, discountedPrice: o.discountedPrice, hotScore: o.hotScore });
  };
  const hottest = [...offers].sort((a, b) => b.hotScore - a.hotScore || (a.id < b.id ? -1 : 1));
  for (const o of hottest) {
    add((pool.aisle[o.category] ??= []), o, PER_AISLE);
    if (isLactoseFree(o.productName)) add((pool.lactoseFree[o.category] ??= []), o, SPECIAL);
    if (isPlantDrink(o.productName)) add(pool.plant, o, SPECIAL);
  }
  return pool;
}

/** Shared by every reader: do not change the rows. */
export const similarPool = sharedList('similar-pool:v1', async () => poolOf(await loadLiveOffers()), { warmed: true, inMemory: true });
