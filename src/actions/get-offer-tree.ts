'use server';

// The «Όλα τα προϊόντα» tree (lib/browse-tree.ts) for the OFFERS screen (owner
// 2026-12-16: «we need the categories and sub categories on the προσφορές as
// well … I click on fruits and vegetables and I don't get to choose any sub
// categories»). Counts are OFFERS — active public Discount rows, the same rows
// GET /api/v1/deals?cat=… lists — not products: a chip that says 26 opens a
// list that says 26 (the /catalog lesson of 2026-06-14: never mix the two).
// An offer is in a branch through its product's place (products.browse_*);
// the ~4 % without a linked, placed product show only under «Όλες».
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { BROWSE_TREE } from '@/lib/browse-tree';
import { getBrowseTree, type BrowseNode } from '@/actions/get-browse-tree';
import { knownStores } from '@/lib/public-deal-filters';
import { sharedList } from '@/lib/shared-list';

export type OfferNode = { id: string; label: string; offers: number; image: string | null; subs?: OfferNode[] };

const Input = z.object({ chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional() });

// Same rows as activePublicDealWhere (lib/public-deal-filters.ts): active, not
// expired, and My Market rows only with a reference price or an offer label.
const countsCached = sharedList(
  'offer-tree:v2',
  async (chainsKey: string) => {
    const chains = chainsKey ? chainsKey.split(',') : [];
    const chainClause = chains.length ? Prisma.sql`AND d.supermarket = ANY (${chains}::text[])` : Prisma.empty;
    return prisma.$queryRaw<{ cat: string; sub: string; leaf: string | null; offers: number }[]>`
      SELECT p.browse_cat AS cat, p.browse_sub AS sub, p.browse_leaf AS leaf, count(*)::int AS offers
      FROM discounts d JOIN products p ON p.id = d.product_id
      WHERE d.is_active AND d.valid_until > now()
        AND (d.supermarket <> 'mymarket' OR d.original_price IS NOT NULL OR d.description IS NOT NULL)
        AND p.browse_cat IS NOT NULL ${chainClause}
      GROUP BY 1, 2, 3`;
  },
  { warmed: true },
);

export async function getOfferTree(raw: unknown = {}): Promise<OfferNode[]> {
  return await Sentry.withServerActionInstrumentation('getOfferTree', { recordResponse: false }, async () => {
    const parsed = Input.safeParse(raw ?? {});
    const asked = parsed.success ? parsed.data.chains ?? [] : [];
    const chains = knownStores(asked);
    if (asked.length > 0 && chains.length === 0) return [];
    // Photos: the same ones as the «Όλα τα προϊόντα» tiles (cached there).
    const [rows, browse] = await Promise.all([countsCached(chains.join(',')), getBrowseTree({})]);
    const image = new Map<string, string | null>();
    const walk = (nodes: BrowseNode[] | undefined, prefix: string) => {
      for (const n of nodes ?? []) {
        const key = prefix ? `${prefix}/${n.id}` : n.id;
        image.set(key, n.image);
        walk(n.subs, key);
      }
    };
    walk(browse, '');
    const count = new Map<string, number>();
    const add = (key: string, n: number) => count.set(key, (count.get(key) ?? 0) + n);
    for (const r of rows) {
      add(r.cat, r.offers);
      add(`${r.cat}/${r.sub}`, r.offers);
      if (r.leaf) add(`${r.cat}/${r.sub}/${r.leaf}`, r.offers);
    }
    const node = (key: string, id: string, label: string, subs?: OfferNode[]): OfferNode => ({
      id, label, offers: count.get(key) ?? 0, image: image.get(key) ?? null, ...(subs && subs.length ? { subs } : {}),
    });
    // Groups in tree order, as on «Όλα τα προϊόντα»; inside a group the
    // biggest first, «Άλλα» last. Empty branches dropped.
    const tidy = (list: OfferNode[]) => list
      .filter((n) => n.offers > 0)
      .sort((a, b) => Number(a.id === 'other') - Number(b.id === 'other') || b.offers - a.offers);
    return BROWSE_TREE.map((g) => node(g.id, g.id, g.label, tidy(g.subs.map((s) => node(
      `${g.id}/${s.id}`, s.id, s.label,
      s.leaves ? tidy(s.leaves.map((l) => node(`${g.id}/${s.id}/${l.id}`, l.id, l.label))) : undefined,
    ))))).filter((n) => n.offers > 0);
  });
}
