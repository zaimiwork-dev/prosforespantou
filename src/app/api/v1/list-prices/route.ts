// GET /api/v1/list-prices?ids=<uuid>,<uuid>,… — for each offer on the app's
// shopping list: its chain, current price, whether it is still on, and its
// price at the other chains (the rows its comparison sheet shows: offers and
// «Κανονική τιμή» shelf prices). The app turns this into «σε ποιο κατάστημα
// βγαίνει φθηνότερα η λίστα» with the shared lib/list-basket, as the website
// does. Unknown ids are simply absent from `items`.
//
// ?items=<chain>:<code>,… (added 2026-12-31): the list's lines that are no offer,
// a store's item at its regular price; answered under «shelf:<chain>:<code>», the
// id the app gives them. Until then the comparison left them out without a word
// («Έχει τα 10 από τα 12» at the very store they were picked from).
//
// Cached at the edge like the other read endpoints (5 min): the app sends the
// ids sorted, so the same list asks the same URL.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { loadListPrices, loadShelfListPrices } from '@/lib/list-prices';
import { ok, fail, param, rateLimited, timed } from '@/lib/api/respond';

const Ids = z.array(z.string().uuid()).max(100);
const Items = z.array(z.string().regex(/^[a-z]{2,20}:[A-Za-z0-9_.-]{1,64}$/)).max(100);
const list = (url: URL, name: string) => [...new Set((param(url, name) ?? '').split(',').filter(Boolean))];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ids = Ids.safeParse(list(url, 'ids'));
  const refs = Items.safeParse(list(url, 'items'));
  if (!ids.success || !refs.success || ids.data.length + refs.data.length === 0) return fail(400, 'invalid ids');
  if (rateLimited(req, 'list-prices')) return fail(429, 'too many requests');

  try {
    const t0 = performance.now();
    const [offers, shelf] = await Promise.all([
      loadListPrices(prisma, ids.data),
      loadShelfListPrices(prisma, refs.data.map((r) => ({ chain: r.slice(0, r.indexOf(':')), code: r.slice(r.indexOf(':') + 1) }))),
    ]);
    const items = { ...offers, ...Object.fromEntries(Object.entries(shelf).map(([ref, p]) => [`shelf:${ref}`, p])) };
    return timed(ok({ items }), { db: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] list-prices unavailable:', error);
    return fail(500, 'list prices unavailable');
  }
}
