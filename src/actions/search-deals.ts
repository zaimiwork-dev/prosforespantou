'use server';

import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import * as Sentry from "@sentry/nextjs";
import { headers } from 'next/headers';
import { checkRateLimit } from '@/lib/rate-limit';
import { departmentsNamed, expandSearch, isStrongMatch, rankSearchScored, thingWords } from '@/lib/search-rank';
import { parseQuery, vocabularyOf, type ParsedQuery } from '@/lib/search-query';
import { FEW, widening } from '@/lib/search-steps';
import { hotPoints } from '@/lib/list-order';
import { insteadOf, knownWords, searchedAsShown } from '@/lib/catalog-search';
import { withPublicDealVisibility } from '@/lib/public-deal-filters';
import { getSuggestIndex } from '@/actions/get-suggest-index';
import { planTypeFacets, typeOf, type TypeFacet } from '@/lib/search-facets';
import { collapseSameItem } from '@/lib/search-same-item';
import { filed } from '@/lib/display-category';
import { departmentOf } from '@/lib/shelf-department';

type LightRow = { id: string; supermarket: string | null; itemCode: string | null; price: number | null; productName: string | null; description: string | null; category: string | null; hotScore: number | null; ptype: string | null };

// The shopper's own stores (app, «all stores, mine first»): a matching offer
// there ranks a little higher — a tie-breaker, not a filter. Two testers'
// «Πιο σχετικά» led with stores they never visit (persona test round 2).
const PREFER_BONUS = 8;

// Stage 1 — broad candidate recall in SQL (substring LIKE across all
// spellings). Deliberately over-fetches and orders by hotScore: the old
// version capped at 50 ordered by EXPIRY, so near-expiring soaps could
// crowd actual milk out of the window before ranking ever happened.
//
// Each row is normalised ONCE: name, description and category joined
// with a separator no search term can contain, one f_unaccent(lower()),
// LIKE ANY over the spellings. That exact expression is indexed
// (GIN trigram `discounts_search_trgm`, src/scripts/ensure-search-index.mjs),
// so Postgres reads only the rows that contain the word: ~100 ms → 2–15 ms
// (2026-11-22). The expression here and in the script must stay
// identical, or the index is silently not used. f_unaccent is an
// IMMUTABLE wrapper of unaccent (indexes refuse STABLE functions).
//
// The spellings come from expandSearch()/parseQuery(), already lower-case,
// without accents and with «ς» as «σ» (normalizeSearchText), so they are
// passed as they are; translate(…,'ς','σ') gives the row side the same fold —
// Postgres lower('Σ') = 'σ' but stored names keep a final «ς».
const ROW_TEXT = Prisma.sql`translate(public.f_unaccent(lower(product_name || ' ¦ ' || COALESCE(description, '') || ' ¦ ' || COALESCE(category, ''))), 'ς', 'σ')`;

// Several words (persona test 2026-12-02): each word must appear somewhere, in
// any order ('all'); 'any' is the fallback when that finds too little. A query
// of only numbers keeps the old one-phrase match.
const OWN_TEXT = Prisma.sql`translate(public.f_unaccent(lower(product_name || ' ¦ ' || COALESCE(description, ''))), 'ς', 'σ')`;
function wordClause(variants: string[]) {
  const like = variants.map((v) => `%${v}%`);
  const found = Prisma.sql`${ROW_TEXT} LIKE ANY (${like}::text[])`;
  // «γάλα» stands inside «Γαλακτοκομικά»: then the name or the description must
  // have it (the indexed condition above still picks the rows).
  const named = departmentsNamed(variants);
  if (named === null) return found;
  return Prisma.sql`(${found} AND (${OWN_TEXT} LIKE ANY (${like}::text[]) OR category = ANY (${named}::text[])))`;
}

function matchClause(query: string, parsed: ParsedQuery, mode: 'all' | 'any') {
  if (parsed.words.length === 0) {
    return Prisma.sql`${ROW_TEXT} LIKE ANY (${expandSearch(parsed.raw).map((t) => `%${t}%`)}::text[])`;
  }
  const parts = parsed.words.map((w) => wordClause(w.variants));
  return Prisma.join(parts, mode === 'all' ? ' AND ' : ' OR ');
}

