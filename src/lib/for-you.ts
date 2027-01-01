// «Για σένα» — the personalised rail of the app (owner 2026-12-14: «personalised
// on what customers like and look at more … only after getting enough data on
// them, NOT from one click that could be a mistake»).
//
// The phone keeps the taste profile (mobile/src/lib/taste.ts) and sends only a
// summary of its strongest items: POST /api/v1/for-you. Nothing here is stored.
// This file is the pure core: it turns that summary + the offers that are live
// right now into a ranked list. The database work is in actions/get-for-you.ts.
//
// How it decides
//   1. Every item the shopper touched is described by four FEATURES: the
//      product itself, its brand, its kind (browse-tree «Τι είδους;») and its
//      aisle.
//   2. A feature is ACTIVE only with enough evidence: score ≥ 4 AND (seen on
//      ≥ 2 different days OR ≥ 2 strong actions: list, tick, heart, alert).
//      One tap, or many taps in one sitting, activate nothing.
//   3. The rail exists only when ≥ 2 features are active, they stand on ≥ 2
//      different items (one product alone cannot hold a rail up), and ≥ 6
//      offers match. Otherwise: no rail, and never a generic fallback.
//   4. An offer's score = affinity × quality. Affinity sums the active features
//      it matches, weighted by level; quality is how good a deal it is. The
//      shopper's own product, on offer, is always first — and among their own
//      products, the one that is DUE (buy-again cycle from list ticks) leads.
//
// v2 (owner 2026-12-15, «Για σένα» is a home section for everyone): with
// `fill`, the list is completed with DISCOVERY offers — the week's best deals
// on everyday products, varied by aisle, never one already on the home rows
// (`shown`). A new shopper gets discovery only (the app puts the row 4th); once
// the profile is active, personal picks lead and every 6th card is discovery,
// so the shopper can show a new interest. Old apps never send `fill` and get
// exactly v1.
//
// v3 (2027-01-01, persona test r11 and ten made-up shoppers):
//   • every kind they like gets its turn: each card of a kind (or of a maker) makes
//     the next one of it weigh less, so the coffee no longer fills the row while the
//     dog food waits; a kind that has run dry makes room for discovery
//   • inside a kind, what fits what they take (lib/taste-fit)
//   • «×» also keeps the near twin away: same maker, same kind (`hidden`)
//   • a kind they ticked as bought rests for some days
//   • a brand alone says nothing in another aisle (Nestlé's cereal is no coffee)
import { z } from 'zod';
import { browseLabels, browsePlace, browseType } from './browse-tree.ts';
import { STAPLE_DEMAND } from './demand.ts';
import { fitOf, fitter, type Fit } from './taste-fit.ts';

export const FOR_YOU_MAX_ITEMS = 150;
export const FOR_YOU_MAX_LIMIT = 40;
export const FOR_YOU_DEFAULT_LIMIT = 14;

// The three thresholds that make a feature ACTIVE (and the rail exist).
export const ACTIVE_MIN_SCORE = 4;
export const ACTIVE_MIN_DAYS = 2;
export const ACTIVE_MIN_STRONG = 2;
export const MIN_ACTIVE_FEATURES = 2;
export const MIN_ACTIVE_ITEMS = 2;
export const MIN_CANDIDATES = 6;

export type Level = 'product' | 'type' | 'brand' | 'aisle';
export const LEVEL_WEIGHT: Record<Level, number> = { product: 1.5, type: 1.0, brand: 0.7, aisle: 0.25 };
const WEIGHT_SUM = Object.values(LEVEL_WEIGHT).reduce((a, b) => a + b, 0);

// A shopper's own chains rank a little higher when not scoped to them.
export const OWN_CHAIN_BOOST = 1.15;
// Diversity inside the first FIRST_WINDOW cards.
export const FIRST_WINDOW = 12;
export const CAP_BRAND = 2;
export const CAP_TYPE = 3;
export const CAP_CHAIN = 4;

