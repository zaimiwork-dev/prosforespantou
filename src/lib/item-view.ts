// One store item, on offer or not — the data behind the website's /item page
// and the app's GET /api/v1/items/:chain/:code (owner 2026-11-23 / 12-02:
// every catalogue item can be opened, compared and followed with «Ειδοποίησέ
// με»). Shared so the two surfaces show the same prices.
//
// prices: every price we can prove today — the item's own store (its live
// offer, else its fresh regular price) and the comparison sheet's rows at
// other stores (lib/list-prices loadItemPrices: barcode cluster + item links),
// cheapest first. timeline: the item's price history at its own store, while it has it.
import { loadItemPrices } from '@/lib/list-prices';
import { getPriceTimeline } from '@/actions/get-price-timeline';
import type { PricePoint } from '@/lib/watch-alerts';
import { historyOf, itemHead, onePerStore, type ItemHead } from './item-view-core';

export { onePerStore };

type Reader = {
  chainProductMapping: { findUnique(args: any): Promise<any> };
};

export type ItemView = {
  item: ItemHead;
  prices: PricePoint[];
  timeline: Awaited<ReturnType<typeof getPriceTimeline>>;
};

export async function loadItemView(prisma: Reader, chain: string, code: string): Promise<ItemView | null> {
  const mapping = await prisma.chainProductMapping.findUnique({
    where: { supermarket_chainItemcode: { supermarket: chain, chainItemcode: code } },
    select: {
      supermarket: true, chainItemcode: true, productId: true, itemName: true,
      product: { select: { name: true, imageUrl: true, brand: true, unitInfo: true } },
    },
  });
  if (!mapping) return null;
  const [prices, timeline] = await Promise.all([
    loadItemPrices(prisma as never, [{ chain, code }]),
    getPriceTimeline(mapping.productId, { supermarket: chain, chainItemcode: code }),
  ]);
  const now = prices[`${chain}#${code}`];
  return { item: itemHead(mapping, now?.name), prices: onePerStore(now?.points ?? []), timeline: historyOf(chain, now?.points ?? [], timeline) };
}
