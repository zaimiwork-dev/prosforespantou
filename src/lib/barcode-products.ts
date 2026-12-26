// Barcode → the live Product it names (owner 2026-12-07: «yes do the barcode
// aliases»). A GTIN finds its Product by:
//   1. products.barcode — the main GTIN;
//   2. product_barcodes — the Product's other GTINs (lib/barcode-aliases);
// and when that row was folded into another record (products.merged_into,
// scripts/fold-onto-gtin and merge-barcode-aliases), the record it went to.
// Every barcode → Product lookup should go through here: a plain
// `findUnique({ where: { barcode } })` lands on a hidden merged record and
// would hang a store's item from it.
// A barcode is stored with or without its leading zeros (lib/gtin): the spelling
// asked for wins, then any other spelling of the same number.
import { gtinForms } from './gtin.ts';

type Db = { $queryRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown> };

const SQL = `
  WITH RECURSIVE hit AS (
    SELECT p.barcode, p.id, p.merged_into, 0 AS rank FROM products p WHERE p.barcode = ANY ($1::text[])
    UNION ALL
    SELECT a.barcode, a.product_id, p.merged_into, 1 FROM product_barcodes a JOIN products p ON p.id = a.product_id
    WHERE a.barcode = ANY ($1::text[])
  ), live AS (
    SELECT barcode, id, merged_into, rank, 0 AS hops FROM hit
    UNION ALL
    SELECT l.barcode, p.id, p.merged_into, l.rank, l.hops + 1 FROM live l JOIN products p ON p.id = l.merged_into WHERE l.hops < 6
  )
  SELECT DISTINCT ON (barcode) barcode, id::text AS id FROM live WHERE merged_into IS NULL ORDER BY barcode, rank, hops`;

/** Map of barcode → live Product id, for the barcodes that name one. */
export async function productIdsByBarcode(db: Db, barcodes: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(barcodes.filter((b): b is string => typeof b === 'string' && b.length > 0))];
  const out = new Map<string, string>();
  for (let i = 0; i < list.length; i += 1000) {
    const asked = list.slice(i, i + 1000).map((barcode) => ({ barcode, forms: gtinForms(barcode) }));
    const spellings = [...new Set(asked.flatMap((a) => a.forms))];
    const rows = (await db.$queryRawUnsafe(SQL, spellings)) as { barcode: string; id: string }[];
    const idOf = new Map(rows.map((r) => [r.barcode, r.id]));
    for (const { barcode, forms } of asked) {
      const stored = forms.find((f) => idOf.has(f));
      if (stored) out.set(barcode, idOf.get(stored) as string);
    }
  }
  return out;
}

/** The live Product id one barcode names, or null. */
export async function productIdByBarcode(db: Db, barcode: string | null | undefined): Promise<string | null> {
  if (!barcode) return null;
  return (await productIdsByBarcode(db, [barcode])).get(barcode) ?? null;
}
