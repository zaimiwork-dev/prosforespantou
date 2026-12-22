// Writes values WE compute (ranking, verdicts, comparison counts, category,
// photo) onto offers, in bulk, without touching `updated_at`.
//
// `updated_at` means «the store still had this offer at this moment»: the site
// and the app print it as «ελέγχθηκε 21/12», and ingest-offers ends every offer
// whose date is older than its run and treats a newer one as already written
// this run. Prisma's update()/updateMany() bump it on every write, so until
// 2026-12-22 the nightly recomputes made unchecked offers look checked today,
// and one running during an import could keep an ended offer alive or drop a
// product link. Raw SQL leaves the date alone, and one statement per 1,000
// offers replaces ~20,000 single updates a night.
const COLUMNS = {
  hotScore: ['hot_score', 'float8'],
  priceVerdict: ['price_verdict', 'text'],
  baselinePrice: ['baseline_price', 'float8'],
  baselineAt: ['baseline_at', 'timestamp'],
  impliedPercent: ['implied_percent', 'int4'],
  comparisonCount: ['comparison_count', 'int4'],
  isCheapestInCluster: ['is_cheapest_in_cluster', 'bool'],
  category: ['category', 'text'],
  subcategory: ['subcategory', 'text'],
  imageUrl: ['image_url', 'text'],
};
const BATCH = 1000;

const toText = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

// rows: [{ id, <field>: value, … }] — every row carries the same fields.
// Returns the number of offers written. Throws when a batch fails: a recompute
// that did not save must not report success.
export async function updateOffers(prisma, rows) {
  if (rows.length === 0) return 0;
  const fields = Object.keys(rows[0]).filter((k) => k !== 'id');
  const unknown = fields.filter((f) => !COLUMNS[f]);
  if (fields.length === 0 || unknown.length) throw new Error(`updateOffers: cannot write ${unknown.join(', ') || 'nothing'}`);
  for (const r of rows) {
    for (const f of fields) if (r[f] === undefined) throw new Error(`updateOffers: ${r.id} has no ${f}`);
  }
  const set = fields.map((f) => `${COLUMNS[f][0]} = v.${COLUMNS[f][0]}::${COLUMNS[f][1]}`).join(', ');
  const names = fields.map((f) => COLUMNS[f][0]).join(', ');
  const arrays = fields.map((_, i) => `$${i + 2}::text[]`).join(', ');
  const sql = `UPDATE discounts d SET ${set} FROM unnest($1::uuid[], ${arrays}) AS v(id, ${names}) WHERE d.id = v.id`;
  let written = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    written += await prisma.$executeRawUnsafe(sql, batch.map((r) => r.id), ...fields.map((f) => batch.map((r) => toText(r[f]))));
  }
  return written;
}
