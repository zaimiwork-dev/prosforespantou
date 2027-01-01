'use server';

// The app's home feed (GET /api/v1/feed): rails of offers, each defined by a
// fact about the offer. Rules and the reasoning are in lib/feed-sections.
//
// Two layers on purpose:
//   • POOLS — "the best candidates for each rail" — are the same for every
//     shopper, so they are built once per import (lib/shared-list), however
//     many phones open the app, all from ONE read of the live offers;
//   • ASSEMBLY — which rails, in what order, without repeating a product —
//     is per request and pure. The shopper's stores and interests arrive as
//     parameters from the device; no profile is read or written here.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { CARD_COLUMNS } from '@/lib/api/deal-card';
import { filed } from '@/lib/display-category';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { DEPARTMENTS } from '@/lib/categories';
import { CATEGORIES } from '@/lib/constants';
import { getPersonalPool, getWeeklyEssentials } from '@/actions/get-active-deals';
import { demandOf, STAPLE_DEMAND } from '@/lib/demand';
import { isSoldOutOnline } from '@/lib/sticker';
import { POPULAR_MIN_STORES, rankPopular, type PopularCandidate } from '@/lib/popular';
import { RETIRED_SUPERMARKET_IDS } from '@/lib/constants';
import { capPerFamily } from '@/lib/deal-family';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { byEndAt, byHot, endsSoon, loadLiveOffers, type LiveOffer } from '@/lib/live-offers';
import { sharedList } from '@/lib/shared-list';
import {
  aisleOrder,
  balanceByChain,
  capPerCategory,
  displayedSaving,
  HOME_V2_TITLES,
  interleave,
  markSeen,
  pickRail,
  popularIsMeaningful,
  POPULAR_MIN_PER_DEAL,
  RAIL_MIN,
  savingRank,
  type FeedSection,
  type RailRow,
} from '@/lib/feed-sections';

// «Τα πιο δημοφιλή» ranks light rows (lib/popular); the cards are fetched by
// id for the few that are shown.
type PopularRow = PopularCandidate & RailRow & { category: string | null };

const HOT: any = [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }];

const RAIL = 12; // cards per rail
const POPULAR_PER_AISLE = 2; // «Τα πιο δημοφιλή» is a weekly shop, not one aisle
const ESSENTIALS_RAIL = 12; // «Τα βασικά»: kinds in the rail; the full page has them all
const ESSENTIALS_MIN_KINDS = 4;
// Every pool holds each store's own best: a full rail and two to spare, for what
// the rails above already showed. With «Μόνο τα καταστήματά μου» a rail has nothing
// else to draw from: until 2026-12-24 the pools were the hottest 150 of all stores
// together, and ΑΒ's 1.200 offers gave its shoppers one aisle of sixteen, Lidl's two.
const PER_STORE = RAIL + 2;
const PER_BRAND = 2;
const MIN_SAVING_PERCENT = 15;
const MAX_SAVING_PERCENT = 75;
const MIN_SAVING_EUROS = 0.3; // «−20 %» on a 0,40 € item is not a headline
// «Αξίζει και αλλού»: only an exceptional deal earns a place outside the
// shopper's own stores.
const ELSEWHERE_MIN_PERCENT = 35;
const ELSEWHERE_MIN_EUROS = 1;
const ELSEWHERE_RAIL = 8;
const NEW_DAYS = 3;
const POPULAR_DAYS = 14;

const DEPT_IDS = DEPARTMENTS.filter((d) => d !== 'Άλλο');

type Row = RailRow & Record<string, any>;

const findCards = async (now: Date, extra: Record<string, any>, orderBy: any = HOT, take = 80) =>
  filed(await prisma.discount.findMany({ where: activePublicDealWhere(now, extra), select: CARD_COLUMNS, orderBy, take }));

