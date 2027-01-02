'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { FAILED_READ } from '@/lib/failed-read';
import { sameNetSize, sameTin, tinNote } from '@/lib/pack-info';
import { priceCondition } from '@/lib/sticker';
import { tooManyCalls } from '@/lib/action-limit';
import { loadRivals } from '@/lib/store-comparison';

const InputSchema = z.string().uuid();

// The other stores' prices on an offer's page. Which rows, and why, is decided in
// lib/store-comparison, for the page, the lists and the cards alike; here they
// only get what the page draws. A price for members (Lidl Plus) or «Μόνο online»
// is not one the shopper can count on (PAID_AT_THE_TILL, the default there).
export async function getPriceComparison(discountId: string) {
  return await Sentry.withServerActionInstrumentation(
    'getPriceComparison',
    { recordResponse: true },
    async () => {
      if (!InputSchema.safeParse(discountId).success) return [];
      if (await tooManyCalls('offer', ':comparison')) return FAILED_READ;
      try {
        const source = await prisma.discount.findUnique({
          where: { id: discountId },
          select: {
            id: true, productId: true, productName: true, supermarket: true, chainItemcode: true,
            discountedPrice: true, product: { select: { barcode: true } },
          },
        });
        if (!source) return [];

        const { rivals } = await loadRivals(prisma, [{
          key: source.id,
          offerId: source.id,
          productId: source.productId,
          productName: source.productName,
          supermarket: source.supermarket as string,
          chainItemcode: source.chainItemcode,
          discountedPrice: source.discountedPrice,
          barcode: source.product?.barcode ?? null,
        }]);
        const rows = rivals.get(source.id) ?? [];
        const ids = rows.flatMap((r) => (r.offerId ? [r.offerId] : []));
        const offers = ids.length === 0 ? [] : await prisma.discount.findMany({ where: { id: { in: ids } }, include: { store: true, product: true } });
        const offerOf = new Map(offers.map((d) => [d.id, d]));

        // A store whose members pay less (Lidl Plus) keeps the price everyone pays,
        // with theirs beside it: «Lidl 9,16 €» said nothing of 5,43 € (tester, 2026-12-31).
        const items = rows.flatMap((r) => {
          const code = r.offerId ? offerOf.get(r.offerId)?.chainItemcode : r.code;
          return code ? [{ supermarket: r.supermarket, chainItemcode: code }] : [];
        });
        const forMembers = items.length === 0 ? [] : await prisma.discount.findMany({
          where: { offerType: 'member', isActive: true, validUntil: { gt: new Date() }, OR: items },
          select: { supermarket: true, discountedPrice: true, description: true },
        });
        const memberOf = (chain: string | null, price: number | null) => {
          const m = forMembers.find((x) => x.supermarket === chain);
          const words = priceCondition(m?.description);
          return m && words && m.discountedPrice > 0 && (price == null || m.discountedPrice < price)
            ? { member: { price: m.discountedPrice, words } } : {};
        };

        const offerRows = rows.flatMap((r) => {
          const d = r.rowType === 'offer' && r.offerId ? offerOf.get(r.offerId) : undefined;
          return d ? [{
            ...d,
            rowType: 'offer' as const,
            ...memberOf(r.supermarket, r.price),
            // The same tin weighed the other way (lib/pack-info sameTin): its price
            // per kilo does not go beside this one's.
            otherWeight: sameTin(source.productName, d.productName) && !sameNetSize(source.productName, d.productName),
            sizeNote: tinNote(source.productName, d.productName),
            validFrom: d.validFrom.toISOString(),
            validUntil: d.validUntil.toISOString(),
            createdAt: d.createdAt.toISOString(),
            updatedAt: d.updatedAt.toISOString(),
          }] : [];
        });
        // «Κανονική τιμή»: stores that have the product without an offer on it.
        const shelfRows = rows.filter((r) => r.rowType === 'shelf').map((r) => ({
          rowType: 'shelf' as const,
          ...memberOf(r.supermarket, r.price),
          id: `shelf:${r.supermarket}`,
          supermarket: r.supermarket,
          price: r.price as number,
          recordedAt: r.recordedAt as string,
          checkedAt: r.checkedAt as string,
          name: r.name ?? null,
          code: r.code ?? null,
        }));
        return [...offerRows, ...shelfRows];
      } catch (error) {
        Sentry.captureException(error);
        console.error('Error fetching price comparison:', error);
        return FAILED_READ;
      }
    }
  );
}
