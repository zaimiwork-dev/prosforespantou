// POST /api/warm-lists { since } — build the main lists now (lib/warm-lists).
// `since` is the moment of the refresh (ms since 1970, from /api/revalidate).
// Answers with the lists that are still older than that: ask again until none.
//
// Why each old list is marked again: a list whose build began before the
// refresh and ended after it holds the old prices, but Next takes it for a new
// one and would keep it for hours. Two imports that end together do that.
//
// Auth: Authorization: Bearer ${CRON_SECRET}.
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listTag, STALE_SECONDS } from '@/lib/shared-list';
import { warmLists } from '@/lib/warm-lists';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({ since: z.number().int().positive() });

export async function POST(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: 'since: ms since 1970' }, { status: 400 });
  const t0 = Date.now();
  const built = await warmLists();
  const old = Object.keys(built).filter((name) => built[name] < body.data.since);
  for (const name of old) revalidateTag(listTag(name), { expire: STALE_SECONDS });
  return NextResponse.json({ ok: true, ms: Date.now() - t0, lists: Object.keys(built).length, old });
}
