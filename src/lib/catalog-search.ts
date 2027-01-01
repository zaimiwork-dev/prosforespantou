// Catalogue search, shared by the website's /catalog (actions/get-catalog-
// products) and the app's «Όλα τα προϊόντα» list (actions/get-product-list,
// 2026-12-16): which products match the words typed, and in what order.
// Server-only (database); not a 'use server' file, so nothing here is callable
// from a browser.
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { after } from 'next/server';
import { expandSearch, isStrongMatch, makeScorer, normalizeSearchText, lacksAskedFreeFrom } from '@/lib/search-rank';
import { INDEX_FILE, openIndex, readIndexRows, type IndexRow } from '@/lib/search-index-file';
import { parseQuery, vocabularyOf, type ParsedQuery } from '@/lib/search-query';
import { FEW, asWritten, foundIt, looserQuery, namedIn, widening } from '@/lib/search-steps';
import { departmentOf } from '@/lib/shelf-department';
import { homePoints } from '@/lib/list-order';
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
// memory — folded by the database itself, so matching is exactly as before.
// Prices and offers are still read fresh for the rows found.
//
// They come from a small file a GitHub job leaves in our storage every morning
// (lib/search-index-file, 2026-12-22): read from the database, the first search
// on every fresh server waited 13 s on average. The database is the fallback
// when the file is missing or older than two days. A product added or renamed
// shows in search within an hour of the next file.
//
// The first search on a fresh server WAITS for the list (12-17). It used to run
// the SQL recall meanwhile, and so did every search arriving during the 2-25 s
// load: under a burst of traffic many fresh servers scanned all 90k names at
// once (pg_stat_statements: 33 such scans averaging 28 s, worst 107 s), the
// database's connection pool ran dry, and the night's imports could not log
// in («authentication did not complete within 15000ms», 14 of 19 failed).
// Only a search when the list cannot be loaded at all uses the old SQL recall.
const HOUR_MS = 3_600_000;
const FILE_MAX_AGE_MS = 48 * HOUR_MS;
/** `etag`: which file the rows are from; null = read from the database. */
let memo: { checked: number; built: number; etag: string | null; rows: IndexRow[] } | null = null;
let pending: Promise<IndexRow[]> | null = null;

/** The file in our storage; 'same' when it is still the one with this etag. */
async function fetchIndexFile(etag: string | null): Promise<{ built: number; etag: string | null; rows: IndexRow[] } | 'same'> {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('CRON_SECRET not set');
  const base = (process.env.R2_PUBLIC_URL || 'https://images.prosforespantou.gr').trim().replace(/\/+$/, '');
  // A new address every 10 minutes: the storage's own cache cannot keep an old file.
  const url = `${process.env.SEARCH_INDEX_URL || `${base}/${INDEX_FILE}`}?t=${Math.floor(Date.now() / 600_000)}`;
  const res = await fetch(url, { cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {}, signal: AbortSignal.timeout(6_000) });
  if (res.status === 304) return 'same';
  if (!res.ok) throw new Error(`search index: HTTP ${res.status}`);
  const { at, rows } = openIndex(Buffer.from(await res.arrayBuffer()), secret);
  return { built: at, etag: res.headers.get('etag'), rows };
}

async function loadIndex(): Promise<IndexRow[]> {
  const fresh = (built: number) => Date.now() - built < FILE_MAX_AGE_MS;
  try {
    const file = await fetchIndexFile(memo?.etag ?? null);
    const next = file === 'same' ? memo! : file;
    if (!fresh(next.built)) throw new Error(`search index: last built ${new Date(next.built).toISOString()}`);
    memo = { checked: Date.now(), built: next.built, etag: next.etag, rows: next.rows };
    return memo.rows;
  } catch (error) {
    console.error('[catalog-search] no search file, reading the database:', error);
    Sentry.captureException(error);
  }
  // One failed download does not throw away a list that is still good.
  if (memo?.etag && fresh(memo.built)) {
    memo = { ...memo, checked: Date.now() };
    return memo.rows;
  }
  const rows = await readIndexRows(prisma);
  memo = { checked: Date.now(), built: Date.now(), etag: null, rows };
  return rows;
}

