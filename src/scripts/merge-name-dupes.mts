// Merge canonical Products that are the same shop item filed twice (2026-12-13,
// browse-list duplicates: two «ΒΙΟΚΑΡΠΟΣ ΛΕΜΟΝΙΑ» rows). Dry run by default.
//
//   node src/scripts/merge-name-dupes.mts                 # plan + counts + samples, writes NOTHING
//   LIMIT=20 APPLY=1 node src/scripts/merge-name-dupes.mts  # merge the first 20 groups
//   APPLY=1 node src/scripts/merge-name-dupes.mts
//
// SCOPE (everything else is only counted, never touched). Over products with
// browse_cat set and merged_into NULL, groups with the same strict key
// (lib/dupe-key strictKey: normalized name + same net size) where
//   A  exactly ONE distinct canonical identity barcode among the members (and
//      aliases), members linked to disjoint sets of stores, each linked to >=1;
//   W  no identity barcode at all, at least one Γαλαξίας-style weight code
//      (2xxxxxx000000), same disjointness rule.
//   W2 same-store scale codes (Γαλαξίας lists one loose item under two codes, identical
//      shelf prices): every member's barcodes are weight codes, every member mapped, a
//      store may be shared, AND each member has a snapshot from its store in the last
//      30 days with the latest price (same day if possible) within 1 % of the
//      survivor's. Survivor = most snapshots in 30 days, then oldest created_at.
// Not merged, only reported: shared store (two SKUs of one store may be two
// packs), conflicting barcodes (different items), no barcode anchor (name only).
//
// Survivor: the holder of the identity barcode; else most chain mappings, then
// most active offers, then oldest created_at. Per shell the guards must ALL
// pass: sizeConflict false both ways, no comparison_verdicts 'different'
// between their items, strict key equal again inside the transaction.
// Same SQL as scripts/merge-barcode-aliases.mjs (copied): re-point
// chain_product_mappings, discounts, price_snapshots, match_cache,
// pending_matches.suggested_product_id, product_watches, product_barcodes; fill
// survivor gaps (image, brand, unit_info, browse_*); shell.merged_into =
// survivor. Also re-pointed here: Profile.favorites[].productId and
// Profile.list_items[].productId (JSON, synced profiles; rewritten in JS).
// click_events needs nothing: it references discount ids, which do not change.
// No unique key contains product_id (mappings: chain+code, discounts:
// chain+source+code, watches: device+chain+code, match_cache: name+chain,
// product_barcodes: barcode) so a re-point cannot collide; watches of the
// same device on two shells stay as they are (they are per store item).
//
// UNDO. Every group appends to .local-scratch/name-merge-log-<ts>.jsonl BEFORE
// its writes (the run aborts if the file cannot be written). A line
// {t:'group', ...} lists, per table, the row ids that moved with their OLD
// product_id, the survivor's old image_url/brand/unit_info/browse_*, and the
// old JSON of changed profiles; {t:'committed', shell} follows the commit. To
// undo a committed group, per table: UPDATE <t> SET product_id = <old> WHERE id
// = ANY(<ids>) AND product_id = <survivor> (pending_matches:
// suggested_product_id; product_barcodes: WHERE barcode = ANY(..)); UPDATE
// products SET merged_into = NULL WHERE id = <shell>; restore the survivor's
// fields from the line; restore profiles from the line. Lines without a
// 'committed' line were rolled back and need nothing.
import { config } from 'dotenv'; config({ path: '.env.local' });
import fs from 'node:fs';

const APPLY = process.env.APPLY === '1';
const LIMIT = Number(process.env.LIMIT) > 0 ? Number(process.env.LIMIT) : Infinity;
const { default: prisma } = await import('../lib/prisma.ts');
const { strictKey, canonicalGtin, isStoreWeightCode } = await import('../lib/dupe-key.ts');
const { sizeConflict } = await import('../lib/pack-info.ts');