// Buy-again: `since` ÷ `every` (days since the last tick ÷ the usual gap).
export const DUE_AT = 0.8;
export const JUST_BOUGHT = 0.5;
// Turns: what each earlier card of the same kind / maker leaves of an offer's score.
export const TYPE_FADE = 0.75;
export const MAKER_FADE = 0.7;
// Below this part of the best similar offer a pick is no longer a good guess.
export const WORTH_IT = 0.25;
// A kind just ticked as bought rests: fresh food is bought again within days, a
// coffee or a detergent lasts weeks.
export const REST_FRESH_DAYS = 4;
export const REST_DAYS = 12;
const FRESH = /^(dairy|fresh|meat|bakery\/bread)/;
// «×»: what it leaves of the same maker's same kind, and of the kind itself.
export const HIDDEN_TWIN = 0.1;
export const HIDDEN_KIND = 0.8;
// v2 discovery: one in every DISCOVER_EVERY cards once the profile is active.
export const DISCOVER_EVERY = 6;
// Discovery diversity, per block of DISCOVER_BLOCK cards.
export const DISCOVER_BLOCK = 12;
export const DISCOVER_CAP_AISLE = 2;
export const DISCOVER_CAP_BRAND = 1;
export const DISCOVER_CAP_TYPE = 1;
// Weekly-shop staples rank a little higher than occasional buys (owner 12-15:
// insect spray stays, «just dont use them that much» at the top).
export const STAPLE_BOOST = 1.1;

const id = z.string().min(1).max(80);
export const ForYouRequest = z.object({
  items: z
    .array(
      z.object({
        productId: id.optional(),
        offerId: id.optional(),
        title: z.string().max(200).default(''),
        category: z.string().max(80).nullish(),
        chain: z.string().max(40).nullish(),
        // A browse-tree type key («drinks/coffee/greek»): set when the item IS a kind.
        type: z.string().max(80).optional(),
        score: z.number().finite().min(0).max(1000),
        days: z.number().int().min(0).max(60),
        strong: z.number().int().min(0).max(1000),
        // Buy-again (v2): median days between list ticks, and days since the last.
        every: z.number().finite().min(1).max(180).optional(),
        since: z.number().finite().min(0).max(365).optional(),
      }),
    )
    .max(FOR_YOU_MAX_ITEMS),
  chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional(),
  only: z.boolean().optional(),
  exclude: z.array(id).max(300).optional(),
  skip: z.array(id).max(300).optional(),
  limit: z.number().int().min(1).max(FOR_YOU_MAX_LIMIT).optional(),
  // v2: complete the list with discovery offers (see the header).
  fill: z.boolean().optional(),
  // v2: offers and products already on the home rows — never used as discovery.
  shown: z.array(id).max(300).optional(),
  // v3: what the shopper sent away with «×» (also in `exclude`, which older servers read).
  hidden: z.array(id).max(200).optional(),
});
export type ForYouRequestT = z.infer<typeof ForYouRequest>;
export type ForYouItem = ForYouRequestT['items'][number];

/** One live offer, reduced to what ranking reads. `brand` is raw (unnormalised). */
export type Candidate = {
  id: string;
  productId: string | null;
  brand: string | null;
  /** Whose it is, for «not the same brand again»: the brand, or the name's first word
   *  when the catalogue has none (one offer in five, 2027-01-01). Never a taste. */
  maker?: string | null;
  /** browse-tree type key, null when the product is not placed. */
  type: string | null;
  category: string | null;
  chain: string | null;
  price: number;
  hot: number;
  /** published or implied saving, percent. */
  pct: number | null;
  /** cheapest of ≥2 chains; null = no comparison. */
  cheapest: boolean | null;
  /** how much homes buy it, 0–10 (lib/demand); 7 and up is a basic of the weekly shop. */
  demand?: number;
  /** What its name says it is (lib/taste-fit). */
  fit?: Fit;
};

/** An item once brand/type/aisle are known. */
export type ResolvedItem = {
  productId: string | null;
  brand: string | null;
  type: string | null;
  category: string | null;
  score: number;
  days: number;
  strong: number;
  every?: number;
  since?: number;
  fit?: Fit;
};

