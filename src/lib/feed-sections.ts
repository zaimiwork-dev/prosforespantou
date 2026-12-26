// The app's home feed (GET /api/v1/feed): an ordered list of rails, each with
// ONE reason to exist, so a shopper finds things by scrolling and not only by
// searching (owner, 2026-11-10). Pure helpers — actions/get-feed.ts owns the
// queries.
//
// Why rails with reasons instead of one "smart" ranking: on 2026-11-11 the
// site had 19 offer clicks from 5 visitors in 30 days. There is no behaviour
// to learn a ranking from, and a rail titled «Δημοφιλή» over that would be a
// lie. Every rail here is therefore defined by a fact about the offer (a real
// was-price, cheapest of the compared chains, first seen this week, a
// published end date). The one behavioural rail has an explicit data gate and
// simply does not appear until real shoppers exist.
//
// Strip-safe (no enums) and explicit .ts extensions: scripts may import it.
import { dedupeDeals } from './dedupe-deals.ts';
import { capPerFamily, familyKey } from './deal-family.ts';
import { DEPT_PRIOR } from './hotness.ts';
import { baselineForCard } from './baseline-price.ts';
import { DEPARTMENTS } from './categories.ts';

export type RailRow = {
  id: string;
  supermarket: string | null;
  productName: string;
  discountedPrice: number;
  productId?: string | null;
};

// What the app needs to open «Όλες» for a rail: parameters of /api/v1/deals.
// `screen` opens a dedicated app screen instead of the offers list (2026-12-14:
// «essentials»; 2026-12-16: «popular»). Older apps open the offers list instead.
export type FeedSeeAll = { chain?: string; category?: string; sort?: string; screen?: 'essentials' | 'popular' } | null;

export type FeedSection<T> = {
  id: string;
  title: string;
  subtitle: string | null;
  seeAll: FeedSeeAll;
  rows: T[];
};

export const RAIL_MIN = 4; // a rail of two cards reads as a broken screen

// The app's home since 2026-12-15 (GET /api/v1/feed?v=2). Owner: «4 or 5 main
// sections» with short names — «Τα βασικά της εβδομάδας» on top, «Μεγαλύτερες
// εκπτώσεις» (not «… σε δημοφιλή») — no subtitles, «Για σένα» placed by the
// phone (4th for a new shopper, first once it knows them), then the aisles.
// The order of this object is the order of the sections.
export const HOME_V2_TITLES = {
  essentials: 'Τα βασικά της εβδομάδας',
  popular: 'Τα πιο δημοφιλή',
  drops: 'Μεγαλύτερες εκπτώσεις',
  ending: 'Λήγουν σύντομα',
} as const;

// A product already shown higher up must not come back in a later rail — not
// the same offer, and not the same product at a pricier chain either.
const keysOf = (d: RailRow): string[] => (d.productId ? [d.id, `p:${d.productId}`] : [d.id]);

// One rail from a ranked pool: nothing already shown, one row per product
// across chains (the cheapest), one per brand family, and no chain holding
// more than `perChain` slots — hotScore is lumpy by chain (56 % of the top 200
// were one chain on 2026-11-11, an artefact of uneven comparison coverage).
export function pickRail<T extends RailRow>(
  pool: T[],
  opts: { limit: number; seen: Set<string>; perChain?: number; perFamily?: number; min?: number },
): T[] {
  const { limit, seen } = opts;
  const perChain = opts.perChain ?? 3;
  const unseen = pool.filter((d) => !keysOf(d).some((k) => seen.has(k)));
  const ranked = capPerFamily(dedupeDeals(unseen, { crossChain: true }), opts.perFamily ?? 1);

  const used = new Map<string, number>();
  const picked: T[] = [];
  for (const d of ranked) {
    if (picked.length >= limit) break;
    const chain = d.supermarket ?? '';
    const n = used.get(chain) ?? 0;
    if (n >= perChain) continue;
    used.set(chain, n + 1);
    picked.push(d);
  }
  // The cap, not the pool, cut it short: fill with what is left rather than
  // show a half rail (a rail on one chain's page is legitimately one chain).
  if (picked.length < limit) {
    for (const d of ranked) {
      if (picked.length >= limit) break;
      if (!picked.includes(d)) picked.push(d);
    }
  }
  if (picked.length < (opts.min ?? RAIL_MIN)) return [];
  markSeen(picked, seen);
  return picked;
}

/** Rows shown in a rail that pickRail did not build (the essentials list): the
 *  rails below must not repeat them. */
export function markSeen(rows: RailRow[], seen: Set<string>): void {
  for (const d of rows) for (const k of keysOf(d)) seen.add(k);
}

// The saving the CARD will print for this row — a chain-published was-price,
// else the guarded «κανονικά ~X €» baseline (lib/baseline-price). Ranking the
// «Μεγάλες εκπτώσεις» rail by anything else would promise a number the card
// then does not show.
export function displayedSaving(row: {
  discountedPrice: number;
  originalPrice?: number | null;
  discountPercent?: number | null;
  baselinePrice?: number | null;
  impliedPercent?: number | null;
  baselineAt?: Date | string | null;
}): { percent: number; euros: number } | null {
  const price = row.discountedPrice;
  if (!(price > 0)) return null;
  if (row.originalPrice != null && row.originalPrice > price) {
    const percent = row.discountPercent ?? Math.round((1 - price / row.originalPrice) * 100);
    return percent > 0 ? { percent, euros: row.originalPrice - price } : null;
  }
  const baseline = baselineForCard(row);
  return baseline ? { percent: baseline.percent, euros: baseline.price - price } : null;
}