// supermarket: one store (the site's store pages) or several (the app's
// «Μόνο τα καταστήματά μου», 2026-12-02).
type Stores = string | string[] | undefined;
async function recall(query: string, parsed: ParsedQuery, supermarket: Stores, mode: 'all' | 'any'): Promise<LightRow[]> {
  const stores = supermarket == null ? [] : Array.isArray(supermarket) ? supermarket : [supermarket];
  const supermarketClause = stores.length > 0 ? Prisma.sql`AND supermarket = ANY (${stores}::text[])` : Prisma.empty;
  const idLimit = stores.length > 0 ? 400 : 300;
  // Only what the ranking reads comes back here (SearchableDeal).
  const rows = await prisma.$queryRaw<LightRow[]>`
    SELECT id, supermarket, chain_itemcode AS "itemCode", discounted_price AS price, product_name AS "productName", description, category, hot_score AS "hotScore",
      (SELECT concat_ws('/', p.browse_cat, p.browse_sub, p.browse_leaf) FROM products p WHERE p.id = discounts.product_id) AS ptype
    FROM discounts
    WHERE is_active = true
      AND valid_until > NOW()
      AND (supermarket IS DISTINCT FROM 'mymarket' OR original_price IS NOT NULL OR description IS NOT NULL)
      ${supermarketClause}
      AND (${matchClause(query, parsed, mode)})
    ORDER BY hot_score DESC, id
    LIMIT ${idLimit}
  `;
  // Ranked by the product's shelf, as everywhere (lib/display-category).
  return rows.map((r) => {
    const [cat, sub] = (r.ptype ?? '').split('/');
    return { ...r, category: departmentOf(cat, sub, r.category) };
  });
}

// All words; then, when that finds little, any word (ranked below, a missing
// word costs in lib/search-rank).
async function recallBoth(query: string, parsed: ParsedQuery, supermarket?: Stores): Promise<LightRow[]> {
  const rows = await recall(query, parsed, supermarket, 'all');
  // Only to fill out real matches, never instead of them: «ΚΑΦΕ ΛΟΥΜΙΔΗ» with no
  // Λουμίδης offer showed Nescafé capsules (persona test round 2) — no match at
  // all must reach the app's «not on offer → the products» view.
  if (rows.length === 0 || rows.length >= FEW || parsed.words.length < 2) return rows;
  const seen = new Set(rows.map((r) => r.id));
  // «γάλα φρέσκο»: other milks, not other fresh things.
  const things = thingWords(parsed);
  if (things.length > 0) {
    const thing = things.map((w) => w.text).join(' ');
    const found = rankSearchScored(thing, await recall(query, { ...parsed, words: things }, supermarket, 'all'));
    return [...rows, ...found.filter((r) => isStrongMatch(r.score, found[0].score, r.plain) && !seen.has(r.deal.id)).map((r) => r.deal)];
  }
  return [...rows, ...(await recall(query, parsed, supermarket, 'any')).filter((r) => !seen.has(r.id))];
}

// The website and the older callers: the cards only.
export async function searchDeals(query: string, supermarket?: string | string[], prefer: string[] = []) {
  return (await searchDealsFaceted(query, supermarket, prefer)).rows;
}

// Offers returned: the most relevant ones, or everything of one kind when the
// shopper picked it (a chip «Φέτα (92)» must open 92, site test 2026-12-22).
const PAGE = 60;
const KIND_PAGE = 200;
// Each word is matched in ~4 spellings: a pasted page of text became thousands
// of LIKE patterns (the catalogue search stops at the same length).
const MAX_QUERY = 120;