// The saving the card prints is worth a headline.
const saves = (r: LiveOffer) => {
  const s = displayedSaving(r);
  return s != null && s.percent >= MIN_SAVING_PERCENT && s.percent <= MAX_SAVING_PERCENT && s.euros >= MIN_SAVING_EUROS;
};
// How much homes buy it (lib/demand), by its shelf.
const demand = (r: LiveOffer) => demandOf({ name: r.productName, shelf: { cat: r.browseCat, sub: r.browseSub, leaf: r.browseLeaf }, category: r.category, month: new Date().getMonth() + 1 });
// A basic of the weekly shop: the first rails keep to these.
const staple = (r: LiveOffer) => demand(r) >= STAPLE_DEMAND;
const savingScore = (r: LiveOffer) => savingRank(displayedSaving(r)?.percent ?? 0, demand(r));
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Every rail's candidates as ids, and each card once: an offer that is hot, new
// and ending soon is stored once, not three times.
const getFeedPools = sharedList(
  'feed-pools:v9',
  async () => {
    const now = Date.now();
    const live = [...(await loadLiveOffers())].sort(byHot);
    // Sold out at the store's e-shop: still an offer in its shops, but not one to open the
    // home with (persona test r10: three of the six first of «Λήγουν σύντομα»).
    const showable = live.filter((r) => !isSoldOutOnline(r.description));
    const best = (keep: (r: LiveOffer) => boolean, order?: (a: LiveOffer, b: LiveOffer) => number, perStore = PER_STORE) => {
      const rows = showable.filter(keep);
      return balanceByChain(order ? rows.sort(order) : rows, perStore, PER_BRAND);
    };
    const score = new Map(live.map((r) => [r.id, savingScore(r)]));
    const bySavingScore = (a: LiveOffer, b: LiveOffer) => score.get(b.id)! - score.get(a.id)! || byId(a, b);

    const rails: Record<string, LiveOffer[]> = {
      // «Τα πιο δημοφιλή», only if the popular ranking finds too few: the hottest staples.
      hot: best(staple, undefined, 20),
      // Savings the card can actually print: a was-price the store published or the
      // guarded «κανονικά ~X €» (lib/baseline-price). The everyday products apart:
      // the first savings rail is theirs alone.
      savings: best(saves, bySavingScore),
      stapleSavings: best((r) => saves(r) && staple(r), bySavingScore),
      // Cheapest of at least two OTHER chains: a claim worth a rail.
      cheapest: best((r) => r.isCheapestInCluster && r.comparisonCount >= 2),
      fresh: best((r) => r.createdAt >= now - NEW_DAYS * 86_400_000),
      ending: best((r) => endsSoon(r, now), byEndAt(now)),
    };
    for (const d of DEPT_IDS) rails[`dept:${d}`] = best((r) => r.category === d);

    const byChain: Record<string, number> = {};
    for (const r of live) if (r.supermarket) byChain[r.supermarket] = (byChain[r.supermarket] ?? 0) + 1;
    const ids = [...new Set(Object.values(rails).flat().map((r) => r.id))];
    return {
      total: live.length,
      byChain,
      cards: (await findCards(new Date(), { id: { in: ids } }, { id: 'asc' }, ids.length)) as Row[],
      rails: Object.fromEntries(Object.entries(rails).map(([name, rows]) => [name, rows.map((r) => r.id)])) as Record<string, string[]>,
    };
  },
  { warmed: true, inMemory: true },
);

