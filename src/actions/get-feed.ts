'use server';

// The app's home feed (GET /api/v1/feed): rails of offers, each defined by a
// fact about the offer. Rules and the reasoning are in lib/feed-sections.
//
// Two layers on purpose:
//   • POOLS — "the best candidates for each rail" — are the same for every
//     shopper, so they are cached for five minutes (one set of queries per
//     five minutes, however many phones open the app);
//   • ASSEMBLY — which rails, in what order, without repeating a product —
//     is per request and pure. The shopper's stores and interests arrive as
//     parameters from the device; no profile is read or written here.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { unstable_cache } from 'next/cache';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { DEPARTMENTS } from '@/lib/categories';
import { CATEGORIES } from '@/lib/constants';
import { getPersonalPool, getWeeklyEssentials } from '@/actions/get-active-deals';
import { isStaple } from '@/lib/hotness';
import { POPULAR_MIN_STORES, rankPopular, type PopularCandidate } from '@/lib/popular';
import { RETIRED_SUPERMARKET_IDS } from '@/lib/constants';
import { capPerFamily } from '@/lib/deal-family';
import { dedupeDeals } from '@/lib/dedupe-deals';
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
const POPULAR_SELECT = {
  id: true, productId: true, supermarket: true, discountedPrice: true, productName: true, hotScore: true, category: true,
} as const;
type PopularRow = PopularCandidate & RailRow & { category: string | null };

// Exactly the columns toDealCard reads (lib/api/deal-card Row) — about a third
// of a full row, which keeps a cached pool far below the 2 MB entry limit.
const CARD_SELECT = {
  id: true, productId: true, supermarket: true, productName: true, category: true,
  discountedPrice: true, originalPrice: true, discountPercent: true, description: true,
  priceVerdict: true, baselinePrice: true, baselineAt: true, impliedPercent: true,
  comparisonCount: true, isCheapestInCluster: true, imageUrl: true,
  validFrom: true, validUntil: true, datesFromSource: true, updatedAt: true,
  source: true, isFeatured: true, featuredLabel: true, hotScore: true,
  product: { select: { name: true, imageUrl: true, unitInfo: true } },
} as const;
const HOT: any = [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }];

const RAIL = 12; // cards per rail
const ESSENTIALS_RAIL = 12; // «Τα βασικά»: kinds in the rail; the full page has them all
const ESSENTIALS_MIN_KINDS = 4;
// Department pools: the hottest 150, then each chain's best 8 (balanceByChain).
const DEPT_FETCH = 150;
const DEPT_PER_CHAIN = 8;
const MIN_SAVING_PERCENT = 15;
const MIN_SAVING_EUROS = 0.3; // «−20 %» on a 0,40 € item is not a headline
// «Αξίζει και αλλού»: only an exceptional deal earns a place outside the
// shopper's own stores.
const ELSEWHERE_MIN_PERCENT = 35;
const ELSEWHERE_MIN_EUROS = 1;
const ELSEWHERE_RAIL = 8;
const NEW_DAYS = 3;
const POPULAR_DAYS = 14;

type Row = RailRow & Record<string, any>;

const findCards = (now: Date, extra: Record<string, any>, orderBy: any = HOT, take = 80) =>
  prisma.discount.findMany({ where: activePublicDealWhere(now, extra), select: CARD_SELECT, orderBy, take });

// One cache entry per department, so no entry grows with the number of rails.
const getDeptPool = unstable_cache(
  async (category: string) => {
    const rows = await findCards(new Date(), { category }, HOT, DEPT_FETCH);
    return balanceByChain(rows as Row[], DEPT_PER_CHAIN);
  },
  ['feed:dept:v1'],
  { tags: ['deals:default'], revalidate: 300 },
);

