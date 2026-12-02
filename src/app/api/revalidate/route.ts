// POST /api/revalidate — «prices changed»: the ingest runs (GitHub Actions and
// the Σκλαβενίτης PC task, src/scripts/lib/revalidate-site.mjs) call this when
// they finish, so every cached list and page tagged 'deals:default' is EXPIRED
// at once and the next visitor gets today's data.
//
// Why expire and not mark stale: unstable_cache is stale-while-revalidate, so
// the first visitor after a quiet spell got the OLD copy. At today's traffic
// that copy could be days old — a tester (2026-12-02) opened an Ariel offer
// and saw 6,59 € «ελέγχθηκε 23/11» while the store had been 9,98 € since that
// morning. `{ expire: 0 }` is the documented form for external callers
// (node_modules/next/dist/docs/…/revalidateTag.md).
//
// Auth: Authorization: Bearer ${CRON_SECRET}.
import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  revalidateTag('deals:default', { expire: 0 });
  return NextResponse.json({ ok: true, expired: ['deals:default'], at: new Date().toISOString() });
}