/** An offer sent away with «×»: whose it is and of which kind. */
export type Hidden = { maker: string | null; type: string | null };

export const normBrand = (s: string | null | undefined): string =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9α-ω]+/g, ' ').trim();

type Key = string; // 'p:<id>' | 'b:<brand>' | 't:<type>' | 'a:<aisle>'
const levelOf = (k: Key): Level => (k[0] === 'p' ? 'product' : k[0] === 'b' ? 'brand' : k[0] === 't' ? 'type' : 'aisle');
const aisleOk = (c: string | null | undefined): c is string => !!c && c !== 'Άλλο';

function featureKeys(x: { productId: string | null; brand: string | null; type: string | null; category: string | null }): Key[] {
  const out: Key[] = [];
  if (x.productId) out.push(`p:${x.productId}`);
  if (x.type) out.push(`t:${x.type}`);
  const b = normBrand(x.brand);
  if (b.length >= 2) out.push(`b:${b}`);
  if (aisleOk(x.category)) out.push(`a:${x.category}`);
  return out;
}

type Agg = { score: number; days: number; strong: number; items: Set<number> };

export function activeFeatures(items: ResolvedItem[]): Map<Key, { score: number; items: number }> {
  const agg = new Map<Key, Agg>();
  items.forEach((it, idx) => {
    for (const k of featureKeys(it)) {
      const a = agg.get(k) ?? { score: 0, days: 0, strong: 0, items: new Set<number>() };
      a.score += it.score;
      a.days += it.days;
      a.strong += it.strong;
      a.items.add(idx);
      agg.set(k, a);
    }
  });
  const active = new Map<Key, { score: number; items: number }>();
  const touched = new Set<number>();
  for (const [k, a] of agg) {
    // «not from one click»: enough weight AND (several days OR several strong acts).
    if (a.score >= ACTIVE_MIN_SCORE && (Math.min(7, a.days) >= ACTIVE_MIN_DAYS || a.strong >= ACTIVE_MIN_STRONG)) {
      active.set(k, { score: a.score, items: a.items.size });
      a.items.forEach((i) => touched.add(i));
    }
  }
  if (active.size < MIN_ACTIVE_FEATURES || touched.size < MIN_ACTIVE_ITEMS) return new Map();
  return active;
}

// Saturating strength: 4 → 0.39, 8 → 0.63, 16 → 0.86, never above 1.
const strength = (score: number) => 1 - Math.exp(-Math.min(score, 40) / 8);

function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 1;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] || 1;
}

export type ForYouResult = {
  picks: Candidate[];
  features: { key: string; level: Level; score: number }[];
  /** How many of `picks` are personal (the rest are discovery). */
  personal: number;
  /** Ids of the discovery picks (v2 `fill` only). */
  discovery?: string[];
  /** The profile is not active (yet): no personal picks. */
  reason?: 'not-enough-data';
};

/** The extra weight of the shopper's OWN product: due now > no cycle known >
 *  half-way > just bought (they ticked it two days ago: not the top card). */
export function ownBonus(cycle: { every?: number; since?: number } | undefined): number {
  if (!cycle || cycle.every == null || cycle.since == null || !(cycle.every > 0)) return 1;
  const r = cycle.since / cycle.every;
  if (r >= DUE_AT) return 1.25;
  if (r >= JUST_BOUGHT) return 0.75;
  return 0.25;
}

const want = (c: Candidate) => (c.demand ?? 4) / 10;
const makerOf = (c: Candidate): string => c.maker ?? normBrand(c.brand);
const isBasic = (c: Candidate) => (c.demand ?? 0) >= STAPLE_DEMAND;

/** An offer for a shopper we know nothing about: first what most homes buy (nappies
 *  and pet food are not for everyone; a parent who looks at nappies gets them from
 *  their own picks), then its place among all offers, the saving, the other stores. */
