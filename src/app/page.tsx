import { getTopDeals, getEndingSoonDeals, getWeeklyEssentials } from "@/actions/get-active-deals";
import { getDealCounts } from "@/actions/get-deal-counts";
import HomeClient from "@/components/HomeClient";

// The homepage is the same HTML for every visitor (everything personal is a
// post-hydration client fetch), so let Next cache it. It used to await
// isAdminAuthenticated() here — a cookie read that forced dynamic rendering
// (`no-store`) on the most-visited page and put a serverless cold start
// (measured 5.7 s TTFB) in front of every first visit. The admin check now
// happens lazily, only when the hidden double-click trigger fires.
// Every import and every admin action that changes offers refreshes the lists
// below, and the page with them. The hour is only a safety net: at 300 s a page
// that people keep opening was built 288 times a day, ~1.2 s of computing each,
// and Vercel's free plan has 4 hours a month (2027-01-01). Offers that end
// meanwhile are taken out in the browser (HomeClient).
export const revalidate = 3600;

// One address for the home page, whatever ?utm_… or ?fbclid it was opened with.
export const metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const [counts, essentials, topDeals, endingSoon] = await Promise.all([
    getDealCounts(),
    getWeeklyEssentials({ forPage: true }),
    getTopDeals(20), // two-row carousel needs the doubled pool
    getEndingSoonDeals(10),
  ]);

  // The actions answer a failed read with nothing. Kept as the page, every visitor
  // saw «0 προσφορές» for five minutes; an error here makes Next keep the previous
  // page and try again within 30 seconds. A build has no previous page, and must
  // pass on a computer without the database.
  if ((counts.total === 0 || topDeals.length === 0) && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("Home page: the offers could not be read");
  }

  const initial = {
    total: counts.total,
    counts,
    essentials,
    topDeals,
    endingSoon,
  };

  return <HomeClient initial={initial} />;
}
