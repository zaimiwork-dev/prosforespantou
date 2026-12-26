// Places every product in the «Όλα τα προϊόντα» tree (lib/browse-tree.ts):
// products.browse_cat / browse_sub / browse_leaf. The department comes from the
// product's newest offer (its category was set with the store's own labels),
// else from the name (lib/categories); the stores' own aisles then correct what
// the name says (lib/shelf-aisles). Only products a store sells NOW are
// placed — a price seen lately (lib/shelf-comparison) or a current
// offer; the rest get NULL, so the browse screen never lists dead items. Dry run by default: prints the counts and
// samples; APPLY=1 writes. Only changed rows are written. Safe to re-run; the
// daily catalogue workflow runs it with APPLY=1.
//
//   npx tsx src/scripts/backfill-browse.mts            # dry run
//   SAMPLE=fresh/fruit npx tsx src/scripts/backfill-browse.mts
//   APPLY=1 npx tsx src/scripts/backfill-browse.mts
//   APPLY=1 FORCE=1 …       # after a change of the rules: skip the «too many moved» stop
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const { default: prisma } = await import('../lib/prisma.ts');
const { categorize, DEPARTMENTS } = await import('../lib/categories.ts');
const { BROWSE_TREE } = await import('../lib/browse-tree.ts');
const { placeAll } = await import('../lib/shelf-aisles.ts');
const { aisleText, hasAisleColumn } = await import('./lib/item-aisles.mjs');
const { RETIRED_SUPERMARKET_IDS } = await import('../lib/constants.js');
const { SHELF_LAST_SEEN_MAX_AGE_DAYS } = await import('../lib/shelf-comparison.ts');

const APPLY = process.env.APPLY === '1';
const SAMPLE = process.env.SAMPLE ?? '';
const MAX_MOVED = 0.05;

type Row = { id: string; name: string; maker: string | null; dept: string | null; cat: string | null; sub: string | null; leaf: string | null; live: boolean };
const rows = await prisma.$queryRaw<Row[]>`
  SELECT p.id, p.name, p.brand AS maker, p.browse_cat AS cat, p.browse_sub AS sub, p.browse_leaf AS leaf,
    (SELECT d.category FROM discounts d WHERE d.product_id = p.id ORDER BY d.updated_at DESC LIMIT 1) AS dept,
    (EXISTS (SELECT 1 FROM price_snapshots s WHERE s.product_id = p.id AND s.supermarket <> ALL (${[...RETIRED_SUPERMARKET_IDS]}::text[])
        AND COALESCE(s.last_seen_at, s.recorded_at) > now() - make_interval(days => ${SHELF_LAST_SEEN_MAX_AGE_DAYS}))
     OR EXISTS (SELECT 1 FROM discounts d WHERE d.product_id = p.id AND d.is_active AND d.valid_until >= now())) AS live
  FROM products p
  WHERE p.merged_into IS NULL`;

// Where each store keeps each product: its catalogue's aisle, else the label on
// its offers (ΑΒ, Κρητικός and Σκλαβενίτης write their own; one equal to a
// department of ours is our word, not theirs).
const OWN_NAMES = new Set<string>(DEPARTMENTS);
const aislesOf = new Map<string, { store: string; aisle: string }[]>();
const addAisle = (id: string, store: string, aisle: string) => aislesOf.set(id, [...(aislesOf.get(id) ?? []), { store, aisle }]);
const fromCatalogue = new Set<string>(); // "product|store"
if (await hasAisleColumn(prisma)) {
  const saved = await prisma.$queryRawUnsafe<{ id: string; store: string; aisle: string }[]>(
    'SELECT DISTINCT product_id::text AS id, supermarket AS store, aisle FROM chain_product_mappings WHERE aisle IS NOT NULL');
  for (const a of saved) {
    addAisle(a.id, a.store, a.aisle);
    fromCatalogue.add(`${a.id}|${a.store}`);
  }
}
const labels = await prisma.$queryRaw<{ id: string; store: string; label: string }[]>`
  SELECT DISTINCT product_id::text AS id, supermarket AS store, subcategory AS label
  FROM discounts WHERE subcategory IS NOT NULL AND supermarket IN ('ab', 'kritikos', 'sklavenitis')`;
