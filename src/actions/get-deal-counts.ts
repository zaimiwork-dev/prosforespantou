'use server';

import prisma from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
import * as Sentry from '@sentry/nextjs';
import { activePublicDealWhere } from '@/lib/public-deal-filters';

const getCountsCached = unstable_cache(
  async () => {
    const now = new Date();
    const where = activePublicDealWhere(now);

    const [bySm, byCat, byBoth, total] = await Promise.all([
      prisma.discount.groupBy({
        by: ['supermarket'],
        where,
        _count: { _all: true },
      }),
      prisma.discount.groupBy({
        by: ['category'],
        where,
        _count: { _all: true },
      }),
      // Aisle × store, so the app's aisle tiles can count only the shopper's
      // stores — the tile said 564 and the list it opened 284 (persona r6).
      prisma.discount.groupBy({
        by: ['category', 'supermarket'],
        where,
        _count: { _all: true },
      }),
      prisma.discount.count({ where }),
    ]);

    const bySupermarket: Record<string, number> = {};
    for (const r of bySm) if (r.supermarket) bySupermarket[r.supermarket] = r._count._all;

    const byCategory: Record<string, number> = {};
    for (const r of byCat) if (r.category) byCategory[r.category] = r._count._all;

    const byCategoryChain: Record<string, Record<string, number>> = {};
    for (const r of byBoth) {
      if (!r.category || !r.supermarket) continue;
      (byCategoryChain[r.category] ??= {})[r.supermarket] = r._count._all;
    }

    return { bySupermarket, byCategory, byCategoryChain, total };
  },
  ['deals:counts:v2'],
  { tags: ['deals:default'], revalidate: 300 }
);

export async function getDealCounts() {
  try {
    return await getCountsCached();
  } catch (error) {
    Sentry.captureException(error);
    return { bySupermarket: {}, byCategory: {}, byCategoryChain: {}, total: 0 };
  }
}
