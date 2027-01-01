'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { loadLiveOffers } from '@/lib/live-offers';
import { buildSuggestIndex, type SuggestIndex } from '@/lib/suggest';
import { CATEGORIES } from '@/lib/constants';
import { sharedList } from '@/lib/shared-list';
import { properWords } from '@/lib/proper-words';

// Department id → the short label the app and the site print on chips.
const LABELS: Record<string, string> = Object.fromEntries(
  (CATEGORIES as { id: string; label: string }[]).map((c) => [c.id, c.label]),
);

// What is kept is the BUILT index (a few thousand phrases, ~165 KB), not the
// offers. Refreshed after an import like every shared list.
const loadIndex = sharedList(
  'suggest-index:v4',
  async (): Promise<SuggestIndex> => {
    const rows = await loadLiveOffers();
    // What other people searched and found something for (statistics the app
    // collects only with consent). One count per distinct session — a session
    // missing counts as its day — so one person repeating does not dominate;
    // buildSuggestIndex then drops what too few people searched.
    let searches: { query: string; sessions: number }[] = [];
    try {
      searches = await prisma.$queryRaw<{ query: string; sessions: number }[]>`
        SELECT lower(query) AS query, count(DISTINCT coalesce("sessionId", "createdAt"::date::text))::int AS sessions
        FROM click_events
        WHERE "eventType" = 'search' AND "resultCount" > 0 AND query IS NOT NULL
          AND "createdAt" > now() - interval '120 days'
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 5000`;
    } catch (error) {
      // Typeahead works without it; never let it take the suggestions down.
      Sentry.captureException(error);
    }
    // «Δωδωνη» and «ΔΩΔΩΝΗ» are one word here, written properly (lib/proper-words).
    return buildSuggestIndex(rows.map((r) => ({ ...r, productName: properWords(r.productName) })), LABELS, searches);
  },
  { warmed: true, inMemory: true },
);

// Kept in the server's memory: a shopper's keystrokes arrive a second apart,
// and suggest()'s memo of normalised terms is keyed on this very object. Before
// that, every keystroke read 13k rows again (700-900 ms, 2026-11-15).
export async function getSuggestIndex(): Promise<SuggestIndex> {
  return await Sentry.withServerActionInstrumentation('getSuggestIndex', { recordResponse: false }, async () => loadIndex());
}
