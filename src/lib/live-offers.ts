// Every live public offer, reduced to what the shared home lists need: the feed
// rails, «Τα πιο δημοφιλή», «Τα βασικά», «Για σένα». One read (~18,000 rows,
// 4.5 MB, ~120 ms in the database) for all of them: until 2026-12-22 each list
// read the offers again, 60 queries for one opening of the app's home.
//
// Server-only (database).
import prisma from '@/lib/prisma';
import { departmentOf } from '@/lib/shelf-department';
import { greekDay, shopsClosed } from '@/lib/shop-days';

export type LiveOffer = {
  id: string;
  productId: string | null;
  supermarket: string | null;
  productName: string;
  /** The department its product's shelf belongs to (lib/shelf-department). */
  category: string;
  /** The product's shelf (lib/browse-tree); null without one. */
  browseCat: string | null;
  browseSub: string | null;
  browseLeaf: string | null;
  discountedPrice: number;
  originalPrice: number | null;
  discountPercent: number | null;
  baselinePrice: number | null;
  impliedPercent: number | null;
  hotScore: number;
  comparisonCount: number;
  isCheapestInCluster: boolean;
  datesFromSource: boolean;
  /** Milliseconds since 1970. */
  validUntil: number;
  createdAt: number;
  /** The store's sticker and/or «Το κιλό» (lib/offer-unit). */
  description: string | null;
  /** The product's brand as the catalogue has it. */
  brand: string | null;
};

// Same rows as activePublicDealWhere (lib/public-deal-filters).
const read = async (): Promise<LiveOffer[]> => {
  const rows = await prisma.$queryRaw<LiveOffer[]>`
  SELECT d.id::text AS id, d.product_id::text AS "productId", d.supermarket, d.product_name AS "productName", d.category,
    d.discounted_price AS "discountedPrice", d.original_price AS "originalPrice", d.discount_percent AS "discountPercent",
    d.baseline_price AS "baselinePrice", d.implied_percent AS "impliedPercent", d.hot_score AS "hotScore",
    d.comparison_count AS "comparisonCount", d.is_cheapest_in_cluster AS "isCheapestInCluster",
    d.dates_from_source AS "datesFromSource", d.description,
    (extract(epoch FROM d.valid_until) * 1000)::float8 AS "validUntil",
    (extract(epoch FROM d.created_at) * 1000)::float8 AS "createdAt",
    p.brand, p.browse_cat AS "browseCat", p.browse_sub AS "browseSub", p.browse_leaf AS "browseLeaf"
  FROM discounts d LEFT JOIN products p ON p.id = d.product_id
  WHERE d.is_active AND d.valid_until > now()
    AND (d.supermarket <> 'mymarket' OR d.original_price IS NOT NULL OR d.description IS NOT NULL)`;
  for (const r of rows) r.category = departmentOf(r.browseCat, r.browseSub, r.category);
  return rows;
};

/** A list may join a read that began up to this long ago (lib/shared-list counts it in). */
export const READ_SHARE_MS = 1_000;
let reading: { at: number; rows: Promise<LiveOffer[]> } | null = null;

/** Lists built at the same moment share one read; nothing is kept afterwards. Do not change the rows. */
export function loadLiveOffers(): Promise<LiveOffer[]> {
  if (reading && Date.now() - reading.at < READ_SHARE_MS) return reading.rows;
  const mine = { at: Date.now(), rows: read().finally(() => { if (reading === mine) reading = null; }) };
  reading = mine;
  return mine.rows;
}

type Hot = Pick<LiveOffer, 'id' | 'hotScore' | 'validUntil'>;
/** The site's default order: hottest first, then ending first. */
export const byHot = (a: Hot, b: Hot): number =>
  b.hotScore - a.hotScore || a.validUntil - b.validUntil || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const SOON_DAYS = 7;
/** «Λήγουν σύντομα»: only an end date the store itself published. Our own default (+14 days) is no deadline. */
export const endsSoon = (r: Pick<LiveOffer, 'datesFromSource' | 'validUntil'>, now: number): boolean =>
  r.datesFromSource && r.validUntil > now && r.validUntil <= now + SOON_DAYS * 86_400_000;
/**
 * Its order at a moment: the first day to end first and of one day the hottest, but what a
 * leaflet has besides groceries comes last. Until 2026-12-25 the row opened with a dress and
 * leggings of Lidl. On a day the shops are closed, what ends that night cannot be bought any
 * more: after the rest (lib/shop-days).
 */
export function byEndAt(now: number) {
  const today = greekDay(now);
  const closed = shopsClosed(now);
  const days = new Map<number, number>();
  const dayOf = (t: number) => { let d = days.get(t); if (d === undefined) days.set(t, (d = greekDay(t))); return d; };
  return (a: Hot & { category: string }, b: Hot & { category: string }): number => {
    const [x, y] = [dayOf(a.validUntil), dayOf(b.validUntil)];
    return Number(a.category === 'Άλλο') - Number(b.category === 'Άλλο')
      || (closed ? Number(x === today) - Number(y === today) : 0) || x - y || byHot(a, b);
  };
}