/**
 * Every listed product's folded name and brand, from this server's memory.
 * With nothing loaded yet: `wait` waits for the one shared load (searches do —
 * see the note above); without it, null. Null also when the load failed.
 */
export async function catalogIndex({ wait = false } = {}): Promise<IndexRow[] | null> {
  // Emergency switch back to the SQL recall, no deploy needed (Vercel env).
  if (process.env.CATALOG_RECALL === 'sql') return null;
  // Asking for a new file is cheap, reading the database again is not.
  if (memo && Date.now() - memo.checked < (memo.etag ? HOUR_MS : 6 * HOUR_MS)) return memo.rows;
  if (!pending) {
    const load = loadIndex().finally(() => { pending = null; });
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
 * `searchedAs`: no product has all the words, these were looked for instead.
 */
export async function recallCatalogSearch(q: string, o: RecallOptions): Promise<{ ids: string[]; queries: string[]; searchedAs: string | null }> {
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
      : [expandSearch(parsed.raw).slice(0, 12)];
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
      : [Prisma.sql`(${nameNorm} LIKE ANY (${likeAny(expandSearch(parsed.raw))}::text[]) OR ${brandNorm} LIKE ANY (${likeAny(expandSearch(parsed.raw))}::text[]))`];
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

  // Read only when a step has to know whether the thing itself was found.
  let names: Map<string, string> | null = null;
  const nameOf = (id: string) => (names ??= new Map((index ?? []).map((r) => [r.id, r.name]))).get(id) ?? '';
  const wide = await widening<string>(q, {
    run: findBoth,
    idOf: (id) => id,
    asDeal: (id) => ({ productName: nameOf(id) }),
    vocabulary: async () => vocabularyOf((await getSuggestIndex()).terms),
    known: knownWords,
  });
  if (wide.rows.length > 0 || !index) return { ids: wide.rows, queries: wide.queries, searchedAs: null };
  const sold = o.chains?.length ? index.filter((r) => r.chains.some((c) => o.chains!.includes(c))) : index;
  const instead = looserQuery(q, sold, has, vocabularyOf((await getSuggestIndex()).terms), false, await knownWords(parseQuery(q).words.map((w) => w.text)));
  if (!instead) return { ids: [], queries: wide.queries, searchedAs: null };
  return { ids: await findBoth(instead, parseQuery(instead)), queries: [instead], searchedAs: instead };
}

/** The words that stand in the names of at least three products: spelled right, whatever is on offer today. */
export async function knownWords(words: string[]): Promise<Set<string>> {
  const index = await catalogIndex({ wait: true });
  return index ? namedIn(words, index) : new Set();
}

const has = (r: IndexRow, variants: string[]) => variants.some((v) => r.name.includes(v) || r.brand.includes(v));

/**
 * For the offers search, when it found nothing: the words to look for instead
 * («σαρδέλα κονσέρβα» → «σαρδέλα»), or null when some product does have all of
 * them (it is simply not on offer), or nothing helps. «Σοκολάτα για το παιδί»:
 * the one product with both words was a children's cereal, so it is «σοκολάτα».
 */
export async function insteadOf(q: string, chains?: string[]): Promise<string | null> {
  const index = await catalogIndex({ wait: true });
  if (!index) return null;
  const { ids, queries, searchedAs } = await recallCatalogSearch(q, { scope: 'all', mode: 'catalog', candidateLimit: FEW, chains });
  if (searchedAs || ids.length === 0 || !parseQuery(q).words.some((w) => w.soft === 'who')) return searchedAs;
  const names = new Map(index.map((r) => [r.id, r.name]));
  if (foundIt(ids.map((id) => ({ productName: names.get(id) ?? '' })), queries)) return null;
  const sold = chains?.length ? index.filter((r) => r.chains.some((c) => chains.includes(c))) : index;
  return looserQuery(q, sold, has, vocabularyOf((await getSuggestIndex()).terms), true, await knownWords(parseQuery(q).words.map((w) => w.text)));
}

/** For the answer to the app: «Δείχνουμε «σαρδέλα»», as it was typed. */
export const searchedAsShown = (q: string, searchedAs: string | null) => (searchedAs ? asWritten(q, searchedAs) : null);

export type RankableCatalogRow = {
  id: string;
  name: string;
  brand: string | null;
  unitInfo: string | null;
  /** Its shelf (lib/browse-tree). */
  browseCat?: string | null;
  browseSub?: string | null;
  browseLeaf?: string | null;
  updatedAt: Date | string;
  discounts: { productName?: string | null; description?: string | null; category?: string | null; hotScore?: number | null }[];
};

/** How well each row matches (rows scoring 0 are dropped), best first, with what homes buy ahead of the odd one (lib/list-order); ties: on offer, then newest, then by id (the next page must continue this one). `strong`: a full match, by the offers search's own rule (isStrongMatch). */
export function rankCatalogRows<T extends RankableCatalogRow>(queries: string[], rows: T[]): { p: T; score: number; strong: boolean }[] {
  const scorers = queries.map((q) => makeScorer(q)).filter((f): f is NonNullable<typeof f> => f !== null);
  const plainScorers = queries.map((q) => makeScorer(q, true)).filter((f): f is NonNullable<typeof f> => f !== null);
  if (scorers.length === 0) return [];
  // The free-from rule always from the query as typed (lib/search-rank).
  // Checked against the name the row SHOWS too (the offer's, lib/api/
  // product-row): Σκλαβενίτης' regular «Πένες Τρικολόρε» sat on the
  // «Πέννε … Χωρίς Γλουτένη» product record and showed for «gluten free».
  const scoreOf = (d: Parameters<(typeof scorers)[number]>[0], shown: string) =>
    (lacksAskedFreeFrom(queries[0], normalizeSearchText(d.productName)) || lacksAskedFreeFrom(queries[0], normalizeSearchText(shown))
      ? 0
      : Math.max(...scorers.map((f) => f(d))));
  const asked = parseQuery(queries[0]);
  const words = asked.words.length + asked.numbers.length;
  const ranked = rows
    .map((p) => {
      const offer = p.discounts[0] ?? null;
      const asDeal = {
        productName: p.name,
        description: [p.brand, p.unitInfo, offer?.description].filter(Boolean).join(' '),
        category: departmentOf(p.browseCat, p.browseSub, offer?.category ?? null),
        hotScore: offer?.hotScore ?? 0,
      };
      const score = scoreOf(asDeal, offer?.productName || p.name);
      return { p, asDeal, score, place: score + homePoints(p.name, { cat: p.browseCat, sub: p.browseSub, leaf: p.browseLeaf }, words) };
    })
    .filter((x) => x.score > 0)
    // How well it matches first, THEN on offer: «offers first» put
    // «Μελιτζάνες Ιμάμ με φέτα» above every feta cheese (2026-12-02).
    // An offer still wins a tie (and its hotScore adds a little to score).
    .sort((a, b) => {
      if (b.place !== a.place) return b.place - a.place;
      const aOffer = a.p.discounts.length > 0;
      const bOffer = b.p.discounts.length > 0;
      if (aOffer !== bOffer) return aOffer ? -1 : 1;
      return new Date(b.p.updatedAt).getTime() - new Date(a.p.updatedAt).getTime() || (a.p.id < b.p.id ? -1 : 1);
    });
  const top = ranked.reduce((t, r) => Math.max(t, r.score), 0);
  return ranked.map(({ p, asDeal, score }) => ({ p, score, strong: isStrongMatch(score, top, Math.max(...plainScorers.map((f) => f(asDeal)))) }));
}