type P = {
  id: string; name: string; unitInfo: string | null; barcode: string | null; cat: string; sub: string | null; leaf: string | null;
  brand: string | null; image: string | null; createdAt: Date; stores: string[]; codes: string[]; mappings: number; offers: number; aliases: string[];
};
const rows: P[] = (await prisma.$queryRawUnsafe(`
SELECT p.id::text id, p.name, p.unit_info "unitInfo", p.barcode, p.browse_cat cat, p.browse_sub sub, p.browse_leaf leaf, p.brand, p.image_url image,
  p.created_at "createdAt",
  COALESCE((SELECT array_agg(DISTINCT m.supermarket) FROM chain_product_mappings m WHERE m.product_id=p.id),'{}') stores,
  COALESCE((SELECT array_agg(m.supermarket || '#' || m.chain_itemcode) FROM chain_product_mappings m WHERE m.product_id=p.id),'{}') codes,
  (SELECT count(*)::int FROM chain_product_mappings m WHERE m.product_id=p.id) mappings,
  (SELECT count(*)::int FROM discounts d WHERE d.product_id=p.id AND d.is_active AND d.valid_until >= now()) offers,
  COALESCE((SELECT array_agg(b.barcode) FROM product_barcodes b WHERE b.product_id=p.id),'{}') aliases
FROM products p WHERE p.browse_cat IS NOT NULL AND p.merged_into IS NULL`)) as P[];
const verdicts: { a: string; b: string }[] = (await prisma.$queryRawUnsafe(`
SELECT chain_a || '#' || code_a a, chain_b || '#' || code_b b FROM comparison_verdicts
WHERE verdict = 'different' AND code_a IS NOT NULL AND code_b IS NOT NULL`)) as any;
const different = new Set<string>();
for (const v of verdicts) { different.add(`${v.a}|${v.b}`); different.add(`${v.b}|${v.a}`); }
const verdictBetween = (a: P, b: P) => a.codes.some((x) => b.codes.some((y) => different.has(`${x}|${y}`)));

