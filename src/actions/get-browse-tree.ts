'use server';

// The «Όλα τα προϊόντα» tree with live counts (lib/browse-tree.ts; products
// placed by scripts/backfill-browse.mts — only ones on sale now). Per path:
// products, and how many of them are on offer today. `chains` = «Μόνο τα
// καταστήματά μου»: count only products those stores sell.
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { unstable_cache } from 'next/cache';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { BROWSE_TREE } from '@/lib/browse-tree';

export type BrowseCount = { products: number; offers: number };
export type BrowseNode = { id: string; label: string; products: number; offers: number; subs?: BrowseNode[] };

const Input = z.object({ chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional() });

const countsCached = unstable_cache(
  async (chainsKey: string) => {
    const chains = chainsKey ? chainsKey.split(',') : [];
    const chainClause = chains.length
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM chain_product_mappings m WHERE m.product_id = p.id AND m.supermarket = ANY (${chains}::text[]))`
      : Prisma.empty;
    const offerChain = chains.length ? Prisma.sql`AND d.supermarket = ANY (${chains}::text[])` : Prisma.empty;
    const rows = await prisma.$queryRaw<{ cat: string; sub: string; leaf: string | null; products: number; offers: number }[]>`
      SELECT p.browse_cat AS cat, p.browse_sub AS sub, p.browse_leaf AS leaf,
        count(*)::int AS products,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM discounts d WHERE d.product_id = p.id AND d.is_active
          AND d.valid_until >= now() ${offerChain}))::int AS offers
      FROM products p
      WHERE p.merged_into IS NULL AND p.browse_cat IS NOT NULL ${chainClause}
      GROUP BY 1, 2, 3`;
    return rows;
  },
  ['browse:tree:v1'],
  { revalidate: 3600, tags: ['deals:default'] },
);

export async function getBrowseTree(raw: unknown = {}): Promise<BrowseNode[]> {
  return await Sentry.withServerActionInstrumentation('getBrowseTree', { recordResponse: false }, async () => {
    const parsed = Input.safeParse(raw ?? {});
    const chains = parsed.success ? [...(parsed.data.chains ?? [])].sort() : [];
    const rows = await countsCached(chains.join(','));
    const at = new Map<string, BrowseCount>();
    const add = (key: string, r: BrowseCount) => {
      const c = at.get(key) ?? { products: 0, offers: 0 };
      c.products += r.products;
      c.offers += r.offers;
      at.set(key, c);
    };
    for (const r of rows) {
      add(r.cat, r);
      add(`${r.cat}/${r.sub}`, r);
      if (r.leaf) add(`${r.cat}/${r.sub}/${r.leaf}`, r);
    }
    const node = (key: string, id: string, label: string, subs?: BrowseNode[]): BrowseNode => {
      const c = at.get(key) ?? { products: 0, offers: 0 };
      return { id, label, products: c.products, offers: c.offers, ...(subs ? { subs } : {}) };
    };
    // Groups in tree order (fresh first); inside a group the biggest first, as
    // «Πόσο Κάνει» shows them, «Άλλα» always last. Empty branches dropped.
    const tidy = (list: BrowseNode[]) => list
      .filter((n) => n.products > 0)
      .sort((a, b) => Number(a.id === 'other') - Number(b.id === 'other') || b.products - a.products);
    return BROWSE_TREE.map((g) => node(g.id, g.id, g.label, tidy(g.subs.map((s) => node(
      `${g.id}/${s.id}`, s.id, s.label,
      s.leaves ? tidy(s.leaves.map((l) => node(`${g.id}/${s.id}/${l.id}`, l.id, l.label))) : undefined,
    ))))).filter((n) => n.products > 0);
  });
}