// total: how many were found for this view, shown or not.
// type: one «what kind?» key from `facets` (lib/search-facets) — only results of
// that kind. facets always describe the whole candidate set, not the filtered
// page, so the chips stay put while one is chosen.
// searchedAs: no product anywhere has all the words, so these were looked for
// instead («σαρδέλα κονσέρβα» → «σαρδέλα»); then no result is a full match.
export async function searchDealsFaceted(typed: string, supermarket?: string | string[], prefer: string[] = [], type?: string) {
  return await Sentry.withServerActionInstrumentation('searchDeals', { recordResponse: true }, async () => {
    type Strong = Prisma.DiscountGetPayload<{ include: { store: true; leaflet: true; product: true } }> & { strongMatch: boolean };
    const none = { rows: [] as Strong[], facets: [] as TypeFacet[], total: 0, searchedAs: null as string | null };
    const query = typeof typed === 'string' ? typed.trim().slice(0, MAX_QUERY) : '';
    if (query.length < 2) return none;
    // As many as /api/v1/search allows (lib/api/respond).
    const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!checkRateLimit(`search-deals:${ip}`, 120, 60_000)) return none;

    try {
      // As typed, in the packs' words, then with the spelling corrected
      // against the words of today's offers (lib/search-steps).
      let { rows: light, queries } = await widening<LightRow>(query, {
        run: (q, parsed) => recallBoth(q, parsed, supermarket),
        idOf: (r) => r.id,
        asDeal: (r) => r,
        vocabulary: async () => vocabularyOf((await getSuggestIndex()).terms),
        known: knownWords,
      });
      // No offer, and no product in any store has all the words either: the
      // most telling of them. With such a product the answer stays empty and the
      // app shows it at its normal price.
      const searchedAs = light.length === 0 ? await insteadOf(query, supermarket == null ? undefined : [supermarket].flat()) : null;
      if (searchedAs) {
        queries = [searchedAs];
        light = await recallBoth(searchedAs, parseQuery(searchedAs), supermarket);
      }
      if (light.length === 0) return none;

      // Stage 2 — relevance ranking (word match > prefix > substring, query
      // category intent, sizes, hotScore as tiebreak). See src/lib/search-rank.ts.
      // Ranked on the light rows, so the full rows (with store, leaflet and
      // product) are fetched for the 60 that are returned, not for all 300
      // candidates — that fetch was the larger half of the search time.
      const preferred = new Set(prefer);
      // One card per store item: its website and leaflet rows fold into one
      // (lib/search-same-item), before the chips count and the 60 are cut.
      const found = rankSearchScored(queries, light, preferred.size > 0 ? (d) => (d.supermarket && preferred.has(d.supermarket) ? PREFER_BONUS : 0) : undefined);
      if (found.length === 0) return none;
      // Of the real matches, what people buy first (lib/list-order). Only the
      // order: how well each one matches («strong») is judged without it, and the
      // rest (another thing «με φέτα») must not climb.
      const asked = parseQuery(queries[0]);
      const want = hotPoints(found.filter((r) => isStrongMatch(r.score, found[0].score, r.plain)).map((r) => r.deal), asked.words.length + asked.numbers.length);
      const place = (r: (typeof found)[number]) => r.score + (want.get(r.deal.id) ?? 0);
      const { rows: all, ids: foldedIds } = collapseSameItem([...found].sort((a, b) => place(b) - place(a)));
      // The kind of every ranked candidate (not only the 60 shown), then the filter.
      const kinds = all.map((r) => typeOf(r.deal));
      const { facets, pool } = planTypeFacets(kinds, all.map((r) => isStrongMatch(r.score, found[0].score, r.plain)));
      // A type filter keeps what the chip counted: the same pool, that kind.
      const matched = type ? all.filter((_, i) => pool[i] && kinds[i]?.key === type) : all;
      const total = matched.length;
      const ranked = matched.slice(0, type ? KIND_PAGE : PAGE);
      const topIds = ranked.map((r) => r.deal.id);
      if (topIds.length === 0) return { ...none, facets, total };
      // About as good as the best match (lib/search-rank isStrongMatch); the
      // app's price sorts keep these first. The website ignores it.
      const best = Math.max(...ranked.map((r) => r.score));
      const strong = new Set(ranked.filter((r) => !searchedAs && isStrongMatch(r.score, best, r.plain)).map((r) => r.deal.id));

      const full = await prisma.discount.findMany({
        where: withPublicDealVisibility({ id: { in: topIds } }),
        include: { store: true, leaflet: true, product: true },
      });
      const byId = new Map(filed(full).map((row) => [row.id, row]));
      // The folded rows' sources (web + leaflet) on the one card.
      const foldedSources = new Map<string, string[]>();
      const extra = topIds.flatMap((id) => (foldedIds.get(id) ?? []).filter((x) => x !== id));
      if (extra.length > 0) {
        const others = await prisma.discount.findMany({ where: withPublicDealVisibility({ id: { in: extra } }), select: { id: true, source: true } });
        const sourceOf = new Map(others.map((o) => [o.id, o.source]));
        for (const id of topIds) {
          const group = foldedIds.get(id) ?? [];
          if (group.length < 2) continue;
          const own = byId.get(id)?.source;
          foldedSources.set(id, [...new Set([own, ...group.map((x) => sourceOf.get(x))].filter((x): x is string => !!x))]);
        }
      }
      const rows = topIds.flatMap((id) => {
        const row = byId.get(id);
        if (!row) return [];
        const sources = foldedSources.get(id);
        return [{ ...row, strongMatch: strong.has(id), ...(sources ? { sources } : {}) }];
      });
      return { rows, facets, total, searchedAs: searchedAsShown(query, searchedAs) };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error searching deals:', error);
      throw new Error('Failed to search deals');
    }
  });
}