for (const l of labels) {
  const aisle = aisleText(l.store === 'sklavenitis' ? { category: l.label } : { aisle: l.label });
  if (aisle && !OWN_NAMES.has(l.label) && !fromCatalogue.has(`${l.id}|${l.store}`)) addAisle(l.id, l.store, aisle);
}

const live = rows.filter((r) => r.live);
const deptOf = (r: Row) => (r.dept && r.dept !== 'Άλλο' ? r.dept : categorize(r.name.replace(/γαλαξ[ιί]α[σς]?/gi, ' ')));
const placed = placeAll(live.map((r) => ({ name: r.name, maker: r.maker, dept: deptOf(r), aisles: aislesOf.get(r.id) ?? [] })));
const placeOf = new Map(live.map((r, i) => [r.id, placed[i]]));
console.log(`on sale now ${live.length}, with a store's aisle ${live.filter((r) => aislesOf.has(r.id)).length}`);

const counts = new Map<string, number>();
const samples = new Map<string, string[]>();
const changes = new Map<string, string[]>(); // "cat|sub|leaf" → ids
let unplaced = 0;
let notLive = 0;
let moved = 0; // to another category, or off the shelves, while still on sale
for (const r of rows) {
  if (!r.live) notLive++;
  const place = placeOf.get(r.id) ?? null;
  if (r.live && r.cat && place?.cat !== r.cat) moved++;
  const key = place ? `${place.cat}/${place.sub}${place.leaf ? `/${place.leaf}` : ''}` : '(none)';
  if (!place) unplaced++;
  counts.set(key, (counts.get(key) ?? 0) + 1);
  const s = samples.get(key) ?? [];
  if (s.length < 400) s.push(r.name);
  samples.set(key, s);
  const same = (place?.cat ?? null) === r.cat && (place?.sub ?? null) === r.sub && (place?.leaf ?? null) === r.leaf;
  if (!same) {
    const k = `${place?.cat ?? ''}|${place?.sub ?? ''}|${place?.leaf ?? ''}`;
    const list = changes.get(k) ?? [];
    list.push(r.id);
    changes.set(k, list);
  }
}

const order = BROWSE_TREE.flatMap((g) => g.subs.flatMap((s) => [`${g.id}/${s.id}`, ...(s.leaves ?? []).map((l) => `${g.id}/${s.id}/${l.id}`)]));
console.log(`products ${rows.length}, not on sale now ${notLive}, not placed ${unplaced}`);
for (const k of [...order, '(none)']) if (counts.has(k)) console.log(`${String(counts.get(k)).padStart(6)}  ${k}`);

const N = Number(process.env.N ?? 40);
for (const key of SAMPLE.split(',').filter(Boolean)) {
  const list = samples.get(key) ?? [];
  // A spread, not the first N.
  const step = Math.max(1, Math.floor(list.length / N));
  console.log(`\n--- ${key} (${counts.get(key) ?? 0}) ---`);
  console.log(list.filter((_, i) => i % step === 0).slice(0, N).join(' | '));
}

const nChanged = [...changes.values()].reduce((a, b) => a + b.length, 0);
console.log(`\nto change: ${nChanged}, of them to another category or off the shelves: ${moved}`);
// A night moves a handful. Thousands mean the aisles or offers were not read well.
const onShelves = live.filter((r) => r.cat).length;
const tooMany = moved > 200 && moved > onShelves * MAX_MOVED;
if (tooMany && process.env.FORCE !== '1') {
  console.error(`stopped, nothing written: ${moved} of ${onShelves} would leave their category (FORCE=1 to write)`);
  process.exitCode = 1;
} else if (APPLY && nChanged > 0) {
  for (const [k, ids] of changes) {
    const [cat, sub, leaf] = k.split('|').map((x) => x || null);
    for (let i = 0; i < ids.length; i += 2000) {
      await prisma.product.updateMany({ where: { id: { in: ids.slice(i, i + 2000) } }, data: { browseCat: cat, browseSub: sub, browseLeaf: leaf } });
    }
  }
  console.log('written');
}
await prisma.$disconnect();