// «Τα πιο δημοφιλή» (lib/popular): every live offer on a product that 5+ of
// the stores we follow sell, how many stores sell each, and — once enough
// different shoppers used the app (popularIsMeaningful) — how many of them
// clicked or listed each product. Shared by every shopper; ~5k light rows.
//
// With the cards of the first of each aisle, for all stores and for each one:
// what a home rail shows. Opening the app must not need the database: after a
// quiet hour two such reads alone took seconds (measured 2026-12-24).
const getPopularPool = sharedList(
  'feed-popular:v4',
  async () => {
    const now = new Date();
    const retired = [...RETIRED_SUPERMARKET_IDS];
    const since = new Date(now.getTime() - POPULAR_DAYS * 86_400_000);
    const [live, counted, [{ sessions }]] = await Promise.all([
      loadLiveOffers(),
      prisma.$queryRaw<{ id: string; n: number }[]>`
        select product_id::text as id, count(distinct supermarket)::int as n from chain_product_mappings
        where not (supermarket = any(${retired}))
        group by product_id having count(distinct supermarket) >= ${POPULAR_MIN_STORES}`,
      prisma.$queryRaw<{ sessions: number }[]>`
        select count(distinct "sessionId")::int as sessions from click_events
        where "eventType" in ('deal_click', 'list_add') and "sessionId" is not null and "createdAt" > ${since}`,
    ]);
    const picks = popularIsMeaningful(sessions)
      ? await prisma.$queryRaw<{ id: string; n: number }[]>`
          select d.product_id::text as id, count(distinct e."sessionId")::int as n
          from click_events e join discounts d on d.id = e."discountId"
          where e."eventType" in ('deal_click', 'list_add') and e."sessionId" is not null
            and e."createdAt" > ${since} and d.product_id is not null
          group by 1 having count(distinct e."sessionId") >= ${POPULAR_MIN_PER_DEAL}
          order by n desc limit 200`
      : [];
    const wanted = new Set([...counted.map((r) => r.id), ...picks.map((r) => r.id)]);
    const rows: PopularRow[] = live
      .filter((r) => r.productId != null && wanted.has(r.productId))
      .map((r) => ({
        id: r.id, productId: r.productId, supermarket: r.supermarket, discountedPrice: r.discountedPrice,
        productName: r.productName, hotScore: r.hotScore, category: r.category,
      }));
    const counts = new Set(rows.map((r) => r.productId));
    const stores = counted.filter((r) => counts.has(r.id)).map((r) => [r.id, r.n] as [string, number]);
    const picked = picks.map((r) => [r.id, r.n] as [string, number]);
    const first = new Set<string>();
    for (const store of [null, ...new Set(rows.map((r) => r.supermarket))]) {
      const own = store === null ? rows : rows.filter((r) => r.supermarket === store);
      for (const r of capPerCategory(rankPopular(own, new Map(stores), new Map(picked)), POPULAR_PER_AISLE)) first.add(r.id);
    }
    return { rows, stores, picks: picked, cards: (await findCards(now, { id: { in: [...first] } }, { id: 'asc' }, first.size)) as Row[] };
  },
  { warmed: true, inMemory: true },
);

// The popular offers for these stores (null = every store), best first.
async function popularRanked(allow: Set<string> | null): Promise<PopularRow[]> {
  const pool = await getPopularPool();
  const rows = allow ? pool.rows.filter((r) => r.supermarket != null && allow.has(r.supermarket)) : pool.rows;
  return rankPopular(rows, new Map(pool.stores), new Map(pool.picks));
}

// Full cards for the chosen rows, in their order: from the list, and from the
// database only those it does not hold.
async function popularCards(picked: { id: string }[]): Promise<Row[]> {
  const byId = new Map((await getPopularPool()).cards.map((r) => [r.id, r]));
  const missing = picked.filter((r) => !byId.has(r.id)).map((r) => r.id);
  if (missing.length > 0) for (const r of await findCards(new Date(), { id: { in: missing } }, HOT, missing.length)) byId.set(r.id, r as Row);
  return picked.map((r) => byId.get(r.id)).filter((r): r is Row => r != null);
}

/**
 * The page behind «Τα πιο δημοφιλή» → «Όλες» (GET /api/v1/popular): the same
 * ranking as the home rail, more of it — at most two per brand and ten per
 * aisle, the aisles taken in turn (best first) so nappies, say, do not bunch
 * at the top just because every store stocks them.
 */
