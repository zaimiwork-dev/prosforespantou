// Cross-chain item links (owner 2026-11-22: «yes build it»). A 'same' row in
// comparison_verdicts between two chain ITEMS (chain + item code — their
// «slots») is a link: the two are the same sellable product even when they
// sit on different product records, because each chain named it differently.
// The comparison sheet and the nightly chip count follow links to reach the
// other chain's live offer, or else its regular shelf price.
//
// Links come from the barcode (automatic), the AI check (once per pair of
// items — src/scripts/link-items.mjs, verify-comparisons.mjs) or the owner
// (admin «Συγκρίσεις»). Links form GROUPS (2026-12-03, see linkGraph): A~B and
// B~C make A, B and C one product — with the size check and an explicit
// «different» on a pair still applied per pair.
//
// Pure + strip-safe (imported by the server action and the .mjs scripts).

import { itemKey } from './comparison-verdict.ts';

export type ItemRef = { chain: string; code: string };

export type LinkRow = {
  chainA: string;
  codeA: string | null;
  chainB: string;
  codeB: string | null;
  verdict: string;
};

/** item key (chain#code) → the items it is linked to, in both directions. */
export type LinkGraph = Map<string, ItemRef[]>;

// A group bigger than this is not «one product at nine stores» but links that
// chained different variants together: such a group falls back to direct links.
export const MAX_GROUP = 16;

// Same-item GROUPS (owner 2026-12-03: «find why these errors happen and fix the
// core issue»). Links used to count one step only: Μασούτης = Bazaar and Bazaar
// = My Market, yet My Market never saw Μασούτης — a Quaker sold at all six
// stores compared against one. Every item now reaches every other member of its
// group (connected components of the 'same' links). Guards that stay per pair:
// the net-size check, and an explicit 'different' verdict on the pair
// (lib/comparison-count). A group above MAX_GROUP keeps direct links only.
// `open`: items reached but not walked further (loadLinksFor stopped at its size
// cap). Their group may be bigger than it looks, so it keeps direct links only —
// as the full graph (loadAllLinks, the nightly count) does for a group over
// MAX_GROUP. Without this the page trusted a cut-off part of the 24-item L'OR
// group (Lungo + Ristretto + Barista …) and showed Ristretto prices beside a
// Lungo whose card said «3 stores» (data check 12-17).
export function linkGraph(rows: LinkRow[], open: Set<string> = new Set()): LinkGraph {
  const direct: LinkGraph = new Map();
  const add = (from: ItemRef, to: ItemRef) => {
    const k = itemKey(from);
    const list = direct.get(k) ?? [];
    if (!list.some((r) => r.chain === to.chain && r.code === to.code)) list.push(to);
    direct.set(k, list);
  };
  const refOf = new Map<string, ItemRef>();
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    let c = k;
    while (parent.get(c) !== r) { const n = parent.get(c) as string; parent.set(c, r); c = n; }
    return r;
  };
  const node = (ref: ItemRef) => {
    const k = itemKey(ref);
    if (!parent.has(k)) { parent.set(k, k); refOf.set(k, ref); }
    return k;
  };
  for (const r of rows) {
    if (r.verdict !== 'same' || !r.codeA || !r.codeB || r.chainA === r.chainB) continue;
    const a = { chain: r.chainA, code: r.codeA };
    const b = { chain: r.chainB, code: r.codeB };
    add(a, b);
    add(b, a);
    const ra = find(node(a));
    const rb = find(node(b));
    if (ra !== rb) parent.set(ra, rb);
  }
  const members = new Map<string, ItemRef[]>();
  for (const k of parent.keys()) {
    const root = find(k);
    members.set(root, [...(members.get(root) ?? []), refOf.get(k) as ItemRef]);
  }
  const cutOff = new Set([...open].filter((k) => parent.has(k)).map((k) => find(k)));
  const g: LinkGraph = new Map();
  for (const [k] of parent) {
    const group = members.get(find(k)) ?? [];
    g.set(k, group.length > MAX_GROUP || cutOff.has(find(k))
      ? direct.get(k) ?? []
      : group.filter((m) => itemKey(m) !== k));
  }
  return g;
}

export function linkedItems(g: LinkGraph, item: { chain: string | null | undefined; code: string | null | undefined }): ItemRef[] {
  if (!item.chain || !item.code) return [];
  return g.get(itemKey({ chain: item.chain, code: item.code })) ?? [];
}

// Structural reader (Prisma client in actions and in .mjs scripts).
type LinkReader = {
  comparisonVerdict: {
    findMany(args: any): Promise<LinkRow[]>;
  };
};

const LINK_SELECT = { chainA: true, codeA: true, chainB: true, codeB: true, verdict: true };

/** Links of the given items (the per-request path). */
export async function loadLinksFor(prisma: LinkReader, items: { chain: string | null | undefined; code: string | null | undefined }[]): Promise<LinkGraph> {
  const refs = items.filter((i): i is ItemRef => !!i.chain && !!i.code);
  if (refs.length === 0) return new Map();
  // The whole group, not one step: walk the links outward (a few queries; a
  // group is a handful of items) until nothing new turns up.
  const rows: LinkRow[] = [];
  const seenRows = new Set<string>();
  const known = new Set(refs.map(itemKey));
  let frontier = refs;
  // Depth 16: a chain of links inside a small group must not look cut off.
  for (let depth = 0; depth < 16 && frontier.length > 0 && known.size <= MAX_GROUP * Math.max(1, refs.length); depth++) {
    const got: LinkRow[] = await prisma.comparisonVerdict.findMany({
      where: {
        verdict: 'same',
        OR: frontier.flatMap((r) => [
          { chainA: r.chain, codeA: r.code },
          { chainB: r.chain, codeB: r.code },
        ]),
      },
      select: LINK_SELECT,
    });
    const next: ItemRef[] = [];
    for (const r of got) {
      const key = `${r.chainA}#${r.codeA}|${r.chainB}#${r.codeB}`;
      if (seenRows.has(key)) continue;
      seenRows.add(key);
      rows.push(r);
      for (const side of [{ chain: r.chainA, code: r.codeA }, { chain: r.chainB, code: r.codeB }]) {
        if (!side.code) continue;
        const k = itemKey(side as ItemRef);
        if (!known.has(k)) { known.add(k); next.push(side as ItemRef); }
      }
    }
    frontier = next;
  }
  return linkGraph(rows, new Set(frontier.map(itemKey)));
}

/** Every link (the nightly scripts). */
export async function loadAllLinks(prisma: LinkReader): Promise<LinkGraph> {
  const rows = await prisma.comparisonVerdict.findMany({
    where: { verdict: 'same', codeA: { not: null }, codeB: { not: null } },
    select: LINK_SELECT,
  });
  return linkGraph(rows);
}
