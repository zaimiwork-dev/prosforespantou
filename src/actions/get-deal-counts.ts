'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { sharedList } from '@/lib/shared-list';

// One count per aisle × store; every other number is a sum of these, so the
// tiles, the filters and the total can never disagree.
const getCounts = sharedList('deal-counts:v3', async () => {
  const rows = await prisma.discount.groupBy({
    by: ['category', 'supermarket'],
    where: activePublicDealWhere(new Date()),
    _count: { _all: true },
  });

  const bySupermarket: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  // Aisle × store, so the app's aisle tiles can count only the shopper's
  // stores — the tile said 564 and the list it opened 284 (persona r6).
  const byCategoryChain: Record<string, Record<string, number>> = {};
  let total = 0;
  for (const r of rows) {
    const n = r._count._all;
    total += n;
    if (r.supermarket) bySupermarket[r.supermarket] = (bySupermarket[r.supermarket] ?? 0) + n;
    if (r.category) byCategory[r.category] = (byCategory[r.category] ?? 0) + n;
    if (r.category && r.supermarket) (byCategoryChain[r.category] ??= {})[r.supermarket] = n;
  }
  return { bySupermarket, byCategory, byCategoryChain, total };
}, { warmed: true });

export async function getDealCounts() {
  try {
    return await getCounts();
  } catch (error) {
    Sentry.captureException(error);
    return { bySupermarket: {}, byCategory: {}, byCategoryChain: {}, total: 0 };
  }
}