function discoveryScore(c: Candidate, hotTop: number): number {
  return (
    0.4 * want(c) +
    0.25 * Math.min(1, c.hot / hotTop) +
    0.2 * Math.min(1, Math.max(0, c.pct ?? 0) / 40) +
    0.15 * (c.cheapest == null ? 0.4 : c.cheapest ? 1 : 0)
  ) * (isBasic(c) ? STAPLE_BOOST : 1);
}

/** Discovery: best deals first, one per product, and inside every block of 12
 *  at most 2 per aisle and 1 per brand / kind — a mixed basket, not 12 yogurts.
 *  A block the caps leave short is completed from what they turned away. */
export function rankDiscovery(input: {
  candidates: Candidate[];
  hotTop: number;
  blocked: (c: Candidate) => boolean;
  /** How well it fits what we know (1 = nothing known). */
  fits?: (c: Candidate) => number;
  ownChains: Set<string>;
  scoped: boolean;
  limit: number;
}): Candidate[] {
  const scored = input.candidates
    .filter((c) => !input.blocked(c) && (!input.scoped || (c.chain != null && input.ownChains.has(c.chain))))
    .map((c) => ({ c, s: discoveryScore(c, input.hotTop) * (input.fits?.(c) ?? 1) * (!input.scoped && c.chain && input.ownChains.has(c.chain) ? OWN_CHAIN_BOOST : 1) }));
  const best = new Map<string, { c: Candidate; s: number }>();
  for (const x of scored) {
    const k = x.c.productId ?? `o:${x.c.id}`;
    const cur = best.get(k);
    if (!cur || x.c.price < cur.c.price - 0.004 || (Math.abs(x.c.price - cur.c.price) <= 0.004 && x.s > cur.s)) best.set(k, x);
  }
  let rest = [...best.values()].sort((a, b) => b.s - a.s || a.c.id.localeCompare(b.c.id)).slice(0, 600).map((x) => x.c);
  const out: Candidate[] = [];
  while (out.length < input.limit && rest.length > 0) {
    const room = Math.min(DISCOVER_BLOCK, input.limit - out.length);
    const aisle = new Map<string, number>();
    const brand = new Map<string, number>();
    const type = new Map<string, number>();
    const chain = new Map<string, number>();
    const block: Candidate[] = [];
    const left: Candidate[] = [];
    for (const c of rest) {
      if (block.length >= room) { left.push(c); continue; }
      const b = makerOf(c);
      const over =
        (c.category != null && (aisle.get(c.category) ?? 0) >= DISCOVER_CAP_AISLE) ||
        (b.length >= 2 && (brand.get(b) ?? 0) >= DISCOVER_CAP_BRAND) ||
        (c.type != null && (type.get(c.type) ?? 0) >= DISCOVER_CAP_TYPE) ||
        (!input.scoped && c.chain != null && (chain.get(c.chain) ?? 0) >= CAP_CHAIN);
      if (over) { left.push(c); continue; }
      block.push(c);
      if (c.category != null) aisle.set(c.category, (aisle.get(c.category) ?? 0) + 1);
      if (b.length >= 2) brand.set(b, (brand.get(b) ?? 0) + 1);
      if (c.type != null) type.set(c.type, (type.get(c.type) ?? 0) + 1);
      if (c.chain != null) chain.set(c.chain, (chain.get(c.chain) ?? 0) + 1);
    }
    // The caps, not the pool, left the block short: complete it in rank order.
    while (block.length < room && left.length > 0) block.push(left.shift()!);
    out.push(...block);
    rest = left;
  }
  return out;
}

/** Personal picks with a discovery card at every DISCOVER_EVERY-th place; when
 *  either list runs out, the other one continues. */
export function mixDiscovery(personal: Candidate[], discovery: Candidate[], limit: number): { picks: Candidate[]; personal: number } {
  const picks: Candidate[] = [];
  let p = 0;
  let d = 0;
  while (picks.length < limit && (p < personal.length || d < discovery.length)) {
    const slot = (picks.length + 1) % DISCOVER_EVERY === 0;
    if (p >= personal.length || (slot && d < discovery.length)) picks.push(discovery[d++]);
    else picks.push(personal[p++]);
  }
  return { picks, personal: Math.min(p, picks.length) };
}

