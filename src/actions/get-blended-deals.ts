'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { LIST_COLUMNS } from '@/lib/api/deal-card';
import { activePublicDealWhere, knownStores } from '@/lib/public-deal-filters';
import { filed } from '@/lib/display-category';
import { inDepartments } from '@/lib/shelf-department';
import { blendStreams, MINE_SHARE } from '@/lib/personal-feed';
import { sharedList } from '@/lib/shared-list';
import { DEPARTMENTS } from '@/lib/categories';
import { TOO_MANY_CALLS, tooManyCalls } from '@/lib/action-limit';

// The default /deals view for a shopper who has ticked their chains (W4b,
// 2026-09-16). Their stores used to be a `where supermarket in (mine)` clause,
// which hid 97% of the catalogue from an ΑΒ+Lidl shopper — see the note above
// blendStreams in lib/personal-feed.ts for the measurements.
//
// Two hot-ordered streams (their chains / everyone else) with independent
// cursors, blended one-for-one. The streams partition the live set, so
// `mineOffset + restOffset` is exactly how many rows the shopper has seen and
// `total` is still the count of everything.
//
// Only the merchandising sort ('hot') blends: on «Τιμή: χαμηλή → υψηλή» a
// blended list would not be sorted at all, so DealsClient asks for a plain
// all-chain query there instead.

const HOT_ORDER = [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }] as const;

const MAX_OFFSET = 20_000; // ≈ the whole live set; keeps a crafted cursor bounded

const PAGE = 24; // as DealsClient asks

const schema = z.object({
  stores: z.array(z.string().min(1).max(40)).min(1).max(10),
  category: z.enum(['all', ...DEPARTMENTS]).default('all'),
  limit: z.number().int().min(1).max(48).default(PAGE),
  mineOffset: z.number().int().min(0).max(MAX_OFFSET).default(0),
  restOffset: z.number().int().min(0).max(MAX_OFFSET).default(0),
});

async function blend(stores: string[], category: string, limit: number, mineOffset: number, restOffset: number) {
  const now = new Date();
  const where: any = category === 'all' ? activePublicDealWhere(now) : inDepartments(activePublicDealWhere(now), [category]);

  const mineTake = Math.max(1, Math.round(limit * MINE_SHARE));
  const [mine, rest, total] = await Promise.all([
    prisma.discount.findMany({
      where: { ...where, supermarket: { in: stores } },
      select: LIST_COLUMNS,
      orderBy: HOT_ORDER as any,
      take: mineTake,
      skip: mineOffset,
    }),
    // Over-fetched to a full page on purpose: once the shopper's own chains
    // run out (ΑΒ+Lidl is 471 rows ≈ 39 pages), the rest of the market has
    // to fill the page alone.
    prisma.discount.findMany({
      where: { ...where, supermarket: { notIn: stores } },
      select: LIST_COLUMNS,
      orderBy: HOT_ORDER as any,
      take: limit,
      skip: restOffset,
    }),
    prisma.discount.count({ where }),
  ]);

  const { deals, mineUsed, restUsed } = blendStreams(filed(mine), filed(rest), limit);
  const nextMine = mineOffset + mineUsed;
  const nextRest = restOffset + restUsed;
  return {
    deals,
    total,
    mineOffset: nextMine,
    restOffset: nextRest,
    hasMore: nextMine + nextRest < total,
  };
}

// The first page is the same for every shopper with the same chains, and kept until the prices
// change (lib/shared-list). The pages after it have an address of their own each (two cursors):
// kept, every one of them was a list hardly anybody asked for again.
const firstPage = sharedList('deals-blended:v4', (stores: string[], category: string) => blend(stores, category, PAGE, 0, 0));

export async function getBlendedDeals(input: unknown) {
  return await Sentry.withServerActionInstrumentation('getBlendedDeals', { recordResponse: false }, async () => {
    if (await tooManyCalls('blend')) throw new Error(TOO_MANY_CALLS);
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { deals: [], total: 0, mineOffset: 0, restOffset: 0, hasMore: false };

    const { stores, category, limit, mineOffset, restOffset } = parsed.data;
    try {
      const known = knownStores(stores);
      return limit === PAGE && mineOffset === 0 && restOffset === 0
        ? await firstPage(known, category)
        : await blend(known, category, limit, mineOffset, restOffset);
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching blended deals:', error);
      return { deals: [], total: 0, mineOffset, restOffset, hasMore: false };
    }
  });
}
