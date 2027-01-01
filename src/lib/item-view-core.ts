// The parts of a store item's page that need no database: its heading and its
// price rows. Shared by the page itself (lib/item-view) and the scanner's answer
// (lib/barcode-scan), so a scanned product shows what its page will show.
import { nameByKilo, PER_KILO_NOTE } from './offer-unit.ts';
import { shownSize } from './pack-info.ts';
import type { PriceTimeline } from './price-timeline.ts';
import type { PricePoint } from './watch-alerts.ts';

export type ItemHead = {
  chain: string;
  code: string;
  productId: string;
  name: string;
  imageUrl: string | null;
  brand: string | null;
  unitInfo: string | null;
};

type Mapping = {
  supermarket: string;
  chainItemcode: string;
  productId: string;
  itemName: string | null;
  product: { name: string; imageUrl: string | null; brand: string | null; unitInfo: string | null };
};

/** `current`: the store's name for it as its prices were loaded (lib/list-prices). */
export function itemHead(m: Mapping, current?: string | null): ItemHead {
  const name = current ?? m.itemName ?? m.product.name;
  return {
    chain: m.supermarket,
    code: m.chainItemcode,
    productId: m.productId,
    name,
    imageUrl: m.product.imageUrl ?? null,
    brand: m.product.brand ?? null,
    // The store's own name states its size: «TOTAL … 1kg» showed the linked
    // product's «600 g» (Νίκος, Σοφία, round 7).
    unitInfo: nameByKilo(name) ? PER_KILO_NOTE : shownSize(name, m.product.unitInfo),
  };
}

// Cheapest first, one point per store, an offer preferred over a regular price:
// the store's own offer AND own regular price read as «My Market twice» (owner
// 2026-12-03).
export function onePerStore(points: PricePoint[]): PricePoint[] {
  const best = new Map<string, PricePoint>();
  for (const p of points) {
    const cur = best.get(p.chain);
    if (!cur || (p.kind === 'offer' && cur.kind !== 'offer') || (p.kind === cur.kind && p.price < cur.price)) best.set(p.chain, p);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

/**
 * The store's history, only while the store itself has a price today. Without one the graph ended
 * at the cheapest price of ANOTHER store as its own «Σήμερα» (Kinder Bueno at Μασούτης, 3,98 € of
 * ΑΒ, 2027-01-01). Said by the server, so installed apps draw it right too.
 */
export const historyOf = (chain: string, prices: Pick<PricePoint, 'chain'>[], timeline: PriceTimeline): PriceTimeline =>
  prices.some((p) => p.chain === chain) ? timeline : { ...timeline, quality: 'none' };
