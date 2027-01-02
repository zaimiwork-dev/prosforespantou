// The live offers of each store as a file, so that the web servers do not fetch all of them
// from the database every time a list is built (lib/live-offers). Measured 2027-01-02: one
// refresh after an import took 11 MB out of the database, 30 to 50 times a day, and the free
// plan allows 5 GB a month.
//
// A file is never believed for its age. The database works out a print of each store's offers
// as they are at this moment (a sum over every column below, under 1 KB for all stores), and a
// file counts only when it carries the same print. Anything else, a price just imported, an
// offer the admin changed, a file that is missing or damaged, and that store is read from the
// database as before. So a list is never older than the database.
//
// Written by scripts/lib/offer-files.mjs, before the site is told that prices changed.
//
// Server-only. No '@/' imports: the jobs load this file with plain node.
import type { LiveOffer } from './live-offers.ts';
import { seal, unseal } from './sealed-file.ts';

// Everything a list may use. The print covers exactly these: with a column more or less, every
// older file stops counting by itself.
const COLUMNS: Record<keyof LiveOffer, string> = {
  id: 'd.id::text',
  productId: 'd.product_id::text',
  supermarket: 'd.supermarket',
  productName: 'd.product_name',
  category: 'd.category',
  discountedPrice: 'd.discounted_price',
  originalPrice: 'd.original_price',
  discountPercent: 'd.discount_percent',
  baselinePrice: 'd.baseline_price',
  impliedPercent: 'd.implied_percent',
  hotScore: 'd.hot_score',
  comparisonCount: 'd.comparison_count',
  isCheapestInCluster: 'd.is_cheapest_in_cluster',
  datesFromSource: 'd.dates_from_source',
  description: 'd.description',
  validUntil: '(extract(epoch FROM d.valid_until) * 1000)::float8',
  createdAt: '(extract(epoch FROM d.created_at) * 1000)::float8',
  brand: 'p.brand',
  browseCat: 'p.browse_cat',
  browseSub: 'p.browse_sub',
  browseLeaf: 'p.browse_leaf',
};
const NAMES = Object.keys(COLUMNS) as (keyof LiveOffer)[];
const STORE = `COALESCE(d.supermarket, '')`;
// Same rows as activePublicDealWhere (lib/public-deal-filters), except that an offer whose last
// day has passed is still here: a print must not change because the clock moved. Readers drop it.
const ROWS = `FROM discounts d LEFT JOIN products p ON p.id = d.product_id
  WHERE d.is_active AND (d.supermarket <> 'mymarket' OR d.original_price IS NOT NULL OR d.description IS NOT NULL)`;

/** One offer's own number: changes with any column above. A store's print is how many it has and their sum. */
const MARK = `hashtextextended(ROW(${Object.values(COLUMNS).join(', ')})::text, 0)`;
const SELECT = NAMES.map((n) => `${COLUMNS[n]} AS "${n}"`).join(', ');

type Db = { $queryRawUnsafe<T>(sql: string, ...values: unknown[]): Promise<T> };

/** Each store's print at this moment. */
export async function readPrints(db: Db): Promise<Map<string, string>> {
  const rows = await db.$queryRawUnsafe<{ store: string; print: string }[]>(`
    SELECT ${STORE} AS store, count(*) || ':' || sum(${MARK}) AS print
    ${ROWS} GROUP BY 1`);
  return new Map(rows.map((r) => [r.store, r.print]));
}

/** The offers of these stores, from the database. `category` is the one on record (lib/shelf-department comes later). */
export const readOffers = (db: Db, stores: string[]): Promise<LiveOffer[]> =>
  db.$queryRawUnsafe<LiveOffer[]>(`
    SELECT ${SELECT}
    ${ROWS} AND ${STORE} = ANY($1::text[])`, stores);

export type MarkedOffer = LiveOffer & { mark: string };
export const printOf = (marks: string[]): string => `${marks.length}:${marks.reduce((sum, m) => sum + BigInt(m), BigInt(0))}`;

/**
 * For the job that writes the files: what these stores have now besides the offers it already
 * holds (`known`, their marks), and which of those are gone or different. Only the difference
 * leaves the database: an import changes a few hundred offers, and there are 20 a day.
 */
export async function readChanges(db: Db, stores: string[], known: string[]): Promise<{ added: MarkedOffer[]; gone: Set<string> }> {
  const added = await db.$queryRawUnsafe<MarkedOffer[]>(`
    SELECT ${SELECT}, (${MARK})::text AS mark
    ${ROWS} AND ${STORE} = ANY($1::text[])
      AND NOT EXISTS (SELECT 1 FROM unnest($2::bigint[]) AS k(mark) WHERE k.mark = ${MARK})`, stores, known);
  const gone = known.length === 0 ? [] : await db.$queryRawUnsafe<{ mark: string }[]>(`
    SELECT k.mark::text AS mark FROM unnest($2::bigint[]) AS k(mark)
    WHERE NOT EXISTS (SELECT 1 FROM (SELECT ${MARK} AS mark ${ROWS} AND ${STORE} = ANY($1::text[])) AS now WHERE now.mark = k.mark)`, stores, known);
  return { added, gone: new Set(gone.map((g) => g.mark)) };
}

/** The place in the storage; null for a store without a proper name (read from the database). */
export const offerFile = (store: string): string | null => (/^[a-z]{2,20}$/.test(store) ? `offers/v1/${store}.bin` : null);
const purposeOf = (store: string) => `offers:${store}`;

type File = { print: string; names: string[]; rows: unknown[][]; marks: string[] };

export function sealOffers(store: string, offers: MarkedOffer[], secret: string): Buffer {
  const marks = offers.map((o) => o.mark);
  const file: File = { print: printOf(marks), names: NAMES, rows: offers.map((o) => NAMES.map((n) => o[n])), marks };
  return seal(JSON.stringify(file), secret, purposeOf(store));
}

const open = (store: string, file: Buffer, secret: string) => JSON.parse(unseal(file, secret, purposeOf(store))) as File;
const offersOf = (f: File) => f.rows.map((row) => Object.fromEntries(f.names.map((n, i) => [n, row[i]])) as LiveOffer);

/** Throws when it is not a file of ours for this store; null when it is of another moment than `print`. */
export function openOffers(store: string, print: string, file: Buffer, secret: string): LiveOffer[] | null {
  const f = open(store, file, secret);
  return f.print === print ? offersOf(f) : null;
}

/** The whole file, whatever its moment: for the job that brings it up to date. */
export function openToUpdate(store: string, file: Buffer, secret: string): { print: string; offers: MarkedOffer[] } {
  const f = open(store, file, secret);
  return { print: f.print, offers: offersOf(f).map((o, i) => ({ ...o, mark: f.marks[i] })) };
}
