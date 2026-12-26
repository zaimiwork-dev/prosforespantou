// POST /api/revalidate — «prices changed»: the ingest runs (GitHub Actions and
// the Σκλαβενίτης PC task, src/scripts/lib/revalidate-site.mjs) call this when
// they finish, then build the main lists again (POST /api/warm-lists).
//
// Two kinds of lists (lib/shared-list):
//   • the main ones, which that job rebuilds within a minute: until then a
//     visitor gets the previous copy at once instead of waiting 10-40 s for the
//     new one (measured 2026-12-22). At most STALE_SECONDS: if the job dies,
//     the next visitor after that waits for today's. At night the job leaves
//     them unbuilt (lib/quiet-hours) and the previous copy may stay for longer.
//   • everything asked for one by one (a search, a shelf): expired at once.
//     Nobody rebuilds those, and an old copy could be days old — a tester
//     (2026-12-02) opened an Ariel offer and saw 6,59 € «ελέγχθηκε 23/11» while
//     the store had been 9,98 € since that morning.
//
// Auth: Authorization: Bearer ${CRON_SECRET}.
import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { isCronCaller } from '@/lib/cron-auth';
import { isQuietHour, QUIET_STALE_SECONDS } from '@/lib/quiet-hours';
import { LISTS_TAG, ON_DEMAND_TAG, STALE_SECONDS } from '@/lib/shared-list';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!isCronCaller(req)) {
    return new Response('Unauthorized', { status: 401 });
  }
  revalidateTag(ON_DEMAND_TAG, { expire: 0 });
  revalidateTag(LISTS_TAG, { expire: isQuietHour() ? QUIET_STALE_SECONDS : STALE_SECONDS });
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
