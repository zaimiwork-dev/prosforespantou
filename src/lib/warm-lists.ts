// Builds the lists people open first, so that no shopper waits for them
// (POST /api/warm-lists, called by src/scripts/lib/revalidate-site.mjs after
// every import). A list marked stale answers at once with the previous copy and
// is rebuilt meanwhile: ask twice to see the new build times.
//
// Server-only.
import { getActiveDeals, getEndingSoonDeals, getTopDeals } from '@/actions/get-active-deals';
import { getCatalogFacets } from '@/actions/get-catalog-products';
import { getFeed } from '@/actions/get-feed';
import { getOfferTree } from '@/actions/get-offer-tree';
import { getSuggestIndex } from '@/actions/get-suggest-index';
import { forYouPool } from '@/lib/for-you-index';
import { forgetCopies, listBuildTimes } from '@/lib/shared-list';
import { similarPool } from '@/lib/similar-pool';

export async function warmLists(): Promise<Record<string, number>> {
  forgetCopies();
  // Together, so that they share one read of the offers (lib/live-offers).
  await Promise.all([getFeed({ layout: 'v2' }), forYouPool(), getSuggestIndex(), similarPool()]);
  // The first page of Προσφορές, and the website's home.
  await Promise.all([getActiveDeals(24), getTopDeals(20), getEndingSoonDeals(10)]);
  // The counts and the «Όλα τα προϊόντα» tree come with these two.
  await Promise.all([getCatalogFacets(), getOfferTree()]);
  return listBuildTimes();
}
