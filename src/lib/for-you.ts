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
//      shopper's own product, on offer, is always first.
import { z } from 'zod';
import { browseLabels, browsePlace, browseType } from './browse-tree.ts';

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
      }),
    )
    .max(FOR_YOU_MAX_ITEMS),
  chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional(),
  only: z.boolean().optional(),
  exclude: z.array(id).max(300).optional(),
  skip: z.array(id).max(300).optional(),
  limit: z.number().int().min(1).max(FOR_YOU_MAX_LIMIT).optional(),
});
export type ForYouRequestT = z.infer<typeof ForYouRequest>;
export type ForYouItem = ForYouRequestT['items'][number];

/** One live offer, reduced to what ranking reads. `brand` is raw (unnormalised). */
export type Candidate = {
  id: string;
  productId: string | null;
  brand: string | null;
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
};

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
  reason?: 'not-enough-data';
};

export function rankForYou(input: {
  items: ResolvedItem[];
  candidates: Candidate[];
  chains?: string[];
  only?: boolean;
  exclude?: string[];
  skip?: string[];
  limit?: number;
}): ForYouResult {
  const none: ForYouResult = { picks: [], features: [], reason: 'not-enough-data' };
  const active = activeFeatures(input.items);
  if (active.size === 0) return none;

  const exclude = new Set(input.exclude ?? []);
  const skip = new Set(input.skip ?? []);
  const own = new Set(input.chains ?? []);
  const scoped = input.only === true && own.size > 0;

  // Quality scale from the live pool: hot score against its 95th percentile.
  const hots = input.candidates.map((c) => c.hot).filter((h) => h > 0).sort((a, b) => a - b);
  const hotTop = percentile(hots, 0.95);

  type Scored = { c: Candidate; affinity: number; score: number; product: boolean };
  const scored: Scored[] = [];
  for (const c of input.candidates) {
    if (exclude.has(c.id) || skip.has(c.id) || (c.productId && exclude.has(c.productId))) continue;
    if (scoped && !(c.chain && own.has(c.chain))) continue;
    let sum = 0;
    let product = false;
    let specific = false; // the aisle alone is too broad to recommend anything
    for (const k of featureKeys(c)) {
      const a = active.get(k);
      if (!a) continue;
      sum += LEVEL_WEIGHT[levelOf(k)] * strength(a.score);
      if (k[0] === 'p') product = true;
      if (k[0] !== 'a') specific = true;
    }
    if (sum <= 0 || !specific) continue;
    const affinity = sum / WEIGHT_SUM;
    const quality =
      0.4 * Math.min(1, c.hot / hotTop) +
      0.35 * Math.min(1, Math.max(0, c.pct ?? 0) / 40) +
      0.25 * (c.cheapest == null ? 0.4 : c.cheapest ? 1 : 0);
    let score = affinity * (0.5 + 0.5 * quality);
    if (!scoped && c.chain && own.has(c.chain)) score *= OWN_CHAIN_BOOST;
    // Their own product on offer outranks everything that is merely similar.
    if (product) score += 1;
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

  // Diversity: hard caps inside the first window. What a cap turns away is kept
  // aside and only comes back to keep the rail at MIN_CANDIDATES cards, so a
  // small pool still shows a rail instead of an empty one.
  const limit = Math.min(input.limit ?? FOR_YOU_DEFAULT_LIMIT, FOR_YOU_MAX_LIMIT);
  const window = Math.min(FIRST_WINDOW, limit);
  const brandN = new Map<string, number>();
  const typeN = new Map<string, number>();
  const chainN = new Map<string, number>();
  const picked: Candidate[] = [];
  const turnedAway: Candidate[] = [];
  const beyond: Candidate[] = [];
  for (const { c } of ranked) {
    if (picked.length >= window) { beyond.push(c); continue; }
    const b = normBrand(c.brand) || null;
    const over =
      (b != null && (brandN.get(b) ?? 0) >= CAP_BRAND) ||
      (c.type != null && (typeN.get(c.type) ?? 0) >= CAP_TYPE) ||
      (c.chain != null && (chainN.get(c.chain) ?? 0) >= CAP_CHAIN);
    if (over) { turnedAway.push(c); continue; }
    picked.push(c);
    if (b) brandN.set(b, (brandN.get(b) ?? 0) + 1);
    if (c.type) typeN.set(c.type, (typeN.get(c.type) ?? 0) + 1);
    if (c.chain) chainN.set(c.chain, (chainN.get(c.chain) ?? 0) + 1);
  }
  const picks =
    picked.length >= window
      ? [...picked, ...beyond].slice(0, limit)
      : [...picked, ...turnedAway.slice(0, Math.max(0, Math.min(MIN_CANDIDATES, limit) - picked.length))];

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
export type Known = { productId: string | null; brand: string | null; type: string | null; category: string | null };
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
    };
  });
}
