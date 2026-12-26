'use server';

// The «Όλα τα προϊόντα» tree with live counts (lib/browse-tree.ts; products
// placed by scripts/backfill-browse.mts — only ones on sale now). Per path:
// products, and how many of them are on offer today. `chains` = «Μόνο τα
// καταστήματά μου»: count only products those stores sell. Each branch also
// has a photo for its tile (owner 2026-12-16: «no pics and they are all in
// rows»): of the products with a photo that the most stores sell (shortest
// name first: «Lacta 85g», not a gift box), the first whose own name alone
// puts it on this shelf — a strudel a store filed under shaving must never be
// the face of «Ξύρισμα». A group's own tile takes its set kind (BrowseGroup.face).
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { unstable_cache } from 'next/cache';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { BROWSE_TREE, browsePlace, isFace } from '@/lib/browse-tree';
import { resolveImage } from '@/lib/api/deal-card';
import { knownStores } from '@/lib/public-deal-filters';
import { sharedList } from '@/lib/shared-list';

export type BrowseCount = { products: number; offers: number };
export type BrowseNode = { id: string; label: string; products: number; offers: number; image: string | null; subs?: BrowseNode[] };

const Input = z.object({ chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional() });

const countsCached = sharedList(
  'browse-tree:v2',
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
  { warmed: true },
);

type Photo = { image: string; stores: number; len: number; fit: boolean };

type Candidate = { cat: string; sub: string; leaf: string | null; name: string; image: string; stores: number };
const CANDIDATES = 12;

const imagesCached = unstable_cache(
  async () => {
    const rows = await prisma.$queryRaw<Candidate[]>`
      WITH m AS (SELECT product_id, count(DISTINCT supermarket)::int AS stores FROM chain_product_mappings GROUP BY product_id),
      c AS (
        SELECT p.browse_cat AS cat, p.browse_sub AS sub, p.browse_leaf AS leaf, p.name, p.image_url AS image,
          COALESCE(m.stores, 0) AS stores,
          row_number() OVER (PARTITION BY p.browse_cat, p.browse_sub, p.browse_leaf ORDER BY COALESCE(m.stores, 0) DESC, length(p.name), p.id) AS n
        FROM products p LEFT JOIN m ON m.product_id = p.id
        WHERE p.merged_into IS NULL AND p.browse_cat IS NOT NULL AND p.image_url IS NOT NULL AND p.image_url <> '')
      SELECT cat, sub, leaf, name, image, stores FROM c WHERE n <= ${CANDIDATES} ORDER BY cat, sub, leaf, n`;
    // Per branch: the first candidate its own name places here, else the first.
    const chosen = new Map<string, Candidate>();
    const fits = new Set<string>();
    const faces = new Map<string, Candidate>();
    for (const r of rows) {
      if (isFace(r.cat, r.sub, r.name)) {
        const f = faces.get(r.cat);
        if (!f || r.stores > f.stores || (r.stores === f.stores && r.name.length < f.name.length)) faces.set(r.cat, r);
      }
      const key = `${r.cat}/${r.sub}/${r.leaf ?? ''}`;
      if (fits.has(key)) continue;
      const at = browsePlace(r.name, null);
      const ok = !!at && at.cat === r.cat && at.sub === r.sub && (at.leaf ?? null) === (r.leaf ?? null);
      if (ok) { chosen.set(key, r); fits.add(key); } else if (!chosen.has(key)) chosen.set(key, r);
    }
    return {
      branches: [...chosen.values()].map((r) => ({ cat: r.cat, sub: r.sub, leaf: r.leaf, image: r.image, stores: r.stores, len: r.name.length, fit: fits.has(`${r.cat}/${r.sub}/${r.leaf ?? ''}`) })),
      faces: [...faces].map(([cat, r]) => ({ cat, image: r.image })),
    };
  },
  // Not tied to price updates (deals:default is hard-expired by every ingest
  // run, and this query takes ~7 s): the photos refresh in the background
  // every 6 hours, so no shopper ever waits for them.
  ['browse:images:v3'],
  { revalidate: 6 * 3600 },
);

export async function getBrowseTree(raw: unknown = {}): Promise<BrowseNode[]> {
  return await Sentry.withServerActionInstrumentation('getBrowseTree', { recordResponse: false }, async () => {
    const parsed = Input.safeParse(raw ?? {});
    const asked = parsed.success ? parsed.data.chains ?? [] : [];
    const chains = knownStores(asked);
    if (asked.length > 0 && chains.length === 0) return [];
    const [rows, images] = await Promise.all([countsCached(chains.join(',')), imagesCached()]);
    // A group's or subgroup's photo: the best of its branches'.
    const photo = new Map<string, Photo>();
    const offer = (key: string, x: Photo) => {
      const b = photo.get(key);
      // One whose name fits its shelf beats one that does not, then the most stores.
      if (!b || (x.fit && !b.fit) || (x.fit === b.fit && (x.stores > b.stores || (x.stores === b.stores && x.len < b.len)))) photo.set(key, x);
    };
    for (const r of images.branches) {
      const x = { image: r.image, stores: r.stores, len: r.len, fit: r.fit };
      offer(r.cat, x);
      offer(`${r.cat}/${r.sub}`, x);
      if (r.leaf) offer(`${r.cat}/${r.sub}/${r.leaf}`, x);
    }
    for (const f of images.faces) photo.set(f.cat, { image: f.image, stores: 0, len: 0, fit: true });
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
      const image = resolveImage({ imageUrl: photo.get(key)?.image ?? null, product: null });
      return { id, label, products: c.products, offers: c.offers, image, ...(subs ? { subs } : {}) };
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