// At most `perChain` rows per chain (of them `perFamily` of one brand), order
// kept. Pools arrive ranked by hotScore, and hotScore favours whichever chain has
// the most comparison coverage (measured 2026-11-11: a 40-row «Καθαριστικά» pool
// left room for only two chains, so the rail came out 8 My Market + 2 Μασούτης).
// Give it ALL the ranked rows: cut to «the hottest 150» first, a chain that is not
// among them stays out, and a shopper who follows only that chain sees no rail.
export function balanceByChain<T extends { supermarket: string | null; productName?: string | null }>(rows: T[], perChain: number, perFamily = Infinity): T[] {
  const used = new Map<string, number>();
  const brands = new Map<string, number>();
  return rows.filter((d) => {
    const chain = d.supermarket ?? '';
    const n = used.get(chain) ?? 0;
    if (n >= perChain) return false;
    const family = perFamily < Infinity ? familyKey(d.productName) : null;
    if (family) {
      const key = `${chain}|${family}`;
      const same = brands.get(key) ?? 0;
      if (same >= perFamily) return false;
      brands.set(key, same + 1);
    }
    used.set(chain, n + 1);
    return true;
  });
}

// Order for «Μεγάλες εκπτώσεις»: the printed percentage, nudged by department.
// Ranked on the percentage alone the rail was deodorant, floor wipes and a
// face towel — true, and useless for the weekly shop. Same judgement as
// hotness (−50 % on olive oil is news, on chewing gum it is not), same
// DEPT_PRIOR, here worth 2 percentage points per step.
export function savingRank(percent: number, category: string | null | undefined): number {
  return percent + 2 * (DEPT_PRIOR[category ?? ''] ?? 0);
}

const KNOWN = new Set<string>(DEPARTMENTS);

// Department rails: what this shopper looks at first (on-device interests,
// sent as a parameter — no profile is kept on the server), then the weekly
// shop's own order (hotness DEPT_PRIOR). «Άλλο» is not a department anyone
// browses.
export function orderDepartments(interests: string[] = []): { id: string; personal: boolean }[] {
  const mine = [...new Set(interests)].filter((c) => KNOWN.has(c) && c !== 'Άλλο');
  const rest = DEPARTMENTS.filter((c) => c !== 'Άλλο' && !mine.includes(c))
    .map((id, i) => ({ id, i }))
    .sort((a, b) => (DEPT_PRIOR[b.id] ?? 0) - (DEPT_PRIOR[a.id] ?? 0) || a.i - b.i)
    .map((x) => x.id);
  return [...mine.map((id) => ({ id, personal: true })), ...rest.map((id) => ({ id, personal: false }))];
}

// The aisle rails at the bottom of the home, the same for everyone (owner
// 2026-12-10: the shopper's own aisles jumped to the top and pushed the rest
// away). Order = what Greek households spend most on at the supermarket
// (ΕΛΣΤΑΤ Έρευνα Οικογενειακών Προϋπολογισμών 2025: κρέας 83,66 €/μήνα,
// γαλακτοκομικά & αυγά 59,37, λαχανικά 50,16, ψωμί & δημητριακά 49,60,
// φρούτα 29,83, ψάρια 27,00, έλαια 18,32), then household goods, then the rest.
export const AISLE_ORDER: string[] = [
  'Κρέας & Ψάρι', 'Γαλακτοκομικά & Είδη Ψυγείου', 'Φρούτα & Λαχανικά', 'Αρτοποιία',
  'Τυριά & Αλλαντικά', 'Είδη Παντοπωλείου', 'Πρωινό & Ροφήματα', 'Είδη Καθαρισμού & Σπιτιού',
  'Βρεφικά Είδη', 'Κατεψυγμένα', 'Κονσέρβες', 'Σαλάτες & Αλοιφές', 'Κάβα', 'Σνακ & Γλυκά',
  'Προσωπική Φροντίδα', 'Είδη Κατοικιδίων',
];
export function aisleOrder(): string[] {
  const known = AISLE_ORDER.filter((d) => KNOWN.has(d));
  return [...known, ...DEPARTMENTS.filter((d) => d !== 'Άλλο' && !known.includes(d))];
}

/** At most `per` rows per aisle, order kept: the first rails show the week's
 *  shop (milk, meat, cheese, coffee, detergent …), not five detergents. */
export function capPerCategory<T>(rows: T[], per: number): T[] {
  const used = new Map<string, number>();
  return rows.filter((r) => {
    const k = (r as { category?: string | null }).category ?? '';
    const n = used.get(k) ?? 0;
    if (n >= per) return false;
    used.set(k, n + 1);
    return true;
  });
}

/** Round-robin over several ranked pools («Για σένα» from 2–3 aisles). */
export function interleave<T>(pools: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...pools.map((p) => p.length));
  for (let i = 0; i < longest; i++) for (const p of pools) if (i < p.length) out.push(p[i]);
  return out;
}

// «Δημοφιλή τώρα» appears only when enough different shoppers clicked in the
// window for "popular" to mean something. Below that it is noise — often our
// own testing — and the rail is left out entirely.
export const POPULAR_MIN_SESSIONS = 30;
export const POPULAR_MIN_PER_DEAL = 3;
export function popularIsMeaningful(distinctSessions: number): boolean {
  return distinctSessions >= POPULAR_MIN_SESSIONS;
}