export async function getPopular(input: { chains?: string[]; limit?: number } = {}) {
  return await Sentry.withServerActionInstrumentation('getPopular', { recordResponse: false }, async () => {
    try {
      const chains = [...new Set(input.chains ?? [])].slice(0, 10);
      const ranked = await popularRanked(chains.length > 0 ? new Set(chains) : null);
      const byAisle = new Map<string, PopularRow[]>();
      for (const r of capPerCategory(capPerFamily(dedupeDeals(ranked, { crossChain: true }), 2), 10)) {
        const k = r.category ?? '';
        byAisle.set(k, [...(byAisle.get(k) ?? []), r]);
      }
      const picked = interleave([...byAisle.values()]).slice(0, input.limit ?? 60);
      return await popularCards(picked);
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error building popular:', error);
      return [] as Row[];
    }
  });
}

const deptTitle = (id: string) => {
  const c = CATEGORIES.find((x) => x.id === id) as { id: string; label: string; full?: string } | undefined;
  return c?.full ?? id;
};

// only: the app's «Μόνο τα καταστήματά μου» (owner 2026-12-02, after a tester
// who shops only at ΑΒ and Σκλαβενίτης kept seeing Bazaar and Lidl): every
// rail keeps only those stores, and the «Από τα καταστήματά σου» rail is not
// needed — except one «Αξίζει και αλλού» rail of exceptional deals elsewhere
// (owner 2026-12-03). The pools stay shared and cached; the filter is per request.
export async function getFeed(input: { chains?: string[]; interests?: string[]; only?: boolean; layout?: 'v2' } = {}) {
  return await Sentry.withServerActionInstrumentation('getFeed', { recordResponse: false }, async () => {
    try {
      const chains = [...new Set(input.chains ?? [])].slice(0, 10);
      const allow = input.only && chains.length > 0 ? new Set(chains) : null;
      const keep = <T extends Row>(rows: T[]): T[] => (allow ? rows.filter((r) => r.supermarket != null && allow.has(r.supermarket)) : rows);
      // Asked for together: on a day's first build all three share one read.
      const [shared, essentials, ranked, mine] = await Promise.all([
        getFeedPools(),
        getWeeklyEssentials({ chains: allow ? [...allow] : undefined, limit: ESSENTIALS_RAIL }),
        popularRanked(allow),
        chains.length > 0 && !allow && input.layout !== 'v2' ? getPersonalPool([], chains, 60) : Promise.resolve({ deals: [] as Row[] }),
      ]);
      const card = new Map(shared.cards.map((r) => [r.id, r]));
      const rail = (name: string): Row[] => (shared.rails[name] ?? []).map((id) => card.get(id)).filter((r): r is Row => r != null);
      const pools = {
        hot: rail('hot'), savings: rail('savings'), stapleSavings: rail('stapleSavings'),
        cheapest: rail('cheapest'), fresh: rail('fresh'), ending: rail('ending'),
      };
      const byDept: Record<string, Row[]> = Object.fromEntries(DEPT_IDS.map((d) => [d, keep(rail(`dept:${d}`))]));

      const seen = new Set<string>();
      const sections: FeedSection<Row>[] = [];
      const add = (s: Omit<FeedSection<Row>, 'rows'>, rows: Row[]) => {
        if (rows.length > 0) sections.push({ ...s, rows });
      };

      // «Τα πιο δημοφιλή»: two per aisle so the rail is a weekly shop, one per
      // brand (pickRail); the old staples-by-hot-score rail only if the
      // ranking finds too few (it should not: thousands qualify).
      const popularRail = async () => {
        const rows = await popularCards(pickRail(capPerCategory(ranked, POPULAR_PER_AISLE), { limit: RAIL, seen }));
        return rows.length >= RAIL_MIN ? rows : pickRail(capPerCategory<Row>(keep(pools.hot), POPULAR_PER_AISLE), { limit: RAIL, seen });
      };

      const deptRail = (id: string) =>
        add(
          { id: `dept:${id}`, title: deptTitle(id), subtitle: null, seeAll: { category: id } },
          pickRail(byDept[id] ?? [], { limit: 10, seen }),
        );
      // The pool is in order already (bySavingScore).
      const worth = (rows: Row[], minPercent: number, minEuros: number) => rows.filter((row) => {
        const saving = displayedSaving(row as never);
        return saving != null && saving.percent >= minPercent && saving.euros >= minEuros;
      });
      // The small card of the home prints the store's own crossed-out price and nothing else, so under
      // «Μεγαλύτερες εκπτώσεις» those come first; a saving only our price history knows fills up
      // (persona test r10: two of its cards showed no discount at all).
      const crossedFirst = (rows: Row[]) => [...rows.filter((r) => r.originalPrice != null), ...rows.filter((r) => r.originalPrice == null)];
      const { savings, stapleSavings } = pools;
      // The headline count: only their stores' offers when that is all they see.
      const total = allow ? [...allow].reduce((n, c) => n + (shared.byChain[c] ?? 0), 0) : shared.total;

      // The 2026-12-15 home (app sends ?v=2): the four server sections with
      // short names, no subtitles, every one with «Όλες» where a list exists,
      // and no product twice — «Τα βασικά» is on top now, so what it shows is
      // not repeated below. «Για σένα» is the phone's (POST /api/v1/for-you).
      if (input.layout === 'v2') {
        const ess = essentials as Row[];
        if (ess.length >= ESSENTIALS_MIN_KINDS) {
          add({ id: 'essentials', title: HOME_V2_TITLES.essentials, subtitle: null, seeAll: { screen: 'essentials' } }, ess);
          markSeen(ess, seen);
        }
        add({ id: 'popular', title: HOME_V2_TITLES.popular, subtitle: null, seeAll: { screen: 'popular' } }, await popularRail());
        // The biggest real savings on everyday products; all products when the
        // shopper's stores have too few of those this week.
        const staplesDrops = pickRail(capPerCategory<Row>(crossedFirst(keep(stapleSavings)), 3), { limit: RAIL, seen });
        if (staplesDrops.length > 0) {
          add({ id: 'drops-staples', title: HOME_V2_TITLES.drops, subtitle: null, seeAll: { sort: 'discount' } }, staplesDrops);
        } else {
          add(
            { id: 'drops', title: HOME_V2_TITLES.drops, subtitle: null, seeAll: { sort: 'discount' } },
            pickRail(crossedFirst(keep(savings)), { limit: RAIL, seen }),
          );
        }
        add(
          { id: 'ending', title: HOME_V2_TITLES.ending, subtitle: null, seeAll: { sort: 'expiring' } },
          pickRail(keep(pools.ending), { limit: RAIL, seen, perFamily: 2 }),
        );
        // Every aisle (ΕΛΣΤΑΤ 2025 order), 12 cards = two full pages of six.
        for (const d of aisleOrder()) {
          add({ id: `dept:${d}`, title: deptTitle(d), subtitle: null, seeAll: { category: d } }, pickRail(byDept[d] ?? [], { limit: RAIL, seen }));
        }
        return { total, sections };
      }

      // Order (owner 2026-12-10: «πρώτα τα πιο χοτ προϊόντα που αγοράζονται
      // παραπάνω, μετά τις μεγαλύτερες εκπτώσεις πάλι σε χοτ προϊόντα, μετά
      // προτεινόμενα»). Reasoning and sources: CONTEXT.md «Home order».
      // 1. The products most households buy, on offer: what several different
      //    shoppers actually clicked first (only with real traffic), then the
      //    basics with the highest hot score (lib/hotness).
      add({ id: 'popular', title: 'Τα πιο δημοφιλή σε προσφορά', subtitle: 'Όσα αγοράζονται πιο συχνά', seeAll: null }, await popularRail());

      // 2. The biggest real savings — on those same everyday products.
      add(
        { id: 'drops-staples', title: 'Μεγάλες εκπτώσεις σε δημοφιλή', subtitle: 'Η μεγαλύτερη μείωση τιμής σε όσα αγοράζεις συχνά', seeAll: { sort: 'discount' } },
        pickRail(capPerCategory<Row>(keep(stapleSavings), 3), { limit: RAIL, seen }),
      );

      // 3. «Τα βασικά της εβδομάδας»: one recognised offer per household basic,
      //    picked inside the shopper's stores (getWeeklyEssentials). A fixed
      //    list, so it may repeat a product shown above and is NOT added to
      //    `seen`; shown whenever at least four kinds have an offer.
      const ess = essentials as Row[];
      if (ess.length >= ESSENTIALS_MIN_KINDS) {
        add(
          { id: 'essentials', title: 'Τα βασικά της εβδομάδας', subtitle: 'Μία προσφορά για κάθε είδος που αγοράζεις συχνά', seeAll: { screen: 'essentials' } },
          ess,
        );
      }

      // 4. «Για σένα» is no longer a server rail (2026-12-15): the phone builds it
      //    from its own taste profile (POST /api/v1/for-you, lib/for-you), and
      //    `interests` is accepted from older apps but unused.

      // 5. The shopper's own stores, shared evenly between them.
      if (chains.length > 0 && !allow) {
        add(
          { id: 'mine', title: 'Από τα καταστήματά σου', subtitle: null, seeAll: { chain: chains.join(',') } },
          pickRail(mine.deals as Row[], { limit: RAIL, seen, perChain: Math.max(2, Math.ceil(RAIL / chains.length)) }),
        );
      }

      // «Αξίζει και αλλού» (owner 2026-12-03): with only their stores on, ONE
      // row of exceptional deals at the other stores, at most two per store.
      if (allow) {
        const others = savings.filter((r) => r.supermarket != null && !allow.has(r.supermarket));
        add(
          { id: 'elsewhere', title: 'Αξίζει και αλλού', subtitle: 'Μεγάλες προσφορές σε άλλα καταστήματα', seeAll: null },
          pickRail(worth(others, ELSEWHERE_MIN_PERCENT, ELSEWHERE_MIN_EUROS), { limit: ELSEWHERE_RAIL, seen, perChain: 2 }),
        );
      }

      add(
        { id: 'cheapest', title: 'Φθηνότερα από αλλού', subtitle: 'Το ίδιο προϊόν κοστίζει περισσότερο στα άλλα καταστήματα', seeAll: null },
        pickRail(keep(pools.cheapest), { limit: RAIL, seen }),
      );
      // Every big saving, not only on staples.
      add(
        { id: 'drops', title: 'Όλες οι μεγάλες εκπτώσεις', subtitle: 'Με τη μεγαλύτερη μείωση τιμής', seeAll: { sort: 'discount' } },
        pickRail(keep(savings), { limit: RAIL, seen }),
      );
      add(
        { id: 'new', title: 'Νέες προσφορές', subtitle: `Μπήκαν τις τελευταίες ${NEW_DAYS} μέρες`, seeAll: { sort: 'newest' } },
        pickRail(keep(pools.fresh), { limit: RAIL, seen }),
      );
      add(
        { id: 'ending', title: 'Τελειώνουν σύντομα', subtitle: 'Πρόλαβε πριν λήξουν', seeAll: { sort: 'expiring' } },
        pickRail(keep(pools.ending), { limit: RAIL, seen, perFamily: 2 }),
      );

      // 6. Every aisle, in the order households spend on them (ΕΛΣΤΑΤ 2025).
      for (const d of aisleOrder()) deptRail(d);

      return { total, sections };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error building feed:', error);
      return { total: 0, sections: [] as FeedSection<Row>[] };
    }
  });
}