export function rankForYou(input: {
  items: ResolvedItem[];
  candidates: Candidate[];
  chains?: string[];
  only?: boolean;
  exclude?: string[];
  skip?: string[];
  limit?: number;
  fill?: boolean;
  shown?: string[];
  hidden?: Hidden[];
}): ForYouResult {
  const exclude = new Set(input.exclude ?? []);
  const skip = new Set(input.skip ?? []);
  const own = new Set(input.chains ?? []);
  const scoped = input.only === true && own.size > 0;
  const limit = Math.min(input.limit ?? FOR_YOU_DEFAULT_LIMIT, FOR_YOU_MAX_LIMIT);

  // Quality scale from the live pool: hot score against its 95th percentile.
  const hots = input.candidates.map((c) => c.hot).filter((h) => h > 0).sort((a, b) => a - b);
  const hotTop = percentile(hots, 0.95);

  const fits = fitter(input.items, input.candidates);
  const sentAway = awayFactor(input.hidden ?? []);
  const mine = personalPicks(input, { exclude, skip, own, scoped, limit, hotTop, fits: fits, sentAway });
  if (!input.fill) return mine.picks.length ? { ...mine, personal: mine.picks.length } : { picks: [], features: [], personal: 0, reason: 'not-enough-data' };

  // v2: discovery completes the list (and takes every 6th place).
  const shown = new Set(input.shown ?? []);
  const taken = new Set(mine.picks.flatMap((c) => (c.productId ? [c.id, c.productId] : [c.id])));
  const blocked = (c: Candidate) =>
    exclude.has(c.id) || skip.has(c.id) || shown.has(c.id) || taken.has(c.id) ||
    (c.productId != null && (exclude.has(c.productId) || shown.has(c.productId) || taken.has(c.productId)));
  // Discovery is for something else than what their own picks already show.
  const covered = new Set<string | null>(mine.picks.map((c) => c.type).filter(Boolean));
  const discovery = rankDiscovery({ candidates: input.candidates, hotTop, blocked, fits: (c) => fits(c) * sentAway(c) * (covered.has(c.type) ? 0.5 : 1), ownChains: own, scoped, limit });
  const mixed = mixDiscovery(mine.picks, discovery, limit);
  const personalIds = new Set(mine.picks.map((c) => c.id));
  return {
    picks: mixed.picks,
    features: mine.features,
    personal: mixed.personal,
    discovery: mixed.picks.filter((c) => !personalIds.has(c.id)).map((c) => c.id),
    ...(mine.picks.length ? {} : { reason: 'not-enough-data' as const }),
  };
}

/** What a «×» leaves of an offer's score: near nothing of its twin (same maker, same
 *  kind), and a little less of the kind for every one sent away. */
function awayFactor(hidden: readonly Hidden[]): (c: Candidate) => number {
  const twins = new Set(hidden.filter((h) => h.maker && h.type).map((h) => `${h.maker} ${h.type}`));
  const kinds = new Map<string, number>();
  for (const h of hidden) if (h.type) kinds.set(h.type, (kinds.get(h.type) ?? 0) + 1);
  return (c) => (!c.type ? 1 : twins.has(`${makerOf(c)} ${c.type}`) ? HIDDEN_TWIN : Math.max(0.3, HIDDEN_KIND ** (kinds.get(c.type) ?? 0)));
}

/** 0.5–1: a kind ticked as bought yesterday rests until its days have passed. */
function restOf(items: readonly ResolvedItem[]): (type: string | null) => number {
  const since = new Map<string, number>();
  for (const it of items) if (it.type && it.since != null) since.set(it.type, Math.min(since.get(it.type) ?? Infinity, it.since));
  return (type) => {
    const days = type ? since.get(type) : undefined;
    return days == null ? 1 : 0.5 + 0.5 * Math.min(1, days / (FRESH.test(type!) ? REST_FRESH_DAYS : REST_DAYS));
  };
}

