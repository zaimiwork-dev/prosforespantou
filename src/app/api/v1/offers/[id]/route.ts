// GET /api/v1/offers/:id — the product page: the offer, the same item at
// other chains (offers and «Κανονική τιμή» shelf rows), this chain's 90-day
// price history, a full-history price `timeline` (SRV-01, added 2026-11-12:
// shelf steps + promo points, see lib/price-timeline; `history` is unchanged
// because installed apps read it and its window feeds the stored verdict),
// and similar offers. Same calls as src/app/offer/[id].
//
// Like the website, an offer that has ended still answers (shared links,
// saved lists) — but with `active: false`, so the app can say «Έληξε»
// instead of showing an old price as if it were current.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getPriceComparison } from '@/actions/get-price-comparison';
import { getPriceHistory } from '@/actions/get-price-history';
import { getPriceTimeline } from '@/actions/get-price-timeline';
import { getSimilarOffers } from '@/actions/get-similar-offers';
import { SUPERMARKETS } from '@/lib/constants';
import { splitNote } from '@/lib/sticker';
import { isPriceForAll } from '@/lib/offer-kinds';
import { toDealCard } from '@/lib/api/deal-card';
import { ok, fail, rateLimited } from '@/lib/api/respond';
import { FAILED_READ } from '@/lib/failed-read';
import { browseLabels } from '@/lib/browse-tree';
import { properWords } from '@/lib/proper-words';
const Id = z.string().uuid();

// Read straight from the database (one primary-key lookup). It was in
// unstable_cache, which is stale-while-revalidate: the first visitor after a
// quiet spell got the old row — a tester saw 6,59 € «ελέγχθηκε 23/11» for an
// Ariel that had been 9,98 € since that morning (2026-12-02). The CDN header
// (5 min) still absorbs bursts.
const getOffer = (id: string) =>
  prisma.discount.findUnique({ where: { id }, include: { store: true, leaflet: true, product: true } });

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (rateLimited(req, 'offers', 240)) return fail(429, 'too many requests');
  const { id } = await ctx.params;
  if (!Id.safeParse(id).success) return fail(400, 'invalid id');

  try {
    const offer = await getOffer(id);
    if (!offer) return fail(404, 'offer not found');

    const nowMs = Date.now();
    const active = offer.isActive && new Date(offer.validUntil).getTime() > nowMs;
    const [comparison, history, timeline, similar] = await Promise.all([
      getPriceComparison(id),
      getPriceHistory(offer.productId, {
        days: 90,
        supermarket: offer.supermarket,
        chainItemcode: offer.chainItemcode ?? null,
        currentPrice: Number(offer.discountedPrice),
        originalPrice: offer.originalPrice == null ? null : Number(offer.originalPrice),
      }),
      getPriceTimeline(offer.productId, {
        supermarket: offer.supermarket,
        chainItemcode: offer.chainItemcode ?? null,
        // Discount has no first-seen column. validFrom is the earliest start we
        // can stand behind (re-stamped by runs when dates are not the chain's,
        // which only understates how long the offer has run - never overstates).
        // A loyalty-points offer is at the regular price: it is no offer period
        // on the chart and no «Σε προσφορά N φορές» (persona round 6, Νίκος).
        // Nor is a price only members pay (Lidl Plus).
        offer: !isPriceForAll(offer.offerType) ? null : { price: Number(offer.discountedPrice), firstSeenAt: offer.validFrom, active, struck: offer.originalPrice == null ? null : Number(offer.originalPrice) },
      }),
      getSimilarOffers(id),
    ]);
    // The app says «Δεν βρήκαμε το ίδιο προϊόν σε άλλο κατάστημα» under an empty list.
    if (comparison === FAILED_READ) return fail(500, 'offer unavailable');

    const now = nowMs;
    const chain = SUPERMARKETS.find((s) => s.id === offer.supermarket);
    // The product's own shelf in «Όλα τα προϊόντα» (lib/browse-tree), for the
    // line above the name: «ΕΝΕΡΓΕΙΑΚΑ & ΙΣΟΤΟΝΙΚΑ», not the department «ΚΑΒΑ»
    // (Μαρία, round 8: «Monster still in ΚΑΒΑ»). `category` stays the
    // department: filters and «Για σένα» read it.
    const place = offer.product?.browseCat ? browseLabels(offer.product.browseCat, offer.product.browseSub, offer.product.browseLeaf) : null;
    return ok({
      offer: {
        ...toDealCard(offer),
        // The size or «Το κιλό» part is already the line under the name (`size`).
        description: splitNote(offer.description).sticker,
        active,
        leafletUrl: chain?.leafletUrl ?? null,
        // The store's own item code (its «slot»): what «Ειδοποίησέ με» watches,
        // so the app can tell that this item is already watched (2026-11-23).
        itemCode: offer.chainItemcode ?? null,
        // The middle level: a third level alone («Light», «Φρέσκο») needs its
        // parent to make sense; «Άλλα» says nothing, so its group instead.
        aisle: place?.sub && !place.sub.startsWith('Άλλ') ? place.sub : place?.cat ?? null,
      },
      // Offer rows become cards; shelf rows stay a plain chain + price, the
      // «Κανονική τιμή» line the website draws for chains with no offer.
      // Rows of the offer's OWN chain are dropped: a product can hold a web and
      // a leaflet offer at one chain (Discount.source), and the page then listed
      // «Μασούτης 4,84 €» twice, both «Φθηνότερα» (seen 2026-11-13). The stored
      // comparison count already ignores them (lib/comparison-count).
      comparison: (comparison as Array<Record<string, any>>)
        .filter((r) => r.rowType === 'shelf' || r.supermarket !== offer.supermarket)
        .map((r) =>
        r.rowType === 'shelf'
          ? { type: 'shelf', chain: r.supermarket, price: r.price, recordedAt: r.recordedAt, checkedAt: r.checkedAt, name: r.name ? properWords(r.name) : null, code: r.code ?? null, ...(r.member ? { member: r.member } : {}) }
          : { type: 'offer', ...(r.member ? { member: r.member } : {}), deal: { ...toDealCard(r as never), ...(r.otherWeight ? { unit: null } : {}), ...(r.sizeNote ? { size: r.sizeNote } : {}) } },
      ),
      history,
      timeline,
      similar: (similar as never[]).map(toDealCard),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error(`[api/v1] offer unavailable:`, error);
    return fail(500, 'offer unavailable');
  }
}