const byKey = new Map<string, P[]>();
for (const r of rows) { const k = strictKey({ name: r.name, unitInfo: r.unitInfo, browseCat: r.cat }); if (k) (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(r); }
const groups = [...byKey.entries()].filter(([, v]) => v.length > 1);

type Plan = { key: string; survivor: P; shells: P[]; kind: 'A' | 'W' | 'W2' };
// W2 candidates: same strict key, EVERY member's barcodes are store weight codes (Γαλαξίας lists one loose item under
// several scale codes), every member mapped, stores may be shared. Priced below.
const w2Candidates: [string, P[]][] = [];
const plans: Plan[] = [];
const report = { strictGroups: groups.length, sharedStoreOrUnmapped: 0, barcodeConflict: 0, noAnchor: 0, oddBarcode: 0 };
const rejects: { key: string; shell: string; why: string }[] = [];
let weightSameStore = 0;
for (const [key, v] of groups) {
  const ids = new Set<string>(); let weight = false; let odd = false;
  for (const m of v) for (const raw of [m.barcode, ...m.aliases]) {
    if (!raw) continue;
    if (isStoreWeightCode(raw)) { weight = true; continue; }
    const c = canonicalGtin(raw);
    if (c) ids.add(c); else odd = true;
  }
  if (odd) { report.oddBarcode++; continue; }
  if (ids.size > 1) { report.barcodeConflict++; continue; }
  const sets = v.map((x) => new Set(x.stores));
  const shared = sets.some((a, i) => sets.some((b, j) => i < j && [...a].some((s) => b.has(s))));
  if (shared || v.some((x) => x.stores.length === 0)) {
    report.sharedStoreOrUnmapped++;
    if (ids.size === 0 && weight) weightSameStore++;
    const allWeight = v.every((x) => x.barcode && isStoreWeightCode(x.barcode) && x.aliases.every(isStoreWeightCode));
    if (ids.size === 0 && allWeight && v.every((x) => x.stores.length > 0)) w2Candidates.push([key, v]);
    continue;
  }
  if (ids.size === 0 && !weight) { report.noAnchor++; continue; }
  const holder = (x: P) => [x.barcode, ...x.aliases].some((b) => b && canonicalGtin(b) && ids.has(canonicalGtin(b)!));
  const order = [...v].sort((a, b) =>
    Number(holder(b)) - Number(holder(a)) || b.mappings - a.mappings || b.offers - a.offers || a.createdAt.getTime() - b.createdAt.getTime());
  const survivor = order[0];
  const shells: P[] = [];
  for (const s of order.slice(1)) {
    const c1 = sizeConflict(s.name, { name: survivor.name, unitInfo: survivor.unitInfo });
    const c2 = sizeConflict(survivor.name, { name: s.name, unitInfo: s.unitInfo });
    if (c1.conflict || c2.conflict) { rejects.push({ key, shell: s.id, why: `sizeConflict ${c1.reason} / ${c2.reason}` }); continue; }
    if (verdictBetween(survivor, s)) { rejects.push({ key, shell: s.id, why: 'comparison_verdicts different' }); continue; }
    shells.push(s);
  }
  if (shells.length) plans.push({ key, survivor, shells, kind: ids.size === 1 ? 'A' : 'W' });
}

// ---- W2: price evidence (snapshots of the member's own store(s), last 30 days) ----
type Snap = { pid: string; sm: string; d: string; price: number };
const w2Ids = w2Candidates.flatMap(([, v]) => v.map((x) => x.id));
const snaps: Snap[] = w2Ids.length ? ((await prisma.$queryRawUnsafe(`
  SELECT DISTINCT ON (product_id, supermarket, recorded_at::date) product_id::text pid, supermarket sm, recorded_at::date::text d, price::float price
  FROM price_snapshots WHERE product_id = ANY($1::uuid[]) AND recorded_at > now() - interval '30 days'
  ORDER BY product_id, supermarket, recorded_at::date, recorded_at DESC`, w2Ids)) as Snap[]) : [];
const snapCount = new Map<string, number>();
for (const sn of ((await prisma.$queryRawUnsafe(`SELECT product_id::text pid, count(*)::int n FROM price_snapshots
  WHERE product_id = ANY($1::uuid[]) AND recorded_at > now() - interval '30 days' GROUP BY 1`, w2Ids.length ? w2Ids : ['00000000-0000-0000-0000-000000000000'])) as any[])) snapCount.set(sn.pid, sn.n);
const w2Info: { key: string; members: { p: P; latest: string }[]; excluded: string[] }[] = [];
let w2Dropped = 0; let w2Groups = 0;
for (const [key, v] of w2Candidates) {
  w2Groups++;
  const own = (p: P) => snaps.filter((sn) => sn.pid === p.id && p.stores.includes(sn.sm));
  const withSnaps = v.filter((p) => own(p).length > 0);
  if (withSnaps.length < 2) { w2Dropped += v.length; continue; }
  const order = [...withSnaps].sort((a, b) => (snapCount.get(b.id) ?? 0) - (snapCount.get(a.id) ?? 0) || a.createdAt.getTime() - b.createdAt.getTime());
  const survivor = order[0];
  const dayPrice = (p: P) => new Map(own(p).map((sn) => [sn.d, sn.price]));
  const sp = dayPrice(survivor);
  const keep: { p: P; latest: string }[] = [{ p: survivor, latest: '' }];
  for (const p of order.slice(1)) {
    const pp = dayPrice(p);
    const common = [...sp.keys()].filter((d) => pp.has(d)).sort();
    const [a, b, day] = common.length
      ? [sp.get(common[common.length - 1])!, pp.get(common[common.length - 1])!, common[common.length - 1]]
      : (() => { const ds = [...sp.keys()].sort(); const es = [...pp.keys()].sort(); return [sp.get(ds[ds.length - 1])!, pp.get(es[es.length - 1])!, 'no common day']; })();
    if (Math.abs(a - b) <= 0.01 * Math.max(a, b)) keep.push({ p, latest: `${b} (${day})` }); else { w2Dropped++; rejects.push({ key, shell: p.id, why: `W2 price ${b} vs ${a} (${day})` }); }
  }
  keep[0].latest = `${sp.get([...sp.keys()].sort().pop()!)} (${[...sp.keys()].sort().pop()})`;
  const shells: P[] = [];
  for (const { p: s } of keep.slice(1)) {
    const c1 = sizeConflict(s.name, { name: survivor.name, unitInfo: survivor.unitInfo });
    const c2 = sizeConflict(survivor.name, { name: s.name, unitInfo: s.unitInfo });
    if (c1.conflict || c2.conflict) { rejects.push({ key, shell: s.id, why: `sizeConflict ${c1.reason} / ${c2.reason}` }); continue; }
    if (verdictBetween(survivor, s)) { rejects.push({ key, shell: s.id, why: 'comparison_verdicts different' }); continue; }
    shells.push(s);
  }
  if (shells.length) { plans.push({ key, survivor, shells, kind: 'W2' }); w2Info.push({ key, members: keep.filter((k) => k.p === survivor || shells.includes(k.p)), excluded: v.filter((x) => !keep.some((k) => k.p === x)).map((x) => x.id) }); }
}

const shellIds = plans.flatMap((p) => p.shells.map((s) => s.id));
console.log(`browsable products ${rows.length}; strict groups ${report.strictGroups}`);
console.log(`report-only: sharedStoreOrUnmapped ${report.sharedStoreOrUnmapped} (of which weight-code-only ${weightSameStore}), barcodeConflict ${report.barcodeConflict}, noAnchor ${report.noAnchor}, oddBarcode ${report.oddBarcode}`);
console.log(`IN SCOPE: ${plans.length} groups (A ${plans.filter((p) => p.kind === 'A').length}, W ${plans.filter((p) => p.kind === 'W').length}, W2 ${plans.filter((p) => p.kind === 'W2').length}; W2 candidates ${w2Candidates.length}, members left report-only ${w2Dropped}); products to merge away: ${shellIds.length}; guard rejects: ${rejects.length}`);
const why: Record<string, number> = {}; for (const r of rejects) why[r.why.split(' ')[0] + ' ' + (r.why.split(' ')[1] ?? '')] = (why[r.why.split(' ')[0] + ' ' + (r.why.split(' ')[1] ?? '')] ?? 0) + 1;
console.log('guard rejects by reason:', JSON.stringify(why));
for (const r of rejects.slice(0, 8)) console.log(`   reject ${r.shell.slice(0, 8)} «${r.key}»: ${r.why}`);

const count = async (sql: string) => Number(((await prisma.$queryRawUnsafe(sql, shellIds)) as any[])[0].n);
const T = {
  chain_product_mappings: await count(`SELECT count(*) n FROM chain_product_mappings WHERE product_id = ANY($1::uuid[])`),
  discounts: await count(`SELECT count(*) n FROM discounts WHERE product_id = ANY($1::uuid[])`),
  price_snapshots: await count(`SELECT count(*) n FROM price_snapshots WHERE product_id = ANY($1::uuid[])`),
  product_watches: await count(`SELECT count(*) n FROM product_watches WHERE product_id = ANY($1::uuid[])`),
  match_cache: await count(`SELECT count(*) n FROM match_cache WHERE product_id = ANY($1::uuid[])`),
  pending_matches: await count(`SELECT count(*) n FROM pending_matches WHERE suggested_product_id = ANY($1::uuid[])`),
  product_barcodes: await count(`SELECT count(*) n FROM product_barcodes WHERE product_id = ANY($1::uuid[])`),
  products_merged_into: shellIds.length,
};
const likes = shellIds.map((id) => `%${id}%`);
const profilesHit = Number(((await prisma.$queryRawUnsafe(`SELECT count(*) n FROM profiles WHERE favorites::text LIKE ANY($1::text[]) OR list_items::text LIKE ANY($1::text[])`, likes)) as any[])[0].n);
console.log('rows that would change:', JSON.stringify({ ...T, profiles_json: profilesHit }));
console.log('unique-key collisions: 0 by construction (no unique key contains product_id; stores disjoint)');
console.log('\n--- 10 sample groups (survivor <- shells) ---');
const show = (p: P) => `${p.id.slice(0, 8)} «${p.name}» bc=${p.barcode ?? '-'} stores=[${p.stores}] offers=${p.offers}`;
const step = Math.max(1, Math.floor(plans.length / 10));
for (let i = 0, c = 0; i < plans.length && c < 10; i += step, c++) {
  const p = plans[i];
  console.log(`[${p.kind}] ${show(p.survivor)}\n${p.shells.map((s) => `      <- ${show(s)}`).join('\n')}`);
}
console.log('\n--- W2 groups (same-store scale codes, price-equal) ---');
for (const g of w2Info) console.log(`${g.key}\n${g.members.map((m) => `      ${m.p.id.slice(0, 8)} bc=${m.p.barcode} stores=[${m.p.stores}] snaps30d=${snapCount.get(m.p.id) ?? 0} latest=${m.latest}`).join('\n')}${g.excluded.length ? `\n      (report-only, price/snapshots differ: ${g.excluded.map((e) => e.slice(0, 8))})` : ''}`);
const weightPlans = plans.filter((p) => p.kind === 'W');
console.log(`\nweight-code groups in scope: ${weightPlans.length}`);
for (const p of weightPlans.slice(0, 3)) console.log(`[W] ${show(p.survivor)}\n${p.shells.map((s) => `      <- ${show(s)}`).join('\n')}`);

if (!APPLY) { console.log('\nDRY RUN: nothing written. APPLY=1 to merge.'); await prisma.$disconnect(); process.exit(0); }

// ---------------- APPLY ----------------
const logPath = `.local-scratch/name-merge-log-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`;
fs.appendFileSync(logPath, JSON.stringify({ t: 'start', at: new Date().toISOString(), groups: plans.length }) + '\n'); // throws = abort
const log = (o: object) => fs.appendFileSync(logPath, JSON.stringify(o) + '\n');
const remap = (j: any, from: Set<string>, to: string): any => {
  if (Array.isArray(j)) return j.map((x) => remap(x, from, to));
  if (j && typeof j === 'object') return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, k === 'productId' && typeof v === 'string' && from.has(v) ? to : remap(v, from, to)]));
  return j;
};
const done = { groups: 0, shells: 0, skipped: 0 };
for (const plan of plans.slice(0, LIMIT)) {
  try {
    await prisma.$transaction(async (tx) => {
      const ids = [plan.survivor.id, ...plan.shells.map((s) => s.id)];
      const fresh: any[] = await tx.$queryRawUnsafe(`SELECT id::text id, name, unit_info "unitInfo", browse_cat cat, merged_into::text mi, image_url image, brand, browse_sub sub, browse_leaf leaf
        FROM products WHERE id = ANY($1::uuid[]) FOR UPDATE`, ids);
      const byId = new Map(fresh.map((f) => [f.id, f]));
      const surv = byId.get(plan.survivor.id);
      const live = plan.shells.filter((s) => { const f = byId.get(s.id); return f && !f.mi && strictKey({ name: f.name, unitInfo: f.unitInfo, browseCat: f.cat }) === plan.key; });
      if (!surv || surv.mi || live.length === 0) { done.skipped++; return; }
      const shells = live.map((s) => s.id);
      const S = `unnest($1::uuid[], $2::uuid[]) AS v(shell, into_id)`;
      const args = [shells, shells.map(() => plan.survivor.id)];
      const idsOf = async (sql: string) => ((await tx.$queryRawUnsafe(sql, shells)) as any[]).map((r) => [r.id, r.p]);
      const moved = {
        chain_product_mappings: await idsOf(`SELECT id::text id, product_id::text p FROM chain_product_mappings WHERE product_id = ANY($1::uuid[])`),
        discounts: await idsOf(`SELECT id::text id, product_id::text p FROM discounts WHERE product_id = ANY($1::uuid[])`),
        price_snapshots: await idsOf(`SELECT id::text id, product_id::text p FROM price_snapshots WHERE product_id = ANY($1::uuid[])`),
        match_cache: await idsOf(`SELECT id::text id, product_id::text p FROM match_cache WHERE product_id = ANY($1::uuid[])`),
        pending_matches: await idsOf(`SELECT id::text id, suggested_product_id::text p FROM pending_matches WHERE suggested_product_id = ANY($1::uuid[])`),
        product_watches: await idsOf(`SELECT id::text id, product_id::text p FROM product_watches WHERE product_id = ANY($1::uuid[])`),
        product_barcodes: await idsOf(`SELECT barcode id, product_id::text p FROM product_barcodes WHERE product_id = ANY($1::uuid[])`),
      };
      const fromSet = new Set(shells);
      const profs: any[] = await tx.$queryRawUnsafe(`SELECT id::text id, favorites, list_items FROM profiles WHERE favorites::text LIKE ANY($1::text[]) OR list_items::text LIKE ANY($1::text[]) FOR UPDATE`, shells.map((s) => `%${s}%`));
      log({ t: 'group', at: new Date().toISOString(), key: plan.key, survivor: plan.survivor.id, shells,
        survivorOld: { image_url: surv.image, brand: surv.brand, unit_info: surv.unitInfo, browse_cat: surv.cat, browse_sub: surv.sub, browse_leaf: surv.leaf },
        moved, profilesOld: profs.map((p) => ({ id: p.id, favorites: p.favorites, list_items: p.list_items })) });
      await tx.$executeRawUnsafe(`UPDATE chain_product_mappings m SET product_id = v.into_id FROM ${S} WHERE m.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.into_id FROM ${S} WHERE d.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.into_id FROM ${S} WHERE s.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.into_id FROM ${S} WHERE c.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE pending_matches q SET suggested_product_id = v.into_id FROM ${S} WHERE q.suggested_product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.into_id FROM ${S} WHERE w.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE product_barcodes a SET product_id = v.into_id FROM ${S} WHERE a.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE products t SET image_url = COALESCE(t.image_url, s.image_url), brand = COALESCE(t.brand, s.brand),
          unit_info = COALESCE(t.unit_info, s.unit_info), browse_cat = COALESCE(t.browse_cat, s.browse_cat),
          browse_sub = CASE WHEN t.browse_cat IS NULL THEN s.browse_sub ELSE t.browse_sub END,
          browse_leaf = CASE WHEN t.browse_cat IS NULL THEN s.browse_leaf ELSE t.browse_leaf END
        FROM ${S} JOIN products s ON s.id = v.shell WHERE t.id = v.into_id`, ...args);
      await tx.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.id = v.shell`, ...args);
      // Records merged into a shell earlier now point at the survivor.
      await tx.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.merged_into = v.shell`, ...args);
      for (const p of profs) {
        await tx.$executeRawUnsafe(`UPDATE profiles SET favorites = $2::jsonb, list_items = $3::jsonb WHERE id = $1::uuid`,
          p.id, JSON.stringify(remap(p.favorites, fromSet, plan.survivor.id)), JSON.stringify(remap(p.list_items, fromSet, plan.survivor.id)));
      }
      done.shells += shells.length; done.groups++;
    }, { timeout: 60_000, maxWait: 30_000 });
    log({ t: 'committed', survivor: plan.survivor.id, shells: plan.shells.map((s) => s.id) });
  } catch (e: any) {
    log({ t: 'error', survivor: plan.survivor.id, error: String(e?.message ?? e).slice(0, 300) });
    console.log(`   group «${plan.key}» failed, rolled back: ${String(e?.message ?? e).slice(0, 120)}`);
  }
}
console.log(`merged ${done.groups} groups, ${done.shells} shells hidden, ${done.skipped} skipped (changed since plan). Undo log: ${logPath}`);
const { revalidateSite } = await import('./lib/revalidate-site.mjs');
await revalidateSite('merge-name-dupes');
await prisma.$disconnect();