/** The personal part (v1 rules): [] unless the profile is active and ≥ 6 offers match. */
function personalPicks(
  input: { items: ResolvedItem[]; candidates: Candidate[] },
  o: { exclude: Set<string>; skip: Set<string>; own: Set<string>; scoped: boolean; limit: number; hotTop: number; fits: (c: Candidate) => number; sentAway: (c: Candidate) => number },
): { picks: Candidate[]; features: ForYouResult['features'] } {
  const none = { picks: [], features: [] };
  const active = activeFeatures(input.items);
  if (active.size === 0) return none;
  const { exclude, skip, own, scoped, limit, hotTop, fits, sentAway } = o;
  const rest = restOf(input.items);
  const brandIn = new Set(input.items.map((it) => `${normBrand(it.brand)} ${it.category}`));
  const cycles = new Map<string, { every?: number; since?: number }>();
  for (const it of input.items) if (it.productId && it.every != null && it.since != null) cycles.set(it.productId, { every: it.every, since: it.since });

  type Scored = { c: Candidate; affinity: number; score: number; product: boolean };
  const scored: Scored[] = [];
  for (const c of input.candidates) {
    if (exclude.has(c.id) || skip.has(c.id) || (c.productId && exclude.has(c.productId))) continue;
    if (scoped && !(c.chain && own.has(c.chain))) continue;
    let sum = 0;
    let product = false;
    let specific = false; // the aisle alone is too broad to recommend anything
    const kind = c.type != null && active.has(`t:${c.type}`);
    for (const k of featureKeys(c)) {
      const a = active.get(k);
      if (!a) continue;
      // A maker of everything («Nestlé», a store's own label) means nothing outside the
      // aisle it was liked in.
      if (k[0] === 'b' && !kind && !brandIn.has(`${k.slice(2)} ${c.category}`)) continue;
      sum += LEVEL_WEIGHT[levelOf(k)] * strength(a.score);
      if (k[0] === 'p') product = true;
      if (k[0] !== 'a') specific = true;
    }
    if (sum <= 0 || !specific) continue;
    const affinity = sum / WEIGHT_SUM;
    const quality =
      0.2 * want(c) +
      0.2 * Math.min(1, c.hot / hotTop) +
      0.35 * Math.min(1, Math.max(0, c.pct ?? 0) / 40) +
      0.25 * (c.cheapest == null ? 0.4 : c.cheapest ? 1 : 0);
    let score = affinity * (0.5 + 0.5 * quality);
    if (!scoped && c.chain && own.has(c.chain)) score *= OWN_CHAIN_BOOST;
    if (isBasic(c)) score *= STAPLE_BOOST;
    score *= sentAway(c);
    if (!product) score *= fits(c) * rest(c.type);
    // Their own product on offer outranks everything that is merely similar —
    // most of all when it is due again (buy-again cycle), least when just bought.
    if (product) score += ownBonus(c.productId ? cycles.get(c.productId) : undefined);
    scored.push({ c, affinity, score, product });
  }

  // One card per product: its cheapest offer (ties: the better score).
  const best = new Map<string, Scored>();
  for (const s of scored) {
    const k = s.c.productId ?? `o:${s.c.id}`;
    const cur = best.get(k);
    if (!cur || s.c.price < cur.c.price - 0.004 || (Math.abs(s.c.price - cur.c.price) <= 0.004 && s.score > cur.score)) best.set(k, s);
  }
  const ranked = [...best.values()].sort((a, b) => b.score - a.score || a.c.id.localeCompare(b.c.id));
  if (ranked.length < MIN_CANDIDATES) return none;
  const worth = WORTH_IT * (ranked.find((s) => !s.product)?.score ?? 0);

  // One card at a time: the best that is left, after what the cards before it took
  // from its kind and its maker. Hard caps inside the first window; what only a cap
  // turned away comes back to keep the rail at MIN_CANDIDATES cards, so a small pool
  // still shows a rail instead of an empty one.
  const window = Math.min(FIRST_WINDOW, limit);
  const makerN = new Map<string, number>();
  const typeN = new Map<string, number>();
  const chainN = new Map<string, number>();
  const count = (m: Map<string, number>, k: string | null) => (k ? m.get(k) ?? 0 : 0);
  const picks: Candidate[] = [];
  const left = [...ranked];
  while (picks.length < limit && left.length > 0) {
    let at = -1;
    let top = -1;
    let anyAt = -1;
    let anyTop = -1;
    for (let i = 0; i < left.length; i++) {
      // Sorted by the full score: nothing further down can beat what we have.
      if (left[i].score <= top) break;
      const { c, score } = left[i];
      const maker = makerOf(c) || null;
      const now = score * TYPE_FADE ** count(typeN, c.type) * MAKER_FADE ** count(makerN, maker);
      if (now > anyTop) { anyTop = now; anyAt = i; }
      if (picks.length < window && (count(makerN, maker) >= CAP_BRAND || count(typeN, c.type) >= CAP_TYPE || count(chainN, c.chain) >= CAP_CHAIN)) continue;
      if (now > top) { top = now; at = i; }
    }
    if (at < 0 || top < worth) {
      if (picks.length >= Math.min(MIN_CANDIDATES, limit)) break;
      if (at < 0) at = anyAt;
    }
    const { c } = left.splice(at, 1)[0];
    picks.push(c);
    const maker = makerOf(c);
    if (maker) makerN.set(maker, count(makerN, maker) + 1);
    if (c.type) typeN.set(c.type, count(typeN, c.type) + 1);
    if (c.chain) chainN.set(c.chain, count(chainN, c.chain) + 1);
  }

  const features = [...active.entries()]
    .map(([key, a]) => ({ key, level: levelOf(key), score: a.score }))
    .sort((a, b) => LEVEL_WEIGHT[b.level] * strength(b.score) - LEVEL_WEIGHT[a.level] * strength(a.score))
    .slice(0, 5);
  return { picks, features };
}

