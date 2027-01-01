// GET /api/v1/meta — the lists the app builds its filters and chain screens
// from: chains (with logo and leaflet link), departments, and live counts.
// The app keeps no copy of these, so adding a chain on the server reaches
// installed apps without an update.
import * as Sentry from '@sentry/nextjs';
import { ACTIVE_SUPERMARKETS, CATEGORIES } from '@/lib/constants';
import { getDealCounts } from '@/actions/get-deal-counts';
import { SITE_ORIGIN } from '@/lib/api/deal-card';
import { ok, fail, rateLimited } from '@/lib/api/respond';

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  try {
    const counts = await getDealCounts();
    return ok({
      chains: ACTIVE_SUPERMARKETS.map((s) => ({
        id: s.id,
        name: s.name,
        short: s.short,
        color: s.color,
        bg: s.bg,
        logoUrl: s.logo ? `${SITE_ORIGIN}/logos/${s.logo}` : null,
        leafletUrl: s.leafletUrl ?? null,
        offers: counts.bySupermarket[s.id] ?? 0,
      })),
      categories: CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({
        id: c.id,
        label: c.label,
        full: c.full ?? c.id,
        offers: counts.byCategory[c.id] ?? 0,
        // Per store, for counts in the shopper's own stores.
        byChain: counts.byCategoryChain?.[c.id] ?? {},
      })),
      total: counts.total,
      // Kill switch for the app's anonymous statistics (same Vercel variable as
      // the website, lib/analytics-mode.js). The app sends id-less events
      // without consent only while this is true; mobile/src/lib/analytics.ts.
      analytics: { anonymous: process.env.NEXT_PUBLIC_ANON_ANALYTICS === '1' },
    }, counts.total === 0 ? null : undefined); // without counts the stores are still right, for this phone only
  } catch (error) {
    Sentry.captureException(error);
    console.error(`[api/v1] meta unavailable:`, error);
    return fail(500, 'meta unavailable');
  }
}
