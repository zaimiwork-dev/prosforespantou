// Catalogue search, shared by the website's /catalog (actions/get-catalog-
// products) and the app's «Όλα τα προϊόντα» list (actions/get-product-list,
// 2026-12-16): which products match the words typed, and in what order.
// Server-only (database); not a 'use server' file, so nothing here is callable
// from a browser.
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { after } from 'next/server';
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

// ── In-memory recall (2026-12-17) ────────────────────────────────────────────
// Matching the words with translate(unaccent(lower(name))) LIKE … in SQL read
// and folded all 90k product names on every search: 0.5–4 s alone, and eight
// people searching at once made EVERY request on the site take 12–14 s
// (persona round 8 + a load test). Now each server keeps the folded names in
// memory — folded by the database itself, so matching is exactly as before —
// built once and refreshed every 6 hours in the background. A product added
// or renamed shows in search within 6 hours; prices and offers are still read
// fresh for the rows found. Only a search when the list cannot be loaded at
// all uses the old SQL recall.
//
// The first search on a fresh server WAITS for the list (12-17). It used to run
// the SQL recall meanwhile, and so did every search arriving during the 2-25 s
// load: under a burst of traffic many fresh servers scanned all 90k names at
// once (pg_stat_statements: 33 such scans averaging 28 s, worst 107 s), the
// database's connection pool ran dry, and the night's imports could not log
// in («authentication did not complete within 15000ms», 14 of 19 failed).
type IndexRow = { id: string; name: string; brand: string; updated: number; img: boolean; sm: string | null; chains: string[]; barcode: string };
const INDEX_TTL_MS = 6 * 60 * 60 * 1000;
let memo: { at: number; rows: IndexRow[] } | null = null;
let pending: Promise<IndexRow[]> | null = null;

async function loadIndex(): Promise<IndexRow[]> {
  const rows = await prisma.$queryRaw<{ id: string; name: string; brand: string; updated_at: Date; img: boolean; supermarket: string | null; barcode: string | null; chains: string[] | null }[]>`
    WITH m AS (
      SELECT product_id, array_agg(DISTINCT supermarket) AS chains
      FROM chain_product_mappings GROUP BY product_id
    )
    SELECT p.id,
      translate(unaccent(lower(p.name)), 'ς', 'σ') AS name,
      translate(unaccent(lower(COALESCE(p.brand, ''))), 'ς', 'σ') AS brand,
      p.updated_at, (p.image_url IS NOT NULL) AS img, p.supermarket, p.barcode, m.chains
    FROM products p LEFT JOIN m ON m.product_id = p.id
    WHERE p.merged_into IS NULL
  `;
  return rows.map((r) => ({
    id: r.id, name: r.name, brand: r.brand, updated: new Date(r.updated_at).getTime(),
    img: r.img, sm: r.supermarket, chains: r.chains ?? [], barcode: r.barcode ?? '',
  }));
}

/**
 * Every listed product's folded name and brand, from this server's memory.
 * With nothing loaded yet: `wait` waits for the one shared load (searches do —
 * see the note above); without it, null. Null also when the load failed.
 */
export async function catalogIndex({ wait = false } = {}): Promise<IndexRow[] | null> {
  // Emergency switch back to the SQL recall, no deploy needed (Vercel env).
  if (process.env.CATALOG_RECALL === 'sql') return null;
  if (memo && Date.now() - memo.at < INDEX_TTL_MS) return memo.rows;
  if (!pending) {
    const load = loadIndex()
      .then((rows) => { memo = { at: Date.now(), rows }; return rows; })
      .finally(() => { pending = null; });
    pending = load;
    // Keep this server alive until the list is built, without making the
    // request that started it wait. Outside a request (scripts) there is no
    // after(); the promise simply runs.
    try { after(() => load.catch(() => {})); } catch { /* not in a request */ }
  }
  if (memo) return memo.rows; // stale: the old list now, the new one replaces it
  return wait ? pending.catch(() => null) : null;
}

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
  const index = await catalogIndex({ wait: true });
  const onlyStore = o.mode === 'catalog' && o.supermarket && o.supermarket !== 'all' ? o.supermarket : null;
  // The same filter and order as the SQL below, over the in-memory list.
  const findIdsInMemory = (rows: IndexRow[], query: string, parsed: ParsedQuery, how: 'all' | 'any') => {
    const groups = parsed.words.length > 0
      ? parsed.words.map((w) => w.variants.slice(0, 12))
      : [expandSearch(query).slice(0, 12)];
    const has = (r: IndexRow, vs: string[]) => vs.some((v) => r.name.includes(v) || r.brand.includes(v));
    const digits = /^\d{6,14}$/.test(q) ? q : null;
    const head = parsed.words[0]?.text ?? normalizeSearchText(query);
    const found: { id: string; first: boolean; updated: number }[] = [];
    for (const r of rows) {
      if (o.scope === 'withImage' && !r.img) continue;
      if (onlyStore && r.sm !== onlyStore && !r.chains.includes(onlyStore)) continue;
      if (o.chains?.length && !r.chains.some((c) => o.chains!.includes(c))) continue;
      const words = how === 'all' ? groups.every((vs) => has(r, vs)) : groups.some((vs) => has(r, vs));
      if (!words && !(digits && r.barcode.includes(digits))) continue;
      found.push({ id: r.id, first: r.name.startsWith(head) || r.name.includes(` ${head}`), updated: r.updated });
    }
    found.sort((a, b) => (a.first === b.first ? b.updated - a.updated : a.first ? -1 : 1));
    return found.slice(0, o.candidateLimit).map((x) => x.id);
  };
  const findIds = async (query: string, parsed: ParsedQuery, how: 'all' | 'any') => {
    if (index) return findIdsInMemory(index, query, parsed, how);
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