/** A readable name for a feature key (debug output only). */
export function featureLabel(key: string, names: { products?: Map<string, string>; brands?: Map<string, string> } = {}): string {
  const v = key.slice(2);
  if (key[0] === 'p') return names.products?.get(v) ?? v.slice(0, 8);
  if (key[0] === 'b') return names.brands?.get(v) ?? v;
  if (key[0] === 't') {
    const [cat, sub, leaf] = v.split('/');
    const l = browseLabels(cat, sub, leaf);
    return l.leaf ?? l.sub ?? l.cat ?? v;
  }
  return v;
}

/** What is known about a product or an offer outside the request (live pool or DB). */
export type Known = { productId: string | null; brand: string | null; type: string | null; category: string | null; fit?: Fit };
export type Lookup = {
  product: (productId: string) => Known | undefined;
  offer: (offerId: string) => Known | undefined;
};

/** Brand, kind and aisle for each item: from the server's knowledge first, then
 *  from the title the phone sent. An item that is a kind («t:…») has no product. */
export function resolveItems(items: ForYouItem[], lookup: Lookup): ResolvedItem[] {
  return items.map((it) => {
    const known = (it.productId ? lookup.product(it.productId) : undefined) ?? (it.offerId ? lookup.offer(it.offerId) : undefined);
    const category = known?.category ?? it.category ?? null;
    let type = it.type ?? known?.type ?? null;
    if (!type && !it.type && it.title) {
      const place = browsePlace(it.title, category);
      type = (place && browseType(place)?.key) || null;
    }
    return {
      productId: it.productId ?? known?.productId ?? null,
      brand: known?.brand ?? null,
      type,
      // A pure type item carries no aisle: the kind is the whole signal.
      category: it.type && !it.productId && !it.offerId ? null : category,
      score: it.score,
      days: it.days,
      strong: it.strong,
      // One tick tells when they bought it, two the usual gap (`every`).
      ...(it.since != null ? { since: it.since, ...(it.every != null ? { every: it.every } : {}) } : {}),
      fit: known?.fit ?? fitOf(it.title, type, known?.brand),
    };
  });
}
