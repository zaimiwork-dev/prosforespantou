// One store item, on offer or not — the data behind the website's /item page
// and the app's GET /api/v1/items/:chain/:code (owner 2026-11-23 / 12-02:
// every catalogue item can be opened, compared and followed with «Ειδοποίησέ
// με»). Shared so the two surfaces show the same prices.
//
// prices: every price we can prove today — the item's own store (its live
// offer, else its fresh regular price) and the comparison sheet's rows at
// other stores (lib/list-prices loadItemPrices: barcode cluster + item links),
// cheapest first. timeline: the item's price history at its own store.
import { loadItemPrices } from '@/lib/list-prices';
import { getPriceTimeline } from '@/actions/get-price-timeline';
import type { PricePoint } from '@/lib/watch-alerts';
import { prettySize, splitNameAndSize, storedSize } from './pack-info';
import { nameByKilo, PER_KILO_NOTE } from './offer-unit';

type Reader = {
  chainProductMapping: { findUnique(args: any): Promise<any> };
};

export type ItemView = {
  item: {
    chain: string;
    code: string;
    productId: string;
    name: string;
    imageUrl: string | null;
    brand: string | null;
    unitInfo: string | null;
  };
  prices: PricePoint[];
  timeline: Awaited<ReturnType<typeof getPriceTimeline>>;
};

export async function loadItemView(prisma: Reader, chain: string, code: string): Promise<ItemView | null> {
  const mapping = await prisma.chainProductMapping.findUnique({
    where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: code } },
    select: { productId: true, itemName: true, product: { select: { name: true, imageUrl: true, brand: true, unitInfo: true } } },
  });
  if (!mapping) return null;
  const [prices, timeline] = await Promise.all([
    loadItemPrices(prisma as never, [{ chain, code }]),
    getPriceTimeline(mapping.productId, { supermarket: chain, chainItemcode: code }),
  ]);
  const now = prices[`${chain}#${code}`];
  const name = now?.name ?? mapping.itemName ?? mapping.product.name;
  return {
    item: {
      chain,
      code,
      productId: mapping.productId,
      name,
      imageUrl: mapping.product.imageUrl ?? null,
      brand: mapping.product.brand ?? null,
      // The store's own name states its size: «TOTAL … 1kg» showed the linked
      // product's «600 g» (Νίκος, Σοφία, round 7).
      unitInfo: nameByKilo(name) ? PER_KILO_NOTE : prettySize(splitNameAndSize(name).size) ?? storedSize(mapping.product.unitInfo),
    },
    // One row per store: its live offer when it has one, else its regular
    // price. The store's own offer AND own regular price read as «My Market
    // twice» (owner 2026-12-03).
    prices: onePerStore(now?.points ?? []),
    timeline,
  };
}

// Cheapest first, one point per store, an offer preferred over a regular price.
export function onePerStore(points: PricePoint[]): PricePoint[] {
  const best = new Map<string, PricePoint>();
  for (const p of points) {
    const cur = best.get(p.chain);
    if (!cur || (p.kind === 'offer' && cur.kind !== 'offer') || (p.kind === cur.kind && p.price < cur.price)) best.set(p.chain, p);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}
