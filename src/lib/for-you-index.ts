// The live-offer index behind «Για σένα»: every active public offer reduced to
// the ~12 facts ranking reads (lib/for-you Candidate). ~18 000 offers are far
// beyond the cache's 2 MB entry limit as full cards (measured 2026-12-15:
// 15.7 MB), so the index is kept per aisle — one slim shard each — and the full
// card rows are fetched only for the few winners (actions/get-for-you).
import { DEPARTMENTS } from '@/lib/categories';
import { browsePlace, browseType } from '@/lib/browse-tree';
import { familyKey } from '@/lib/deal-family';
import { demandOf } from '@/lib/demand';
import { fitOf } from '@/lib/taste-fit';
import { loadLiveOffers } from '@/lib/live-offers';
import { sharedList } from '@/lib/shared-list';
import type { Candidate } from '@/lib/for-you';

/** Shard keys: each department, plus '' for everything outside them. */
const SHARDS: string[] = [...DEPARTMENTS, ''];
const KNOWN = new Set<string>(DEPARTMENTS);

const getShard = sharedList('for-you-shard:v6', async (category: string): Promise<Candidate[]> => {
  const rows = (await loadLiveOffers()).filter((r) => (category ? r.category === category : !KNOWN.has(r.category)));
  return rows.map((r) => {
    const place = r.browseCat && r.browseSub ? { cat: r.browseCat, sub: r.browseSub, leaf: r.browseLeaf } : browsePlace(r.productName, r.category);
    const type = (place && browseType(place)?.key) || null;
    return {
      id: r.id,
      productId: r.productId,
      brand: r.brand || null,
      maker: familyKey(r.brand) ?? familyKey(r.productName),
      type,
      category: r.category,
      chain: r.supermarket,
      price: r.discountedPrice,
      hot: r.hotScore,
      pct: r.discountPercent ?? r.impliedPercent ?? null,
      cheapest: r.comparisonCount >= 2 ? r.isCheapestInCluster : null,
      demand: demandOf({ name: r.productName, shelf: place, category: r.category, month: new Date().getMonth() + 1 }),
      fit: fitOf(r.productName, type, r.brand),
    };
  });
}, { warmed: true, inMemory: true });

// Only decides WHICH offers; the cards are read from the database
// (get-for-you), so no old price is ever shown.
export const forYouPool = async (): Promise<Candidate[]> => (await Promise.all(SHARDS.map((c) => getShard(c)))).flat();