const getFeedPools = unstable_cache(
  async () => {
    const now = new Date();
    const find = (extra: Record<string, any>, orderBy: any = HOT, take = 80) => findCards(now, extra, orderBy, take);

    const [hot, published, implied, cheapest, fresh, ending, total] = await Promise.all([
      // «Τα πιο δημοφιλή σε προσφορά»: the hottest offers; staples kept at assembly.
      find({}, HOT, 1200),
      // Savings the card can actually print: a chain-published was-price …
      find({ originalPrice: { not: null }, discountPercent: { gte: MIN_SAVING_PERCENT, lte: 75 } },
        [{ discountPercent: 'desc' }, { id: 'asc' }], 150),
      // … or the guarded «κανονικά ~X €» baseline (lib/baseline-price).
      find({ originalPrice: null, baselinePrice: { not: null }, impliedPercent: { gte: MIN_SAVING_PERCENT } },
        [{ impliedPercent: 'desc' }, { id: 'asc' }], 150),
      // Cheapest of at least two OTHER chains: a claim worth a rail.
      find({ isCheapestInCluster: true, comparisonCount: { gte: 2 } }, HOT, 200),
      find({ createdAt: { gte: new Date(now.getTime() - NEW_DAYS * 86_400_000) } }, HOT, 250),
      // Only end dates the chain itself published — our ingest default (+14
      // days) is not a deadline and must not be sold as one.
      find({ datesFromSource: true, validUntil: { gt: now, lte: new Date(now.getTime() + 7 * 86_400_000) } },
        [{ validUntil: 'asc' }, { hotScore: 'desc' }, { id: 'asc' }], 60),
      prisma.discount.count({ where: activePublicDealWhere(now) }),
    ]);

    return {
      published, implied, ending, total,
      hot: balanceByChain((hot as Row[]).filter(staple), 20),
      cheapest: balanceByChain(cheapest as Row[], 12),
      fresh: balanceByChain(fresh as Row[], 15),
    };
  },
  ['feed:pools:v3'],
  { tags: ['deals:default'], revalidate: 300 },
);

// «Τα πιο δημοφιλή» (lib/popular): every live offer on a product that 5+ of
// the stores we follow sell, how many stores sell each, and — once enough
// different shoppers used the app (popularIsMeaningful) — how many of them
// clicked or listed each product. Shared by every shopper, cached like the
// other pools; ~5k light rows.
const getPopularPool = unstable_cache(
  async () => {
    const now = new Date();
    const retired = [...RETIRED_SUPERMARKET_IDS];
    const counted = await prisma.$queryRaw<{ id: string; n: number }[]>`
      select product_id::text as id, count(distinct supermarket)::int as n from chain_product_mappings
      where not (supermarket = any(${retired}))
      group by 1 having count(distinct supermarket) >= ${POPULAR_MIN_STORES}`;
    const since = new Date(now.getTime() - POPULAR_DAYS * 86_400_000);
    const [{ sessions }] = await prisma.$queryRaw<{ sessions: number }[]>`
      select count(distinct "sessionId")::int as sessions from click_events
      where "eventType" in ('deal_click', 'list_add') and "sessionId" is not null and "createdAt" > ${since}`;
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
    const all = await prisma.discount.findMany({ where: activePublicDealWhere(now), select: POPULAR_SELECT });
    const rows = (all as PopularRow[]).filter((r) => r.productId != null && wanted.has(r.productId));
    const counts = new Set(rows.map((r) => r.productId));
    return {
      rows,
      stores: counted.filter((r) => counts.has(r.id)).map((r) => [r.id, r.n] as [string, number]),
      picks: picks.map((r) => [r.id, r.n] as [string, number]),
    };
  },
  ['feed:popular:v1'],
  { tags: ['deals:default'], revalidate: 300 },
);

// The popular offers for these stores (null = every store), best first.
async function popularRanked(allow: Set<string> | null): Promise<PopularRow[]> {
  const pool = await getPopularPool();
  const rows = allow ? pool.rows.filter((r) => r.supermarket != null && allow.has(r.supermarket)) : pool.rows;
  return rankPopular(rows, new Map(pool.stores), new Map(pool.picks));
}

