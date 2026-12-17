// Catalogue search index (2026-12-17). Idempotent; safe to re-run.
//
// Why: the catalogue search (website /search, the app's «Όλα τα προϊόντα»,
// «Διάλεξε προϊόν», the «Όλα τα προϊόντα για…» banner) matched words with
// translate(unaccent(lower(name))) LIKE … over all 90k products — a full scan
// that strips accents from every name on every search. Alone 0.5–4 s; eight
// people searching at once made EVERY request on the site take 12–14 s
// (persona round 8: «Δεν φορτώθηκε… Έλεγξε τη σύνδεσή σου» everywhere).
//
// What: products.search_text = the same folding of name + ' ' + brand, kept by
// a trigger on insert / name or brand change, with a trigram GIN index, so the
// LIKE '%word%' recall in lib/catalog-search.ts reads the index instead.
// The column and index are in prisma/schema.prisma (so `db push` keeps them);
// the trigger lives only in the database and is (re)created here.
//
//   node src/scripts/apply-search-text.mjs
//
// dotenv first (ESM hoist trap — see CLAUDE.md).
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

const { default: prisma } = await import('../lib/prisma.ts');

// Must stay identical to the folding in lib/catalog-search.ts and
// lib/search-rank normalizeSearchText (lower, no accents, final ς → σ).
const FOLD = (col) => `translate(public.unaccent(lower(${col})), 'ς', 'σ')`;
const EXPR = (row) => `${FOLD(`${row}name`)} || ' ' || ${FOLD(`COALESCE(${row}brand, '')`)}`;

const step = async (label, sql) => {
  const t = Date.now();
  const n = await prisma.$executeRawUnsafe(sql);
  console.log(`${label}: ${typeof n === 'number' ? n + ' rows, ' : ''}${Date.now() - t} ms`);
  return n;
};

await step('column', 'ALTER TABLE products ADD COLUMN IF NOT EXISTS search_text TEXT');
await step('function', `
  CREATE OR REPLACE FUNCTION products_set_search_text() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, extensions AS $$
  BEGIN
    NEW.search_text := ${EXPR('NEW.')};
    RETURN NEW;
  END $$`);
await step('trigger (drop old)', 'DROP TRIGGER IF EXISTS products_search_text ON products');
await step('trigger', `
  CREATE TRIGGER products_search_text BEFORE INSERT OR UPDATE OF name, brand ON products
  FOR EACH ROW EXECUTE FUNCTION products_set_search_text()`);

// Backfill in slices so no statement holds many row locks for long. A raw
// UPDATE does not touch updated_at (Prisma sets that, not the database).
const FILL = `UPDATE products SET search_text = ${EXPR('')}
  WHERE id IN (SELECT id FROM products WHERE search_text IS NULL OR search_text <> ${EXPR('')} LIMIT 5000)`;
for (let i = 0; i < 40; i++) {
  const n = await step(`backfill ${i + 1}`, FILL);
  if (!n) break;
}

await step('index', 'CREATE INDEX CONCURRENTLY IF NOT EXISTS products_search_text_trgm_idx ON products USING gin (search_text extensions.gin_trgm_ops)');
const [left] = await prisma.$queryRawUnsafe('SELECT count(*)::int n FROM products WHERE search_text IS NULL');
const [valid] = await prisma.$queryRawUnsafe(`SELECT indisvalid ok FROM pg_index WHERE indexrelid = 'products_search_text_trgm_idx'::regclass`);
console.log(`rows without search_text: ${left.n}; index valid: ${valid?.ok}`);
await prisma.$disconnect();
