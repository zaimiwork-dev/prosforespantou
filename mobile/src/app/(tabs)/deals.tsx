// Προσφορές — every active offer, like the website's offers page
// (DealsClient) over GET /api/v1/deals. One filter row («Φίλτρα» + sort) opens
// a bottom sheet; pages of 24 load as the list nears its end. Several chains
// are ONE request (chain=ab,lidl), so ranking and paging stay correct.
import { BrowseEntry, LeafletEntry } from '@/components/browse-entry';
import { SearchField } from '@/components/search-field';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useScrollToTop } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api, type BrowseBranch, type DealCard, type DealSort, type OfferTreeNode } from '@/lib/api';
import { useMeta } from '@/lib/chains';
import { nodesFor, placeForDept, placeFromParams, placeKey } from '@/lib/offer-tree';
import { OfferCategories } from '@/components/filters/offer-categories';
import { DealCardView } from '@/components/deal-card';
import { dealsApart } from '@/lib/tell-apart';
import { chainsOf, linkKey } from '@/components/deals/deals-link';
import { NO_LIST, PAGE, readAgain, requestKey, requestOf, statusOf, withFailure, withFirstPage, withNextPage, withRenewal, withoutFailure } from '@/components/deals/deals-list-model';
import { isOutdated, keptAfterFailure, shouldRenew } from '@/components/offers-age';
import { useComingBack } from '@/components/use-coming-back';
import { StaleBanner } from '@/components/ui/stale-banner';
import { foundMore, resultsLine } from '@/lib/results-line';
import { countOf } from '@/components/home/count';
import { RelatedDeals } from '@/components/search/related-deals';
import { relatedFrom, sortDeals, type AnySort } from '@/components/search/search-model';
import { track } from '@/lib/analytics';
import { getSettings, useSettings } from '@/lib/settings';
import { useChainList } from '@/components/filters/use-chain-list';
import { FilterSheet, NO_FILTERS, SORTS, activeCount, effectiveChains, type Filters } from '@/components/filters/filter-sheet';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

// The home screen links here with ?chain=<id> or ?category=<id>; otherwise
// the shopper starts on «Τα καταστήματά μου» when they picked stores.
const asSort = (v?: string): DealSort | undefined => SORTS.find((s) => s.id === v)?.id;

// The shopper's last chosen sort, for the next time this tab is built (round
// 4: «the sort resets when I leave the tab»). Per app run; a link's ?sort wins.
let lastSort: DealSort | null = null;

function initialFilters(chain?: string, category?: string, sort?: DealSort): Filters {
  if (chain || category || sort) {
    // A sort or aisle link («Μεγάλες εκπτώσεις › Όλες») keeps «Μόνο τα
    // καταστήματά μου»: it opened all 15.081 offers while the home said 3.642
    // for their stores (persona test r3). A link naming a store shows that store.
    const st = getSettings();
    const mine = !chain && st.onlyMine && st.myChains.length > 0;
    return { ...NO_FILTERS, chains: chainsOf(chain), categories: category ? [category] : [], sort: sort ?? NO_FILTERS.sort, mine };
  }
  // Follows «Όλα / Μόνο τα καταστήματά μου», as a change of it does below.
  const st = getSettings();
  return { ...NO_FILTERS, mine: st.onlyMine && st.myChains.length > 0, sort: lastSort ?? NO_FILTERS.sort };
}

// The tree branch a link names: ?cat=&sub=&leaf=, or an old aisle (?category=)
// that has one tree group (lib/offer-tree). Null = all categories.
const linkPlace = (cat?: string, sub?: string, leaf?: string, category?: string): BrowseBranch | null =>
  placeFromParams(cat, sub, leaf) ?? (cat ? null : placeForDept(category));

const NO_STORES: string[] = [];

// A word typed here keeps the order chosen for the list: «ρύζι» under «Φθηνότερο ανά
// κιλό» began at 8,14 €/κιλό with the 3,30 € one second (persona test r10). Popularity
// and novelty say nothing about a word: there the best match is first.
const FOUND_ORDER: Record<DealSort, AnySort> = {
  hot: 'relevance', newest: 'relevance', expiring: 'expiring', discount: 'discount', price_asc: 'price', price_desc: 'price_desc', unit_asc: 'unit',
};

