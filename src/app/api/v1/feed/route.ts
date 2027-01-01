// GET /api/v1/feed[?chains=ab,lidl][&cats=<dept>,<dept>] — the app's home as
// an ordered list of rails, so a shopper finds offers by scrolling:
//
//   { total, sections: [{ id, title, subtitle, seeAll, deals: DealCard[] }] }
//
// Titles, order and which rails exist are decided HERE, not in the app: an
// installed app cannot be forced to update, so a rail can be added, renamed or
// dropped on the server and every phone shows it on its next open. The app
// draws any section it is given; `seeAll` holds /api/v1/deals parameters for
// its «Όλες» link (null = no link).
//
// `chains` are the shopper's stores, `cats` the departments their own phone
// has seen them look at most (lib/interest in the app, kept on the device and
// only with consent). Nothing about the shopper is stored by this endpoint.
// Rules for each rail: lib/feed-sections + actions/get-feed.
import * as Sentry from '@sentry/nextjs';
import { after } from 'next/server';
import { z } from 'zod';
import { getFeed } from '@/actions/get-feed';
import { toDealCard } from '@/lib/api/deal-card';
import { ok, fail, param, rateLimited, timed } from '@/lib/api/respond';
import { isFirstHour } from '@/lib/quiet-hours';
import { athensDay } from '@/lib/shared-list';

export const maxDuration = 60; // for the new day's lists below

// A new day is a new copy of every list (lib/shared-list), and the import that
// builds them comes after 05:00: until then the first visitor of Προσφορές, the
// website's home or the search built his own. The timer's first call after
// midnight does it now, once per server; the answer does not wait for it.
let readyDay = '';
async function buildNewDay() {
  const day = athensDay();
  if (readyDay === day) return;
  readyDay = day;
  try {
    await (await import('@/lib/warm-lists')).warmLists();
  } catch (error) {
    readyDay = '';
    Sentry.captureException(error);
  }
}

const Query = z.object({
  chains: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  cats: z.string().max(400).optional(),
  // only=1: «Μόνο τα καταστήματά μου» — every rail keeps only `chains` (2026-12-02).
  only: z.enum(['1']).optional(),
  // v=2: the 2026-12-15 home (lib/feed-sections HOME_V2_TITLES). Without it,
  // installed older apps and the weekly email get the rails they know.
  v: z.enum(['2']).optional(),
  // ping=1: the timer that keeps the app awake (src/scripts/ensure-keep-awake.mjs):
  // everything is built as for a phone, the answer is one line.
  ping: z.enum(['1']).optional(),
});

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  const url = new URL(req.url);
  const parsed = Query.safeParse({ chains: param(url, 'chains'), cats: param(url, 'cats'), only: param(url, 'only'), v: param(url, 'v'), ping: param(url, 'ping') });
  if (!parsed.success) return fail(400, 'invalid query');

  try {
    const t0 = performance.now();
    const { total, sections } = await getFeed({
      chains: parsed.data.chains?.split(','),
      interests: parsed.data.cats?.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4),
      only: parsed.data.only === '1',
      layout: parsed.data.v === '2' ? 'v2' : undefined,
    });
    const t1 = performance.now();
    if (sections.length === 0) return fail(500, 'feed unavailable');
    if (parsed.data.ping) {
      if (isFirstHour()) after(buildNewDay);
      return timed(ok({ total }, null), { data: t1 - t0 });
    }
    const body = {
      total,
      sections: sections.map(({ rows, ...s }) => ({ ...s, deals: rows.map((r) => toDealCard(r as never)) })),
    };
    // `data` = the cached pools (should be a few ms when they are found).
    return timed(ok(body), { data: t1 - t0, cards: performance.now() - t1 });
  } catch (error) {
    Sentry.captureException(error);
    console.error(`[api/v1] feed unavailable:`, error);
    return fail(500, 'feed unavailable');
  }
}
