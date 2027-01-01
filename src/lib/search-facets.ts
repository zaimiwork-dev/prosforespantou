// «What kind?» chips for a search («καφές» → Ελληνικός 24 · Φίλτρου 18 · …).
//
// A result's kind is its place in the browse tree (lib/browse-tree): the linked
// product's stored placement when it has one, else the offer's own title is
// placed the same way. Where the subgroup has a third level and the stored row
// predates it (leaf not set yet), the leaf is worked out from the name, so the
// chips do not wait for a backfill. Pure + strip-safe: imported by the search
// action and by vitest.

import { BROWSE_TREE, browsePlace, browseType, isBrowsePath, type BrowsePlace } from './browse-tree.ts';

export type TypeFacet = { key: string; label: string; count: number };
type Kind = { key: string; label: string; other?: true };
export type FacetRow = {
  productName?: string | null;
  category?: string | null;
  // The linked product's stored placement «cat/sub/leaf» (leaf may be empty).
  ptype?: string | null;
};

// A kind is offered only when at least this many results are of it, and chips
// appear only when at least MIN_TYPES kinds qualify.
export const MIN_PER_TYPE = 2;
export const MIN_TYPES = 2;
export const MAX_TYPES = 8;

const hasLeaves = (cat: string, sub: string) =>
  !!BROWSE_TREE.find((g) => g.id === cat)?.subs.find((s) => s.id === sub)?.leaves;

export function placeOf(row: FacetRow): BrowsePlace | null {
  const [cat, sub, leaf] = (row.ptype ?? '').split('/');
  if (cat && sub && isBrowsePath(cat, sub)) {
    if (!hasLeaves(cat, sub)) return { cat, sub, leaf: null };
    if (leaf && isBrowsePath(cat, sub, leaf)) return { cat, sub, leaf };
    // Stored before the leaves existed: place by name, keep it only inside the stored subgroup.
    const p = browsePlace(row.productName, row.category);
    return { cat, sub, leaf: p && p.cat === cat && p.sub === sub ? p.leaf : null };
  }
  return browsePlace(row.productName, row.category);
}

export function typeOf(row: FacetRow): Kind | null {
  const p = placeOf(row);
  return p ? browseType(p) : null;
}

/** Fewer strong results than this and the chips are built from everything found. */
export const MIN_RELEVANT = 6;

export type FacetPlan = { facets: TypeFacet[]; /** results of the plan's pool, by index: only these are counted and kept by a type filter */ pool: boolean[] };

const groupOf = (key: string) => key.split('/')[0];
// A key with a third segment is a real kind («drinks/coffee/greek»): a result
// placed there is trusted to be the thing even when only its department matched
// the search («Γραβιέρα Κρήτης» for «τυρί»).
// «Αλοιφώμενα» and «Φυτικά & νηστίσιμα» are kinds of cheese on their own, without a third level.
const isKind = (key: string) => key.split('/').length === 3 || key === 'cheese/spread' || key === 'cheese/plant';

/**
 * Chips for the result set, biggest first (ties: relevance order; «Άλλα …» last), from the
 * results that are the thing searched and from ONE aisle of the browse tree —
 * the one most of them are in: «γάλα» also finds chocolate and yoghurt, and
 * «Σοκολάτες» is not a kind of milk. `strong`: results that match the words
 * typed; with fewer than MIN_RELEVANT of them everything found is used.
 * Besides the strong ones, results placed in a real kind of that aisle count
 * too. With a few strong ones only, the aisle must be theirs: «λεμόνια» found one
 * lemon and 295 things that smell of it, and asked «Πλυντήριο πιάτων (73);»
 * (persona test r10). `pool` says which results the chips count (a type filter keeps the same).
 */
export function planTypeFacets(types: (Kind | null)[], strong: boolean[]): FacetPlan {
  const useStrong = strong.filter(Boolean).length >= MIN_RELEVANT;
  const groups = new Map<string, number>();
  types.forEach((t, i) => {
    if (t && (!useStrong || strong[i])) groups.set(groupOf(t.key), (groups.get(groupOf(t.key)) ?? 0) + 1);
  });
  const top = [...groups.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const firstStrong = types.find((t, i) => t && strong[i]);
  if (!useStrong && firstStrong && groupOf(firstStrong.key) !== top) return { facets: [], pool: types.map(() => true) };
  const pool = types.map((t, i) => !!t && groupOf(t.key) === top && (!useStrong || strong[i] || isKind(t.key)));
  const by = new Map<string, TypeFacet>();
  const others = new Set<string>();
  types.forEach((t, i) => {
    if (!t || !pool[i]) return;
    const f = by.get(t.key);
    if (f) f.count++;
    else by.set(t.key, { key: t.key, label: t.label, count: 1 });
    if (t.other) others.add(t.key);
  });
  const big = [...by.values()].filter((f) => f.count >= MIN_PER_TYPE);
  if (big.length < MIN_TYPES) return { facets: [], pool };
  // «Άλλα …» (matched no kind) goes last whatever its size.
  big.sort((a, b) => Number(others.has(a.key)) - Number(others.has(b.key)) || b.count - a.count);
  return { facets: big.slice(0, MAX_TYPES), pool };
}