// Full cards for the chosen rows, in their order.
async function cardsFor(picked: { id: string }[]): Promise<Row[]> {
  if (picked.length === 0) return [];
  const rows = (await findCards(new Date(), { id: { in: picked.map((r) => r.id) } }, HOT, picked.length)) as Row[];
  const byId = new Map(rows.map((r) => [r.id, r]));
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
      return await cardsFor(picked);
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error building popular:', error);
      return [] as Row[];
    }
  });
}

// A weekly-shop staple for the first two rails. Personal care is left out:
// «καφέ» (the colour) made a hair-colour spray a «coffee» (2026-12-10).
const staple = (r: Row) => isStaple(r.productName) && r.category !== 'Προσωπική Φροντίδα';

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
      const [pools, essentials, mine] = await Promise.all([
        getFeedPools(),
        getWeeklyEssentials({ chains: allow ? [...allow] : undefined, limit: ESSENTIALS_RAIL }),
        chains.length > 0 && !allow ? getPersonalPool([], chains, 60) : Promise.resolve({ deals: [] as Row[] }),
      ]);
      // Department pools a few at a time: the pooler behind DATABASE_URL is
      // small, and after the first request these are cache reads.
      const byDept: Record<string, Row[]> = {};
      const deptIds = DEPARTMENTS.filter((d) => d !== 'Άλλο');
      for (let i = 0; i < deptIds.length; i += 4) {
        const chunk = deptIds.slice(i, i + 4);
        const rows = await Promise.all(chunk.map((d) => getDeptPool(d)));
        chunk.forEach((d, j) => { byDept[d] = keep(rows[j] as Row[]); });
      }

      const seen = new Set<string>();
      const sections: FeedSection<Row>[] = [];
      const add = (s: Omit<FeedSection<Row>, 'rows'>, rows: Row[]) => {
        if (rows.length > 0) sections.push({ ...s, rows });
      };

      // «Τα πιο δημοφιλή»: two per aisle so the rail is a weekly shop, one per
      // brand (pickRail); the old staples-by-hot-score rail only if the
      // ranking finds too few (it should not: thousands qualify).
      const popularRail = async () => {
        const rows = await cardsFor(pickRail(capPerCategory(await popularRanked(allow), 2), { limit: RAIL, seen }));
        return rows.length >= RAIL_MIN ? rows : pickRail(capPerCategory<Row>(keep(pools.hot as Row[]), 2), { limit: RAIL, seen });
      };

      const deptRail = (id: string) =>
        add(
          { id: `dept:${id}`, title: deptTitle(id), subtitle: null, seeAll: { category: id } },
          pickRail(byDept[id] ?? [], { limit: 10, seen }),
        );
      const bySaving = (rows: Row[], minPercent: number, minEuros: number) => rows
        .map((row) => ({ row, saving: displayedSaving(row as never) }))
        .filter((x) => x.saving && x.saving.percent >= minPercent && x.saving.euros >= minEuros)
        .sort((a, b) =>
          savingRank(b.saving!.percent, b.row.category) - savingRank(a.saving!.percent, a.row.category)
          || a.row.id.localeCompare(b.row.id))
        .map((x) => x.row);
      const savings = [...(pools.published as Row[]), ...(pools.implied as Row[])];
      // The headline count: only their stores' offers when that is all they see.
      const totalOf = async () => allow
        ? await prisma.discount.count({ where: activePublicDealWhere(new Date(), { supermarket: { in: [...allow] } }) })
        : (pools.total as number);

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
        const staplesDrops = pickRail(capPerCategory<Row>(bySaving(keep(savings).filter(staple), MIN_SAVING_PERCENT, MIN_SAVING_EUROS), 3), { limit: RAIL, seen });
        if (staplesDrops.length > 0) {
          add({ id: 'drops-staples', title: HOME_V2_TITLES.drops, subtitle: null, seeAll: { sort: 'discount' } }, staplesDrops);
        } else {
          add(
            { id: 'drops', title: HOME_V2_TITLES.drops, subtitle: null, seeAll: { sort: 'discount' } },
            pickRail(bySaving(keep(savings), MIN_SAVING_PERCENT, MIN_SAVING_EUROS), { limit: RAIL, seen }),
          );
        }
        add(
          { id: 'ending', title: HOME_V2_TITLES.ending, subtitle: null, seeAll: { sort: 'expiring' } },
          pickRail(keep(pools.ending as Row[]), { limit: RAIL, seen, perFamily: 2 }),
        );
        // Every aisle (ΕΛΣΤΑΤ 2025 order), 12 cards = two full pages of six.
        for (const d of aisleOrder()) {
          add({ id: `dept:${d}`, title: deptTitle(d), subtitle: null, seeAll: { category: d } }, pickRail(byDept[d] ?? [], { limit: RAIL, seen }));
        }
        return { total: await totalOf(), sections };
      }

      // Order (owner 2026-12-10: «πρώτα τα πιο χοτ προϊόντα που αγοράζονται
      // παραπάνω, μετά τις μεγαλύτερες εκπτώσεις πάλι σε χοτ προϊόντα, μετά
      // προτεινόμενα»). Reasoning and sources: CONTEXT.md «Home order».
      // 1. The products most households buy, on offer: what several different
      //    shoppers actually clicked first (only with real traffic), then the
      //    staples with the highest hot score (lib/hotness: KVI, brand, mechanic).
      add({ id: 'popular', title: 'Τα πιο δημοφιλή σε προσφορά', subtitle: 'Όσα αγοράζονται πιο συχνά', seeAll: null }, await popularRail());

      // 2. The biggest real savings — on those same everyday products.
      add(
        { id: 'drops-staples', title: 'Μεγάλες εκπτώσεις σε δημοφιλή', subtitle: 'Η μεγαλύτερη μείωση τιμής σε όσα αγοράζεις συχνά', seeAll: { sort: 'discount' } },
        pickRail(capPerCategory<Row>(bySaving(keep(savings).filter(staple), MIN_SAVING_PERCENT, MIN_SAVING_EUROS), 3), { limit: RAIL, seen }),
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
          pickRail(bySaving(others, ELSEWHERE_MIN_PERCENT, ELSEWHERE_MIN_EUROS), { limit: ELSEWHERE_RAIL, seen, perChain: 2 }),
        );
      }

      add(
        { id: 'cheapest', title: 'Φθηνότερα από αλλού', subtitle: 'Το ίδιο προϊόν κοστίζει περισσότερο στα άλλα καταστήματα', seeAll: null },
        pickRail(keep(pools.cheapest as Row[]), { limit: RAIL, seen }),
      );
      // Every big saving, not only on staples.
      add(
        { id: 'drops', title: 'Όλες οι μεγάλες εκπτώσεις', subtitle: 'Με τη μεγαλύτερη μείωση τιμής', seeAll: { sort: 'discount' } },
        pickRail(bySaving(keep(savings), MIN_SAVING_PERCENT, MIN_SAVING_EUROS), { limit: RAIL, seen }),
      );
      add(
        { id: 'new', title: 'Νέες προσφορές', subtitle: `Μπήκαν τις τελευταίες ${NEW_DAYS} μέρες`, seeAll: { sort: 'newest' } },
        pickRail(keep(pools.fresh as Row[]), { limit: RAIL, seen }),
      );
      add(
        { id: 'ending', title: 'Τελειώνουν σύντομα', subtitle: 'Πρόλαβε πριν λήξουν', seeAll: { sort: 'expiring' } },
        pickRail(keep(pools.ending as Row[]), { limit: RAIL, seen, perFamily: 2 }),
      );

      // 6. Every aisle, in the order households spend on them (ΕΛΣΤΑΤ 2025).
      for (const d of aisleOrder()) deptRail(d);

      return { total: await totalOf(), sections };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error building feed:', error);
      return { total: 0, sections: [] as FeedSection<Row>[] };
    }
  });
}