// A stable empty list, so a missing /meta does not hand the filter sheet a new array every render.
const NO_CATEGORIES: { id: string; label: string; full: string; offers: number }[] = [];

// `asPage`: opened as the «aisle» page (app/aisle.tsx), under a top bar that
// already says where you are — no own title, no top inset.
export default function DealsScreen({ asPage = false }: { asPage?: boolean } = {}) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { width } = useWindowDimensions();
  const { chains } = useChainList();
  const { myChains, onlyMine } = useSettings();
  const categories = useMeta().meta?.categories ?? NO_CATEGORIES;
  const listRef = useRef<FlatList<DealCard>>(null);
  // Tapping «Προσφορές» while it is open goes back to the top.
  useScrollToTop(listRef);
  const params = useLocalSearchParams<{ chain?: string; category?: string; sort?: string; cat?: string; sub?: string; leaf?: string; t?: string }>();
  const pChain = one(params.chain);
  const pCat = one(params.cat);
  const pSub = one(params.sub);
  const pLeaf = one(params.leaf);
  const linked = linkPlace(pCat, pSub, pLeaf, one(params.category));
  // An old aisle with no one tree group keeps the old filter («Πρωινό & Ροφήματα»).
  const pCategory = linked ? undefined : one(params.category);
  // «Όλες» on the home screen's «Τελειώνουν σύντομα» rail sends ?sort=expiring.
  const pSort = asSort(one(params.sort));

  const [filters, setFilters] = useState<Filters>(() => initialFilters(pChain, pCategory, pSort));
  // The category (owner 2026-12-16: sub-categories on Προσφορές too).
  const [place, setPlace] = useState<BrowseBranch | null>(linked);
  const placeK = placeKey(place);
  const [tree, setTree] = useState<OfferTreeNode[] | null>(null);
  const mineKey = myChains.join(',');
  const chainKey = useMemo(() => effectiveChains(filters, mineKey ? mineKey.split(',') : []).join(','), [filters, mineKey]);
  // Search inside the picked store(s) (owner 2026-12-16: «I tap Lidl on Αρχική
  // … and I can't search; I must be able to search there too»), and in all of
  // them when none is picked (owner 2026-12-31: the box is always there). Live
  // from two letters, through GET /api/v1/search; it replaces the list while on.
  const stores = filters.mine ? NO_STORES : filters.chains;
  const [text, setText] = useState('');
  const [seenStores, setSeenStores] = useState(chainKey);
  if (seenStores !== chainKey) {
    setSeenStores(chainKey);
    setText('');
  }
  const typed = text.trim();
  const findKey = typed.length >= 2 ? `${chainKey}|${typed}` : '';
  const [found, setFound] = useState<{ key: string; deals: DealCard[]; total?: number; strong?: number; failed?: true; loadedAt: number | null; stale: boolean } | null>(null);
  // Bumped to ask the same words again.
  const [findAgain, setFindAgain] = useState(0);
  const foundFor = useRef('');
  const [sheet, setSheet] = useState<null | 'filters' | 'sort'>(null);
  const catKey = filters.categories.join(',');
  const sort = filters.sort;
  // Bumped by retry / pull-to-refresh to re-run the load with the same filters.
  const [reloadKey, setReloadKey] = useState(0);

  // What the list asks the server for. The cards remember which request they
  // answer, so «loading» is never a flag to set (components/deals/deals-list-model).
  const key = requestKey(chainKey ? chainKey.split(',') : [], filters.categories, sort, place);
  const [list, setList] = useState(NO_LIST);
  const status = statusOf(list, key);
  const total = list.total;
  const [refreshing, setRefreshing] = useState(false);
  // The next page: on its way, or it did not come (no signal). The second is
  // said under the last cards instead of ending in an empty strip (tester 2026-12-22).
  const [more, setMore] = useState<null | 'loading' | 'failed'>(null);
  // Coming back to a request that failed asks it again.
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setList(withoutFailure);
  }

  // The current first-page request's controller; load-more shares its signal
  // so changing a filter cancels both.
  const ctrlRef = useRef<AbortController | null>(null);
  const firstBusy = useRef(false);
  const moreBusy = useRef(false);
  const renewBusy = useRef(false);
  // How many rows the list has asked for so far.
  const reached = useRef(0);
  // The first page that is on screen: which request, asked for which time.
  const answered = useRef('');

  const toTop = () => listRef.current?.scrollToOffset({ offset: 0, animated: false });

  // A new ?chain / ?category / ?sort from the home screen replaces the filters
  // (state adjusted during render, the supported alternative to an effect).
  // Settings «Όλα / Μόνο τα καταστήματά μου» changed: follow it (round 4 —
  // the tab stayed on «4 καταστήματα» after switching to «Όλα»).
  const scopeKey = `${onlyMine ? 1 : 0}|${mineKey}`;
  const [seenScope, setSeenScope] = useState(scopeKey);
  if (seenScope !== scopeKey) {
    setSeenScope(scopeKey);
    // Stores picked in the sheet go too: they kept «3 προσφορές» on screen
    // after a switch to «Όλα» (round 6).
    setFilters((f) => ({ ...f, chains: [], mine: onlyMine && myChains.length > 0 }));
  }

  const paramKey = linkKey({ chain: pChain, category: pCategory, sort: pSort, place: placeKey(linked), t: one(params.t) });
  const [seenParams, setSeenParams] = useState(paramKey);
  const [links, setLinks] = useState(0);
  if (seenParams !== paramKey) {
    setSeenParams(paramKey);
    if (pChain || pCategory || pSort || linked) {
      setLinks((n) => n + 1);
      setPlace(linked);
      // An aisle or sort link keeps the stores already picked here: they were
      // lost on an aisle from Αναζήτηση (Κατερίνα, round 7). A store link wins.
      setFilters((f) => {
        const next = initialFilters(pChain, pCategory, pSort);
        return pChain ? next : { ...next, chains: f.chains, mine: next.mine || f.mine };
      });
    }
  }
  // A link can lead to the list that is already here: no answer follows to
  // bring it to the top. Once per link, never for just coming back to the tab.
  const toppedFor = useRef(0);
  useEffect(() => {
    if (toppedFor.current === links) return;
    toppedFor.current = links;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [links]);

  // Categories with today's offers for the stores shown. An older server has
  // no tree: the row just does not appear.
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .dealsTree(chainKey ? chainKey.split(',') : undefined, ctrl.signal)
      .then((res) => setTree(res.groups))
      .catch(() => {
        if (!ctrl.signal.aborted) setTree(null);
      });
    return () => ctrl.abort();
  }, [chainKey, reloadKey]);

  useEffect(() => {
    if (!findKey) return;
    const [where, q] = [findKey.slice(0, findKey.indexOf('|')), findKey.slice(findKey.indexOf('|') + 1)];
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        // In all the stores the shopper's own come a little higher, as on the Αναζήτηση tab.
        .search(q, where || undefined, ctrl.signal, where ? undefined : getSettings().myChains)
        .then((res) => {
          setFound({ key: findKey, deals: res.deals, total: res.total, strong: res.strong, loadedAt: Date.now(), stale: false });
          if (foundFor.current === findKey) return;
          foundFor.current = findKey;
          track('search', { page: 'deals', query: q, resultCount: res.deals.length, supermarket: !where || where.includes(',') ? undefined : where });
        })
        .catch(() => {
          if (ctrl.signal.aborted) return;
          setFound((f) => (f?.key === findKey && !f.failed ? keptAfterFailure(f, Date.now()) : { key: findKey, deals: [], failed: true, loadedAt: null, stale: false }));
        });
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [findKey, findAgain]);
  const finding = findKey !== '';
  const results = finding && found?.key === findKey ? found : null;
  const foundOrder = FOUND_ORDER[sort];
  const strong = useMemo(() => (typeof results?.strong === 'number' ? new Set(results.deals.slice(0, results.strong).map((d) => d.id)) : null), [results]);
  const foundDeals = useMemo(() => sortDeals(results?.deals ?? [], foundOrder, strong), [results, foundOrder, strong]);
  const split = useMemo(() => relatedFrom(foundDeals, foundOrder, strong), [foundDeals, foundOrder, strong]);
  const ready = status === 'ready' ? list.deals : null;
  const shown = useMemo(() => (finding ? (split === null ? foundDeals : foundDeals.slice(0, split)) : ready ?? []), [finding, split, foundDeals, ready]);
  const apart = useMemo(() => dealsApart(shown), [shown]);

  // First page for the current filters. State changes only when the request settles.
  useEffect(() => {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    moreBusy.current = false;
    renewBusy.current = false;
    const asked = `${key}#${reloadKey}`;
    // Another filter and back before its answer came: these cards are still here.
    firstBusy.current = answered.current !== asked;
    if (!firstBusy.current) return () => ctrl.abort();
    const request = requestOf(key);
    api
      .deals({ limit: PAGE, offset: 0, ...request }, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        firstBusy.current = false;
        answered.current = asked;
        reached.current = res.deals.length;
        // A new aisle, store or sort starts at the top. An aisle opened from
        // Αρχική or Αναζήτηση kept the old scroll position (owner 2026-12-10).
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        setList(withFirstPage(key, res, request.sort ?? 'hot', Date.now()));
        setMore(null);
        setRefreshing(false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        firstBusy.current = false;
        answered.current = '';
        setList((l) => withFailure(l, key));
        setMore(null);
        setRefreshing(false);
      });
    return () => ctrl.abort();
  }, [key, reloadKey]);

  // Apply from the sheet: analytics per changed dimension, with the chosen values.
  const applyFilters = (f: Filters) => {
    const nextChains = effectiveChains(f, myChains).join(',');
    const changed = nextChains !== chainKey || f.categories.join(',') !== catKey || f.sort !== sort;
    if (nextChains !== chainKey) {
      track('store_select', { page: 'deals', query: nextChains || 'all', supermarket: f.chains.length === 1 && !f.mine ? f.chains[0] : undefined });
    }
    if (f.categories.join(',') !== catKey) track('filter', { page: 'deals', category: f.categories.join(',') || 'all' });
    if (f.sort !== sort) track('filter', { page: 'deals', query: `sort:${f.sort}` });
    setSheet(null);
    lastSort = f.sort;
    setFilters(f);
    if (changed) toTop();
  };
  const pickPlace = (p: BrowseBranch | null) => {
    if (placeKey(p) === placeK) return;
    track('filter', { page: 'deals', category: p ? `tree:${placeKey(p)}` : 'all' });
    setPlace(p);
    toTop();
  };
  const clearFilters = () => {
    setFilters({ ...NO_FILTERS });
    setPlace(null);
    setReloadKey((k) => k + 1);
    toTop();
  };
  // Back to the screen's default: the shopper's scope, no picked stores or aisles.
  const resetPicks = () => {
    setFilters((f) => ({ ...f, chains: [], categories: [], mine: onlyMine && myChains.length > 0 }));
    toTop();
  };
  const retry = () => {
    setList(withoutFailure);
    setReloadKey((k) => k + 1);
    toTop();
  };
  const onRefresh = () => {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
  };

  const loadMore = () => {
    const ctrl = ctrlRef.current;
    const offset = list.nextOffset;
    // Not while the first page is read again (pull to refresh): the old page 11
    // landed under the new page 1, and pages 2 to 10 were skipped.
    if (!ctrl || status !== 'ready' || offset === null || firstBusy.current || moreBusy.current) return;
    moreBusy.current = true;
    setMore('loading');
    api
      .deals({ limit: PAGE, offset, ...requestOf(key) }, ctrl.signal)
      .then((res) => {
        moreBusy.current = false;
        reached.current = offset + res.deals.length;
        setList((l) => withNextPage(l, key, offset, res, sort));
        setMore(null);
      })
      .catch(() => {
        // Another list was asked for: nothing to say about this one.
        if (ctrl.signal.aborted) return setMore(null);
        // Keep nextOffset: reaching the end again retries this page.
        moreBusy.current = false;
        setMore('failed');
      });
  };

  // Offers of some hours ago, or of yesterday: read again when the shopper comes
  // back to them. The cards and the place in the list stay meanwhile, and also
  // when it fails. `asked`: the banner's «Δοκίμασε ξανά».
  const renew = (asked: boolean) => {
    const now = Date.now();
    if (results && (asked || isOutdated(results.loadedAt, now))) setFindAgain((n) => n + 1);
    const ctrl = ctrlRef.current;
    if (!ctrl || status !== 'ready' || firstBusy.current) return;
    if (asked) setRefreshing(true);
    const busy = moreBusy.current || renewBusy.current;
    if (asked ? renewBusy.current : !shouldRenew({ shown: true, busy, loadedAt: list.loadedAt }, now)) return;
    renewBusy.current = true;
    const request = requestOf(key);
    readAgain((offset, limit) => api.deals({ limit, offset, ...request }, ctrl.signal), () => reached.current)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        reached.current = res.deals.length;
        setList((l) => withRenewal(l, key, res, sort, Date.now()));
        // The categories count the same offers; the row stays if they do not come.
        api.dealsTree(chainKey ? chainKey.split(',') : undefined, ctrl.signal).then((t) => setTree(t.groups)).catch(() => {});
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setList((l) => (l.key === key ? keptAfterFailure(l, Date.now()) : l));
      })
      .then(() => {
        // Taken over by a new list or a pull: those have their own spinner.
        if (ctrl.signal.aborted && !asked) return;
        if (!ctrl.signal.aborted) renewBusy.current = false;
        setRefreshing(false);
      });
  };
  useComingBack(() => renew(false));
  const old = finding ? results : status === 'ready' ? list : null;

  const cardWidth = (width - Space[4] * 2 - Space[3]) / 2;

  const nActive = activeCount(filters, myChains);
  // What is applied, in words: an aisle picked in the sheet was invisible and a
  // tester sat on «3 προσφορές» without knowing why (round 6).
  const applied = [
    filters.mine ? 'Τα καταστήματά μου' : null,
    ...filters.chains.map((id) => chains.find((c) => c.id === id)?.name ?? id),
    ...filters.categories.map((id) => categories.find((c) => c.id === id)?.label ?? id),
  ].filter(Boolean).join(' · ');
  const picked = filters.chains.length > 0 || filters.categories.length > 0;
  const sortPick = SORTS.find((x) => x.id === sort);
  const sortLabel = sortPick?.label ?? 'Δημοφιλή';
  const byMatch = finding && foundOrder === 'relevance';
  const sortShort = byMatch ? 'Πιο σχετικά' : sortPick?.short ?? sortLabel;

  // The title names what the list shows: «Γάλα» (136), not its group (619).
  const at = nodesFor(tree, place);
  // A store without that category today has no such branch: the title keeps the name
  // it had, over «0 προσφορές», instead of turning into «Προσφορές» (testers r10).
  const label = (place?.leaf ? at.leaf : place?.sub ? at.sub : at.group)?.label;
  const [named, setNamed] = useState<{ place: string; label: string } | null>(null);
  if (label && (named?.place !== placeK || named.label !== label)) setNamed({ place: placeK, label });
  const placeName = label ?? (named?.place === placeK ? named.label : (at.sub ?? at.group)?.label);
  const header = (
    <View>
      <View style={styles.titleBlock}>
        {place && !finding ? (
          <Pressable onPress={() => pickPlace(null)} accessibilityRole="button" hitSlop={8} style={styles.back}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.brandText} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M15 6l-6 6 6 6" />
            </Svg>
            <Text style={styles.backText}>Όλες οι κατηγορίες</Text>
          </Pressable>
        ) : null}
        {asPage ? null : <Text style={styles.h2} accessibilityRole="header">{place && placeName && !finding ? placeName : 'Προσφορές'}</Text>}
        {finding ? (
          results ? (
            <Text style={styles.sub} accessibilityLiveRegion="polite">
              {resultsLine({ query: typed, shown: results.deals.length, all: results.deals.length, more: foundMore(results), related: results.strong === 0 && results.deals.length > 0 })}
            </Text>
          ) : null
        ) : total !== null && status !== 'error' ? (
          // While another list is on its way the line stays empty: it kept the old list's number.
          <Text style={styles.sub}>{status === 'ready' ? countOf(total, 'προσφορά', 'προσφορές') : ' '}</Text>
        ) : null}
        {applied ? (
          <View style={styles.appliedRow}>
            <Text style={styles.applied}>{applied}</Text>
            {picked ? (
              <Pressable onPress={resetPicks} accessibilityRole="button" accessibilityLabel="Καθαρισμός φίλτρων" hitSlop={12}>
                <Text style={styles.appliedClear}>Καθαρισμός</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
      {/* On the page of one aisle the box would look past that aisle: there only inside a store. */}
      {!asPage || stores.length > 0 ? (
        <View style={styles.find}>
          <SearchField
            value={text}
            onChangeText={setText}
            label={applied ? `Αναζήτηση σε: ${applied}` : 'Αναζήτηση στις προσφορές όλων των καταστημάτων'}
            placeholder={T.body > 16 ? 'Ψάξε εδώ' : 'Ψάξε εδώ, π.χ. γάλα'}
            returnKeyType="search"
          />
        </View>
      ) : null}
      {finding ? null : (
        <>
          {/* Right under the title: a category's sub-categories belong to it. */}
          <OfferCategories tree={tree} place={place} onPick={pickPlace} />
          {/* The whole catalogue by category, on offer or not (owner 2026-12-11);
              from a store's offers, that store's catalogue (owner 2026-12-16). */}
          {place ? null : (
            <View style={{ marginBottom: Space[3], paddingHorizontal: Space[4], gap: Space[2] }}>
              <BrowseEntry stores={stores} />
              {chainKey && !chainKey.includes(',') ? <LeafletEntry store={chainKey} /> : null}
            </View>
          )}
        </>
      )}
      <View style={[styles.pillRow, finding && !results?.deals.length && { display: 'none' }]}>
        {finding ? null : <Pressable
          onPress={() => setSheet('filters')}
          accessibilityRole="button"
          accessibilityLabel={nActive ? `Καταστήματα και είδη, ${countOf(nActive, 'επιλεγμένο', 'επιλεγμένα')}` : 'Διάλεξε καταστήματα και είδη'}
          style={({ pressed }) => [styles.pill, nActive > 0 && styles.pillOn, pressed && { opacity: 0.85 }]}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={nActive ? '#fff' : C.ink} strokeWidth={2.2} strokeLinecap="round">
            <Path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
            <Path d="M16 4.5v5M8 14.5v5" />
          </Svg>
          {/* The count is stores + aisles: «Καταστήματα 3» with two stores read wrong (Κώστας, Κατερίνα, round 7). */}
          <Text style={[T.text.chip, { color: nActive ? '#fff' : C.ink }]}>Φίλτρα</Text>
          {nActive > 0 ? (
            <View style={styles.count}>
              <Text style={[T.text.caption, { color: C.brand, fontFamily: Fonts.sans900 }]}>{nActive}</Text>
            </View>
          ) : null}
        </Pressable>}
        <Pressable
          onPress={() => setSheet('sort')}
          accessibilityRole="button"
          accessibilityLabel={`Σειρά: ${byMatch ? sortShort : sortLabel}`}
          style={({ pressed }) => [styles.pill, pressed && { opacity: 0.85 }]}>
          <Text style={[T.text.chip, { color: C.ink }]} numberOfLines={1}>
            {sortShort}
          </Text>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M6 9l6 6 6-6" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );

  let empty: React.ReactNode = null;
  if (finding) {
    empty = !results ? (
      <View style={styles.state}>
        <ActivityIndicator size="large" color={C.brandText} />
      </View>
    ) : (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>{results.failed ? 'Η αναζήτηση δεν έγινε' : applied ? `Δεν βρέθηκε «${typed}» σε: ${applied}` : `Δεν βρέθηκε «${typed}» σε προσφορά`}</Text>
        <Text style={styles.stateText}>{results.failed ? 'Έλεγξε τη σύνδεσή σου στο ίντερνετ.' : 'Δοκίμασε άλλη λέξη.'}</Text>
      </View>
    );
  } else if (status === 'loading') {
    empty = (
      <View style={styles.state}>
        <ActivityIndicator size="large" color={C.brandText} />
      </View>
    );
  } else if (status === 'error') {
    empty = (
      <View style={styles.state} accessibilityLiveRegion="polite">
        <Text style={styles.stateTitle} accessibilityRole="alert">Δεν φορτώθηκαν οι προσφορές</Text>
        <Text style={styles.stateText}>Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>
        <Pressable style={styles.button} onPress={retry} accessibilityRole="button">
          <Text style={styles.buttonText}>Δοκίμασε ξανά</Text>
        </Pressable>
      </View>
    );
  } else {
    empty = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>Δεν βρέθηκαν προσφορές με αυτά τα φίλτρα</Text>
        <Pressable style={styles.button} onPress={clearFilters} accessibilityRole="button">
          <Text style={styles.buttonText}>Καθαρισμός φίλτρων</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={asPage ? [] : ['top']}>
      {/* Above the list, not in it: the shopper may be far down, on yesterday's cards. */}
      {old?.stale ? (
        <View style={styles.old}>
          <StaleBanner updatedAt={old.loadedAt} onRetry={() => renew(true)} />
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={shown}
        keyExtractor={(d) => d.id}
        numColumns={2}
        renderItem={({ item, index }) => <DealCardView deal={item} width={cardWidth} position={index} apart={apart.get(item.id)} />}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        columnWrapperStyle={styles.row}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          <View style={styles.footer}>
            {finding && split !== null ? (
              <View style={styles.found}>
                <RelatedDeals query={typed} deals={foundDeals.slice(split)} from={split} cardWidth={cardWidth} />
              </View>
            ) : null}
            {more === 'loading' ? <ActivityIndicator color={C.brandText} /> : null}
            {more === 'failed' && !finding && status === 'ready' ? (
              <View style={styles.moreFailed}>
                <Text style={styles.stateText}>Δεν φορτώθηκαν οι υπόλοιπες προσφορές. Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>
                <Pressable style={styles.button} onPress={loadMore} accessibilityRole="button">
                  <Text style={styles.buttonText}>Δοκίμασε ξανά</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        onEndReached={finding ? undefined : loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.brandText} colors={[C.brandText]} />}
        contentContainerStyle={styles.content}
      />
      <FilterSheet
        visible={sheet !== null}
        focus={sheet ?? 'filters'}
        value={filters}
        chains={chains}
        place={place}
        typed={finding ? typed : undefined}
        myChains={myChains}
        onClose={() => setSheet(null)}
        onApply={applyFilters}
      />
    </SafeAreaView>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    old: { paddingHorizontal: Space[4], paddingTop: Space[3] },
    content: { paddingBottom: Space[7] },
    titleBlock: { paddingHorizontal: Space[4], paddingTop: Space[4], paddingBottom: Space[3] },
    h2: { ...T.text.h2, color: C.ink },
    find: { paddingHorizontal: Space[4], marginBottom: Space[3] },
    back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
    backText: { ...T.text.body, color: C.brandText, fontFamily: Fonts.sans700 },
    sub: { ...T.text.body, color: C.ink3Text, marginTop: 2 },
    appliedRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: Space[3], rowGap: 2, marginTop: 2 },
    applied: { ...T.text.body, color: C.ink, flexShrink: 1 },
    appliedClear: { ...T.text.body, color: C.brandText, fontFamily: Fonts.sans700, textDecorationLine: 'underline' },
    // wraps: with large letters the two pills do not fit side by side and the page slid sideways (Πέτρος, r10)
    pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[2], paddingHorizontal: Space[4], paddingBottom: Space[3], alignItems: 'center' },
    pill: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[2],
      paddingHorizontal: Space[4],
      borderRadius: Radius.pill,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.surface,
    },
    pillOn: { backgroundColor: C.brand, borderColor: C.brand },
    count: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    row: { paddingHorizontal: Space[4], gap: Space[3], marginBottom: Space[3] },
    state: { alignItems: 'center', padding: Space[6], paddingTop: Space[7] },
    stateTitle: { ...T.text.bodyStrong, color: C.ink, textAlign: 'center' },
    stateText: { ...T.text.body, color: C.ink2, marginTop: Space[2], textAlign: 'center' },
    button: { marginTop: Space[5], backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6], minHeight: 52, justifyContent: 'center' },
    buttonText: { ...T.text.button, color: '#fff' },
    footer: { paddingVertical: Space[5] },
    found: { paddingHorizontal: Space[4] },
    moreFailed: { alignItems: 'center', paddingHorizontal: Space[5] },
  });
