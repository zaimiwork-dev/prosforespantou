'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { computeVerdict } from '@/lib/price-verdict';
import { shelfPriceFor, isStandingPrice, SHELF_HISTORY_DAYS } from '@/lib/baseline-price';
import { loadFreshShelfChains } from '@/lib/feed-freshness';
import { offerItemSnapshots, possiblyItemSnapshots } from '@/lib/shelf-comparison';

export interface PricePoint {
  recordedAt: string;
  price: number;
  supermarket: string;
  kind: string | null;
}

export interface PriceHistory {
  points: PricePoint[];
  // Summary stats over the requested window.
  min: number | null;
  max: number | null;
  avg: number | null;
  current: number | null;
  // "Actually cheap?" verdict:
  //   'lowest' = matches or beats the window minimum
  //   'good'   = within ~5% of minimum
  //   'fair'   = below window average but not great
  //   'meh'    = at or above the window average
  //   'high'   = noticeably above average (warn the user)
  verdict: 'lowest' | 'good' | 'fair' | 'meh' | 'high' | null;
  // Percent above the window min (0 when at min). Useful for "↓ X% below average".
  percentAboveMin: number | null;
  daysCovered: number;
  // This chain's current shelf price — "what you normally pay here": its latest
  // `normal` snapshot while its catalog feed is alive (lib/baseline-price).
  // The same number Discount.baselinePrice stores and the comparison sheet's
  // «Κανονική τιμή» rows show. Null without a live shelf price. (Was a 90-day
  // median until 2026-09-16; snapshots are written only on change, so the
  // median lagged every price move.) Kept apart from `avg` on purpose.
  normalPrice: number | null;
  // Which chain the series describes, or null for an unscoped (legacy) call.
  supermarket: string | null;
}

const FALLBACK: PriceHistory = {
  points: [],
  min: null,
  max: null,
  avg: null,
  current: null,
  verdict: null,
  percentAboveMin: null,
  daysCovered: 0,
  normalPrice: null,
  supermarket: null,
};

// Price history for one canonical product AT ONE CHAIN.
//
// `supermarket` should always be the chain whose offer is on screen. Callers
// used to omit it, which pooled every chain into one series — so the chart's
// «Χαμηλότερη» could be a price this store never charged, and the shopper was
// shown another supermarket's low as if it were this one's.
//
// Measured before changing it (.local-scratch/verdict-blend-impact.mjs +
// verdict-loss-breakdown.mjs over 13,675 live offers): scoping per chain
// changes 3,032 verdicts. Notably it corrects ZERO false badges — a
// cross-chain 'lowest' is mathematically also a same-chain 'lowest', since the
// pooled minimum can only be lower. What pooling actually did was the
// opposite: it SUPPRESSED 491 deserved badges whose offer is the cheapest that
// store has charged but looked ordinary beside a rival's price. The cost is
// 880 truthful badges that fall below the 3-point minimum once scoped; those
// return on their own as each chain's history thickens.
//
// Pass supermarket=null only for a deliberate cross-chain view; nothing does
// today, and such a series must not be labelled as one store's prices.
export async function getPriceHistory(
  productId: string | null | undefined,
  // chainItemcode: the offer's own item. A product record can hold several items
  // of one chain; lockstep with recompute-price-verdicts.mjs.
  options: { days?: number; supermarket?: string | null; chainItemcode?: string | null; currentPrice?: number | null; originalPrice?: number | null } = {}
): Promise<PriceHistory> {
  return await Sentry.withServerActionInstrumentation(
    'getPriceHistory',
    { recordResponse: false },
    async () => {
      try {
        if (!productId) return FALLBACK;
        const days = options.days ?? 90;
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        // Every price we hold: «η χαμηλότερη που είχε εδώ» is judged on all of
        // them, everything else on the window.
        const all = possiblyItemSnapshots(await prisma.priceSnapshot.findMany({
          where: {
            productId,
            ...(options.supermarket ? { supermarket: options.supermarket } : {}),
          },
          orderBy: { recordedAt: 'asc' },
          select: { recordedAt: true, price: true, supermarket: true, kind: true, chainItemcode: true },
        }), options.chainItemcode);
        const rows = all.filter((r) => r.recordedAt >= since);

        if (rows.length === 0) return FALLBACK;

        // Shelf price over a longer window, and only for a chain-scoped
        // call: a cross-chain series has no single «normal» price.
        const [shelfSnaps, freshChains] = options.supermarket
          ? await Promise.all([
              prisma.priceSnapshot.findMany({
                where: {
                  productId,
                  supermarket: options.supermarket,
                  kind: 'normal',
                  recordedAt: { gte: new Date(Date.now() - SHELF_HISTORY_DAYS * 86400000) },
                },
                select: { supermarket: true, price: true, recordedAt: true, lastSeenAt: true, chainItemcode: true },
              }),
              loadFreshShelfChains(prisma),
            ])
          : [[], new Map<string, string>()];
        let shelf = shelfPriceFor({ supermarket: options.supermarket, normalSnapshots: offerItemSnapshots(shelfSnaps, options.chainItemcode), freshChains });
        // Same guard as the stored card baseline: a «ΜΟΝΟ» price this chain has
        // charged for months IS the normal price, whatever the catalogue row
        // says — so the two can never disagree (lib/baseline-price).
        if (shelf && options.currentPrice) {
          const monoRows = rows
            .filter((r) => r.kind === 'mono' && r.supermarket === options.supermarket)
            .map((r) => ({ supermarket: r.supermarket, price: r.price, recordedAt: r.recordedAt }));
          if (isStandingPrice({ offerPrice: options.currentPrice, shelfPrice: shelf.price, monoSnapshots: monoRows })) shelf = null;
        }

        const prices = rows.map((r) => r.price);

        // The verdict must judge the price the shopper actually sees. Prefer the
        // explicit offer price; fall back to the latest snapshot only when the
        // caller doesn't pass one. (Judging the last snapshot of a cross-chain
        // series is what produced false "lowest price" badges — see lib/price-verdict.)
        const current = options.currentPrice ?? prices[prices.length - 1];
        const lows = all.map((r) => r.price).filter((p) => p > 0);
        const v = computeVerdict(current, prices, {
          everMin: lows.length ? Math.min(...lows) : null,
          usual: options.originalPrice ?? shelf?.price ?? null,
        });

        return {
          points: rows.map((r) => ({
            recordedAt: r.recordedAt.toISOString(),
            price: r.price,
            supermarket: r.supermarket,
            kind: r.kind ?? null,
          })),
          min: v.min,
          max: v.max,
          avg: v.avg,
          current,
          verdict: v.verdict,
          percentAboveMin: v.percentAboveMin,
          daysCovered: days,
          normalPrice: shelf ? shelf.price : null,
          supermarket: options.supermarket ?? null,
        };
      } catch (error) {
        Sentry.captureException(error);
        return FALLBACK;
      }
    }
  );
}
