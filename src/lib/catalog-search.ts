// Catalogue search, shared by the website's /catalog (actions/get-catalog-
// products) and the app's «Όλα τα προϊόντα» list (actions/get-product-list,
// 2026-12-16): which products match the words typed, and in what order.
// Server-only (database); not a 'use server' file, so nothing here is callable
// from a browser.
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { expandSearch, makeScorer, normalizeSearchText, lacksAskedFreeFrom } from '@/lib/search-rank';
import { correctQuery, parseQuery, vocabularyOf, type ParsedQuery } from '@/lib/search-query';
import { getSuggestIndex } from '@/actions/get-suggest-index';

export type RecallOptions = {
  scope: 'withImage' | 'all';
  mode: 'catalog' | 'offers';
  supermarket?: string;
  chains?: string[];
  candidateLimit: number;
};

/**
 * Recall for a catalogue search: ids of the products whose name or brand has
 * every word typed (any word as the fallback for 2+ words with few hits), the
 * best placed first, and the queries used — the typed one, plus its spelling
 * correction when little or nothing was found. Shared by getCatalogProducts and
 * the app's «Όλα τα προϊόντα» list (actions/get-product-list, 2026-12-16).
 */
export async function recallCatalogSearch(q: string, o: RecallOptions): Promise<{ ids: string[]; queries: string[] }> {
  const imageClause = o.scope === 'withImage'
    ? Prisma.sql`AND p.image_url IS NOT NULL`
    : Prisma.empty;
  const productSupermarketClause = o.mode === 'catalog' && o.supermarket && o.supermarket !== 'all'
    ? Prisma.sql`AND (p.supermarket = ${o.supermarket}
        OR EXISTS (SELECT 1 FROM chain_product_mappings sm WHERE sm.product_id = p.id AND sm.supermarket = ${o.supermarket}))`
    : Prisma.empty;
  // Final-sigma folding — see search-deals.ts / normalizeSearchText. The
  // spellings are already normalized (lib/search-query).
  const nameNorm = Prisma.sql`translate(unaccent(lower(p.name)), 'ς', 'σ')`;
  const brandNorm = Prisma.sql`translate(unaccent(lower(COALESCE(p.brand, ''))), 'ς', 'σ')`;
  const likeAny = (variants: string[]) => variants.slice(0, 12).map((v) => `%${v}%`);
  const barcode = /^\d{6,14}$/.test(q) ? Prisma.sql` OR COALESCE(p.barcode, '') LIKE ${'%' + q + '%'}` : Prisma.empty;
  const chainsClause = o.chains?.length
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM chain_product_mappings m WHERE m.product_id = p.id AND m.supermarket = ANY (${o.chains}::text[]))`
    : Prisma.empty;

  // Several words, any order (lib/search-query, persona test 2026-12-02):
  // every word somewhere in the name or brand ('all'), or any word as the
  // fallback; a query of only numbers keeps the old one-phrase match.
  const findIds = async (query: string, parsed: ParsedQuery, how: 'all' | 'any') => {
    const parts = parsed.words.length > 0
      ? parsed.words.map((w) => Prisma.sql`(${nameNorm} LIKE ANY (${likeAny(w.variants)}::text[]) OR ${brandNorm} LIKE ANY (${likeAny(w.variants)}::text[]))`)
      : [Prisma.sql`(${nameNorm} LIKE ANY (${likeAny(expandSearch(query))}::text[]) OR ${brandNorm} LIKE ANY (${likeAny(expandSearch(query))}::text[]))`];
    // Which candidates reach the ranking: names where a WORD starts with
    // the (first) query word first («Γάλα …», «… Γάλα …»), then the rest.
    // Ordered by updated_at alone, «γάλα» (thousands of matches:
    // «γάλακτος» in every chocolate) kept an arbitrary 700.
    const head = parsed.words[0]?.text ?? normalizeSearchText(query);
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id
      FROM products p
      WHERE p.merged_into IS NULL
        ${imageClause}
        ${productSupermarketClause}
        ${chainsClause}
        AND (${Prisma.join(parts, how === 'all' ? ' AND ' : ' OR ')}${barcode})
      ORDER BY (${nameNorm} LIKE ${head + '%'} OR ${nameNorm} LIKE ${'% ' + head + '%'}) DESC,
        p.updated_at DESC
      LIMIT ${o.candidateLimit}
    `;
    return rows.map((r) => r.id);
  };
  const findBoth = async (query: string, parsed: ParsedQuery) => {
    const ids = await findIds(query, parsed, 'all');
    // Only to fill out real matches, never instead of them (see search-deals).
    if (ids.length === 0 || ids.length >= 8 || parsed.words.length < 2) return ids;
    return [...new Set([...ids, ...(await findIds(query, parsed, 'any'))])];
  };

  const parsed = parseQuery(q);
  const queries = [q];
  let ids = await findBoth(q, parsed);
  // Little or nothing: a typo («nescfe», «απορυπαντικο»)? Corrected
  // against today's offer words; both spellings' results are ranked.
  if (ids.length < 8 && parsed.words.length > 0) {
    const fixed = correctQuery(parsed, vocabularyOf((await getSuggestIndex()).terms));
    if (fixed) {
      queries.push(fixed);
      ids = [...new Set([...ids, ...(await findBoth(fixed, parseQuery(fixed)))])];
    }
  }
  return { ids, queries };
}

export type RankableCatalogRow = {
  name: string;
  brand: string | null;
  unitInfo: string | null;
  updatedAt: Date | string;
  discounts: { productName?: string | null; description?: string | null; category?: string | null; hotScore?: number | null }[];
};

/** How well each row matches (rows scoring 0 are dropped), best first; ties: on offer, then newest. */
export function rankCatalogRows<T extends RankableCatalogRow>(queries: string[], rows: T[]): { p: T; score: number }[] {
  const scorers = queries.map((q) => makeScorer(q)).filter((f): f is NonNullable<typeof f> => f !== null);
  if (scorers.length === 0) return [];
  // The free-from rule always from the query as typed (lib/search-rank).
  // Checked against the name the row SHOWS too (the offer's, lib/api/
  // product-row): Σκλαβενίτης' regular «Πένες Τρικολόρε» sat on the
  // «Πέννε … Χωρίς Γλουτένη» product record and showed for «gluten free».
  const scoreOf = (d: Parameters<(typeof scorers)[number]>[0], shown: string) =>
    (lacksAskedFreeFrom(queries[0], normalizeSearchText(d.productName)) || lacksAskedFreeFrom(queries[0], normalizeSearchText(shown))
      ? 0
      : Math.max(...scorers.map((f) => f(d))));
  return rows
    .map((p) => {
      const offer = p.discounts[0] ?? null;
      const score = scoreOf({
        productName: p.name,
        description: [p.brand, p.unitInfo, offer?.description].filter(Boolean).join(' '),
        category: offer?.category ?? null,
        hotScore: offer?.hotScore ?? 0,
      }, offer?.productName || p.name);
      return { p, score };
    })
    .filter((x) => x.score > 0)
    // How well it matches first, THEN on offer: «offers first» put
    // «Μελιτζάνες Ιμάμ με φέτα» above every feta cheese (2026-12-02).
    // An offer still wins a tie (and its hotScore adds a little to score).
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aOffer = a.p.discounts.length > 0;
      const bOffer = b.p.discounts.length > 0;
      if (aOffer !== bOffer) return aOffer ? -1 : 1;
      return new Date(b.p.updatedAt).getTime() - new Date(a.p.updatedAt).getTime();
    });
}
