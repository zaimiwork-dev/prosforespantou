// The product names every search looks through, as one small file.
//
// Each web server keeps them in memory (lib/catalog-search). Reading them from
// the database before a server's first search took 13 s on average and 41 s at
// worst, and 13 MB of the 5 GB a month the free plan allows (measured
// 2026-12-22). A GitHub job (scripts/build-search-index.mjs) now does that once
// or twice a day and leaves a 2.3 MB file in our image storage, where downloads
// are free; opening it takes 30 ms.
//
// The storage is public and the file holds the barcodes we collected, so it is
// encrypted. The key comes from CRON_SECRET, which the site and the jobs share.
//
// Server-only. No '@/' imports: the job loads this file with plain node.
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { normalizeSearchText } from './search-rank.ts';

export type IndexRow = { id: string; name: string; brand: string; updated: number; img: boolean; sm: string | null; chains: string[]; barcode: string };

/** The place in the storage. New version when the shape below changes. */
export const INDEX_FILE = 'search/index-v1.bin';

type Db = { $queryRawUnsafe<T>(sql: string): Promise<T> };

// «Mπύρα» with a Latin M: the database cannot mend that, lib/one-alphabet does; only such names come whole.
const MIXED = (col: string) => `CASE WHEN ${col} ~ '[A-Za-z][Α-ωΆ-Ώά-ώ]|[Α-ωΆ-Ώά-ώ][A-Za-z]' THEN ${col} END`;

/** Every listed product, names folded by the database itself (accents, capitals, final ς). */
export async function readIndexRows(db: Db): Promise<IndexRow[]> {
  const rows = await db.$queryRawUnsafe<{ id: string; name: string; brand: string; mixed_name: string | null; mixed_brand: string | null; updated_at: Date; img: boolean; supermarket: string | null; barcode: string | null; chains: string[] | null }[]>(`
    WITH m AS (
      SELECT product_id, array_agg(DISTINCT supermarket) AS chains
      FROM chain_product_mappings GROUP BY product_id
    )
    SELECT p.id,
      translate(unaccent(lower(p.name)), 'ς', 'σ') AS name,
      translate(unaccent(lower(COALESCE(p.brand, ''))), 'ς', 'σ') AS brand,
      ${MIXED('p.name')} AS mixed_name, ${MIXED('p.brand')} AS mixed_brand,
      p.updated_at, (p.image_url IS NOT NULL) AS img, p.supermarket, p.barcode, m.chains
    FROM products p LEFT JOIN m ON m.product_id = p.id
    WHERE p.merged_into IS NULL`);
  return rows.map((r) => ({
    id: r.id, name: r.mixed_name ? normalizeSearchText(r.mixed_name) : r.name, brand: r.mixed_brand ? normalizeSearchText(r.mixed_brand) : r.brand, updated: new Date(r.updated_at).getTime(),
    img: r.img, sm: r.supermarket, chains: r.chains ?? [], barcode: r.barcode ?? '',
  }));
}

// One list per column: half the size of one object per product.
type Columns = {
  at: number; stores: string[]; ids: string; names: string; brands: string; barcodes: string;
  updated: number[]; img: number[]; sm: number[]; chains: number[][];
};

const keyOf = (secret: string) => createHash('sha256').update(`search-index:${secret}`).digest();
const oneLine = (s: string) => s.replace(/\n/g, ' ');

export function sealIndex(rows: IndexRow[], secret: string, at: number = Date.now()): Buffer {
  const stores = [...new Set(rows.flatMap((r) => (r.sm ? [r.sm, ...r.chains] : r.chains)))].sort();
  const place = new Map(stores.map((s, i) => [s, i]));
  // The same few sets of stores repeat: a number for the set.
  const sets = new Map<string, number>();
  const chains: number[][] = [];
  const setOf = (list: string[]) => {
    const key = list.join();
    if (!sets.has(key)) { sets.set(key, chains.length); chains.push(list.map((s) => place.get(s)!)); }
    return sets.get(key)!;
  };
  const columns: Columns & { set: number[] } = {
    at, stores,
    ids: Buffer.from(rows.map((r) => r.id.replaceAll('-', '')).join(''), 'hex').toString('base64'),
    names: rows.map((r) => oneLine(r.name)).join('\n'),
    brands: rows.map((r) => oneLine(r.brand)).join('\n'),
    barcodes: rows.map((r) => oneLine(r.barcode)).join('\n'),
    updated: rows.map((r) => r.updated),
    img: rows.map((r) => (r.img ? 1 : 0)),
    sm: rows.map((r) => (r.sm ? place.get(r.sm)! : -1)),
    set: rows.map((r) => setOf(r.chains)),
    chains,
  };
  const packed = brotliCompressSync(JSON.stringify(columns), { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const body = Buffer.concat([cipher.update(packed), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** Throws when the file is damaged or was sealed with another secret. */
export function openIndex(file: Buffer, secret: string): { at: number; rows: IndexRow[] } {
  const decipher = createDecipheriv('aes-256-gcm', keyOf(secret), file.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(file.subarray(12, 28));
  const packed = Buffer.concat([decipher.update(file.subarray(28)), decipher.final()]);
  const c = JSON.parse(brotliDecompressSync(packed).toString('utf8')) as Columns & { set: number[] };
  const names = c.names.split('\n');
  const brands = c.brands.split('\n');
  const barcodes = c.barcodes.split('\n');
  const hex = Buffer.from(c.ids, 'base64').toString('hex');
  const sets = c.chains.map((s) => s.map((i) => c.stores[i]));
  const n = c.updated.length;
  if (names.length !== n || brands.length !== n || barcodes.length !== n || hex.length !== n * 32) throw new Error('search index: columns differ in length');
  const rows = c.updated.map((updated, i): IndexRow => {
    const h = hex.slice(i * 32, i * 32 + 32);
    return {
      id: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
      name: names[i], brand: brands[i], updated, img: c.img[i] === 1,
      sm: c.sm[i] < 0 ? null : c.stores[c.sm[i]], chains: sets[c.set[i]], barcode: barcodes[i],
    };
  });
  return { at: c.at, rows };
}
