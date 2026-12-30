// An offer shown without a product gets one. The nightly resolver and the
// owner's «approve» end in this same step:
//   - Only the product is written (and the category the owner picked). Dates,
//     price, photo and «ελέγχθηκε …» stay the importer's: raw SQL, because
//     Prisma's update() moves updated_at.
//   - No offer is made here. The importers show every offer by themselves, so an
//     item without a row is one the store no longer has. Until 2026-12-24 an
//     approval in the admin gave such an item seven more days.
//   - The name is remembered (match_cache), else the next import takes the
//     product off again: an approval used to last one night.
//   - The price enters the product's history as the offer itself has it, with its
//     kind and its item code. It used to come from the queue, which can be days
//     old, and without a kind: a dot of an unknown offer in the price history.
// Pure rule + one writer; the caller passes its client (scripts and actions).

import type { PrismaClient } from '@prisma/client';
import { isPriceForAll } from './offer-kinds.ts';
import { PRICE_SEEN } from './price-timeline.ts';

export type ClaimedOffer = {
  price: number;
  offerType: string | null;
  originalPrice: number | null;
  chainItemcode: string | null;
  isActive: boolean;
  updatedAt: Date;
};

/** The prices worth a reading: live offers at a price anyone pays, once per item of the store. */
export function readingsOf(offers: ClaimedOffer[]): ClaimedOffer[] {
  const byItem = new Map<string, ClaimedOffer>();
  for (const o of offers) {
    if (!o.isActive || !isPriceForAll(o.offerType)) continue;
    const key = o.chainItemcode ?? '';
    const other = byItem.get(key);
    // The same item on the site and in the leaflet: what the store said last.
    if (!other || o.updatedAt > other.updatedAt) byItem.set(key, o);
  }
  return [...byItem.values()];
}

type Db = Pick<PrismaClient, '$queryRaw' | 'matchCache' | 'priceSnapshot'>;
export type Claim = {
  chain: string;
  rawName: string;
  productId: string;
  category?: string | null;
  brandToken?: string | null;
  source: 'llm' | 'owner';
};

/** Returns how many offers got the product; 0 = the store no longer has it, only the name is remembered. */
export async function claimOffers(db: Db, { chain, rawName, productId, category = null, brandToken = null, source }: Claim): Promise<number> {
  // At any source: the same item on the store's site and in its leaflet is one product.
  const offers = await db.$queryRaw<ClaimedOffer[]>`
    UPDATE discounts SET product_id = ${productId}::uuid, category = COALESCE(${category}, category)
    WHERE supermarket = ${chain} AND product_name = ${rawName} AND product_id IS NULL
    RETURNING discounted_price AS price, offer_type AS "offerType", original_price AS "originalPrice",
              chain_itemcode AS "chainItemcode", is_active AS "isActive", updated_at AS "updatedAt"`;

  await db.matchCache.upsert({
    where: { rawName_supermarket: { rawName, supermarket: chain } },
    create: { rawName, supermarket: chain, productId, brandToken, source },
    update: { productId, lastUsedAt: new Date(), source },
  });

  for (const o of readingsOf(offers)) {
    const last = await db.priceSnapshot.findFirst({
      where: { productId, supermarket: chain, OR: [{ chainItemcode: o.chainItemcode }, { chainItemcode: null }] },
      orderBy: { recordedAt: 'desc' },
      select: { price: true, kind: true },
    });
    if (last?.price === o.price && last.kind !== PRICE_SEEN) continue;
    await db.priceSnapshot.create({
      data: {
        productId,
        supermarket: chain,
        price: o.price,
        isDiscounted: o.originalPrice != null,
        kind: o.offerType,
        chainItemcode: o.chainItemcode,
        lastSeenAt: o.updatedAt,
      },
    });
  }
  return offers.length;
}
