'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { departmentOf } from '@/lib/shelf-department';
import { sharedList } from '@/lib/shared-list';

// One count per aisle × store; every other number is a sum of these, so the
// tiles, the filters and the total can never disagree.
const getCounts = sharedList('deal-counts:v3', async () => {
  // Same offers as activePublicDealWhere, by the department their shelf belongs to.
  const rows = await prisma.$queryRaw<{ category: string; supermarket: string | null; cat: string | null; sub: string | null; n: number }[]>`
    SELECT d.category, d.supermarket, p.browse_cat AS cat, p.browse_sub AS sub, count(*)::int AS n
    FROM discounts d LEFT JOIN products p ON p.id = d.product_id
    WHERE d.is_active AND d.valid_until > now()
      AND (d.supermarket <> 'mymarket' OR d.original_price IS NOT NULL OR d.description IS NOT NULL)
    GROUP BY 1, 2, 3, 4`;

  const bySupermarket: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  // Aisle × store, so the app's aisle tiles can count only the shopper's
  // stores — the tile said 564 and the list it opened 284 (persona r6).
  const byCategoryChain: Record<string, Record<string, number>> = {};
  let total = 0;
  for (const r of rows) {
    const { n } = r;
    const category = departmentOf(r.cat, r.sub, r.category);
    total += n;
    if (r.supermarket) bySupermarket[r.supermarket] = (bySupermarket[r.supermarket] ?? 0) + n;
    if (category) byCategory[category] = (byCategory[category] ?? 0) + n;
    if (category && r.supermarket) {
      const chains = (byCategoryChain[category] ??= {});
      chains[r.supermarket] = (chains[r.supermarket] ?? 0) + n;
    }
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
