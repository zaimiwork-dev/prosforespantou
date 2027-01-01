// Αναζήτηση — three moments on one screen:
//   idle     recents, popular searches, «Ανά διάδρομο» (department tiles)
//   typing   suggestions under the field (GET /api/v1/suggest, debounced);
//            search runs on the keyboard's «search» key or a tapped suggestion
//   results  GET /api/v1/search (the website's search; the server ignores
//            accents and final sigma, so the text is sent as typed), narrowed
//            and sorted on the phone with facets built from the results
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { api, ApiError, type DealCard, type ProductRow, type SearchResponse, type SuggestResponse, type TypeFacet } from '@/lib/api';
import { ProductRowView } from '@/components/product-row';
import { getSettings } from '@/lib/settings';
import { track } from '@/lib/analytics';
import { isBarcode } from '@/lib/barcode';
import { useChains, useMeta } from '@/lib/chains';
import { useImpressionTracker } from '@/lib/impressions';
import { noteInterest } from '@/lib/interest';
import { noteTaste } from '@/lib/taste';
import { dedupeCards } from '@/lib/lists';
import { foundMore, resultsLine } from '@/lib/results-line';
import { clearRecentSearches, rememberSearch, useRecentSearches } from '@/lib/recent-searches';
import { DealCardView } from '@/components/deal-card';
import { dealsApart } from '@/lib/tell-apart';
import { RelatedDeals } from '@/components/search/related-deals';
import { Chip } from '@/components/chip';
import { isOutdated, keptAfterFailure, shouldRenew } from '@/components/offers-age';
import { useComingBack } from '@/components/use-coming-back';
import { BarcodeIcon } from '@/components/scan/barcode-icon';
import { GridSkeleton } from '@/components/ui/skeleton';
import { StaleBanner } from '@/components/ui/stale-banner';
import { showToast } from '@/components/ui/toast';
import { AisleGrid } from '@/components/search/aisle-grid';
import { ResultBar } from '@/components/search/result-bar';
import { SuggestionList } from '@/components/search/suggestion-list';
import {
  NO_SELECTION,
  applyFacets,
  chainFacets,
  departmentFacets,
  sizeFacets,
  hasSelection,
  sortDeals,
  relatedFrom,
  toggle,
  wantsCatalog,
  type Selection,
  type SortKey,
} from '@/components/search/search-model';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';

const MIN_CHARS = 2;
const SUGGEST_DEBOUNCE_MS = 150;
const SUGGESTIONS = ['γάλα', 'καφές', 'ελαιόλαδο', 'φέτα', 'απορρυπαντικό', 'πάνες', 'χαρτί υγείας', 'μπύρα', 'κοτόπουλο', 'ζυμαρικά'];

type Status = 'idle' | 'loading' | 'done' | 'error';
// «Σε προσφορά», at its own store or at another: the heading never says the opposite of a row.
const onOffer = (p: ProductRow) => p.price?.kind === 'offer' || !!p.elsewhere;

// Out of the component: with a condition inside try/catch the React Compiler
// skips the whole screen, and every letter typed redrew all its cards.
async function ask(q: string, type: string | undefined, signal: AbortSignal): Promise<{ res: SearchResponse; mine?: string[] } | { failed: unknown }> {
  try {
    // «Μόνο τα καταστήματά μου»: offers from their stores only (Settings).
    const st = getSettings();
    const mine = st.onlyMine && st.myChains.length > 0 ? st.myChains : undefined;
    return { res: await api.search(q, mine?.join(','), signal, mine ? undefined : st.myChains, type), mine };
  } catch (e) {
    return { failed: e };
  }
}

export default function SearchScreen() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [results, setResults] = useState<DealCard[]>([]);
  const [strong, setStrong] = useState<Set<string> | null>(null);
  // Offers found, but none IS the thing («φετα» at a store with no feta on
  // offer: only pies «με φέτα»). Then the catalogue's prices come first.
  const [noStrong, setNoStrong] = useState(false);
  // When the results were read, and whether they are of an earlier day (components/offers-age).
  const [age, setAge] = useState<{ loadedAt: number | null; stale: boolean }>({ loadedAt: null, stale: false });
  // The server found more offers than the 60 it sent.
  const [more, setMore] = useState(false);
  // No product has all the words typed: the ones the server looked for instead.
  const [instead, setInstead] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  // A 55-letter query ran off both sides of the screen in the messages (r3).
  const shown = searched.length > 32 ? `${searched.slice(0, 30).trimEnd()}…` : searched;
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [sel, setSel] = useState<Selection>(NO_SELECTION);
  const [sort, setSort] = useState<SortKey>('relevance');
  const [sugg, setSugg] = useState<SuggestResponse | null>(null);
  // «Τι είδους;» — the kinds the results fall into (server facets) and the chosen one.
  const [kinds, setKinds] = useState<TypeFacet[]>([]);
  const [kind, setKind] = useState<string | null>(null);
  // No offer for the search: the products themselves, on offer or not
  // (persona test 2026-12-02 — «Καμία προσφορά» and a small link left people
  // thinking the shop does not sell it). null = not asked / still loading.
  const [catalog, setCatalog] = useState<{ q: string; rows: ProductRow[]; total: number; instead?: string } | null>(null);
  const recent = useRecentSearches();
  // Set by the favourites list (Λίστα tab) to open a search for a product name.
  const { q: incoming, t: incomingStamp, focus: focusParam } = useLocalSearchParams<{ q?: string; t?: string; focus?: string }>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // One statistic per completed search, not per retry of the same one.
  const lastTracked = useRef('');
  const chains = useChains();
  const { meta } = useMeta();
  const impressions = useImpressionTracker('search');
  const { width } = useWindowDimensions();

  const ctrl = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestCtrl = useRef<AbortController | null>(null);
  // The text the latest request was made for; a response for anything else is dropped.
  const current = useRef('');
  // What the screen holds: the kind of its results, and the words its catalogue rows are for.
  const kindShown = useRef<string | null>(null);
  const catalogFor = useRef('');
  const catalogAt = useRef<number | null>(null);

  // The home screen opens this tab with ?focus=1: put the cursor in the field
  // (keyboard up). The param is cleared so coming back to the tab later by its
  // icon does not pop the keyboard again.
  useFocusEffect(
    useCallback(() => {
      if (focusParam !== '1') return undefined;
      const id = setTimeout(() => {
        input.current?.focus();
        router.setParams({ focus: undefined });
      }, 150);
      return () => clearTimeout(id);
    }, [focusParam]),
  );

  const cancelSuggest = useCallback(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    suggestTimer.current = null;
    suggestCtrl.current?.abort();
    suggestCtrl.current = null;
  }, []);

  const cancelSearch = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    busy.current = false;
  }, []);

  useEffect(
    () => () => {
      cancelSuggest();
      cancelSearch();
    },
    [cancelSuggest, cancelSearch],
  );

  const run = useCallback(
    // type: narrow to one kind. refine: the same search again with another kind —
    // the results stay on screen, filters and sort stay, nothing is counted twice.
    // renewal: a refine nobody tapped (the results had become old).
    async (raw: string, type?: string, refine = false, renewal = false) => {
      const q = raw.trim();
      cancelSuggest();
      cancelSearch();
      if (q.length < MIN_CHARS) {
        current.current = '';
        setStatus('idle');
        if (q) showToast({ message: 'Γράψε τουλάχιστον 2 γράμματα.' });
        return;
      }
      if (!renewal) Keyboard.dismiss();
      const c = new AbortController();
      ctrl.current = c;
      busy.current = true;
      current.current = q;
      setKind(type ?? null);
      if (!refine) {
        setStatus('loading');
        setSearched(q);
        setSugg(null);
        setSel(NO_SELECTION);
        // The order stays the one the shopper chose: «Φθηνότερο ανά κιλό» for each thing
        // on a list had to be picked again at every word (tester r10).
        setKinds([]);
      }
      const answer = await ask(q, type, c.signal);
      if (c.signal.aborted || current.current !== q) return;
      busy.current = false;
      if ('failed' in answer) {
        if (refine) {
          // Keep what is on screen; only the chosen kind did not apply. The tap
          // also cancelled a catalogue still on its way: do not wait for it.
          setKind(kindShown.current);
          setCatalog((rows) => rows ?? { q, rows: [], total: 0 });
          setAge((a) => keptAfterFailure(a, Date.now()));
          return;
        }
        setErrorStatus(answer.failed instanceof ApiError ? answer.failed.status : null);
        setStatus('error');
        return;
      }
      const { res, mine } = answer;
      const found = dedupeCards(res.deals);
      setResults(found);
      setKinds(res.facets ?? []);
      kindShown.current = type ?? null;
      setStrong(typeof res.strong === 'number' ? new Set(res.deals.slice(0, res.strong).map((d) => d.id)) : null);
      setNoStrong(res.strong === 0 && found.length > 0);
      setMore(foundMore(res));
      setInstead(res.searchedAs ?? null);
      setAge({ loadedAt: Date.now(), stale: false });
      // Read again, its prices too; the rows stay until the new ones come.
      if (!refine || renewal || isOutdated(catalogAt.current, Date.now())) catalogFor.current = '';
      if (!refine) setCatalog(null);
      setStatus('done');
      if (wantsCatalog(found.length, res.strong, q, catalogFor.current)) {
        api.products(q, 0, c.signal, mine)
          .then((p) => {
            if (c.signal.aborted || current.current !== q) return;
            catalogFor.current = q;
            catalogAt.current = Date.now();
            setCatalog({ q, rows: p.products.slice(0, 12), total: p.total, instead: p.searchedAs });
          })
          .catch(() => { if (!c.signal.aborted && current.current === q) setCatalog({ q, rows: [], total: 0 }); });
      }
      if (refine) return;
      // The search teaches the home its department: the commonest department
      // among the full matches, when it clearly leads (lib/interest).
      const top = res.deals.slice(0, Math.min(res.strong ?? 10, 10));
      const counts = new Map<string, number>();
      for (const d of top) if (d.category && d.category !== 'Άλλο') counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
      const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] >= Math.max(2, Math.ceil(top.length / 2))) noteInterest('search', { category: best[0] });
      if (lastTracked.current !== q) {
        lastTracked.current = q;
        track('search', { query: q, resultCount: found.length });
      }
      rememberSearch(q);
    },
    [cancelSuggest, cancelSearch],
  );

  // Deferred one tick so no state is set synchronously inside the effect.
  useEffect(() => {
    if (!incoming) return;
    const id = setTimeout(() => {
      setText(incoming);
      run(incoming);
    }, 0);
    return () => clearTimeout(id);
  }, [incoming, incomingStamp, run]);

  const onChangeText = (value: string) => {
    setText(value);
    cancelSuggest();
    // Editing leaves the results: a search in flight is no longer wanted.
    cancelSearch();
    current.current = '';
    setStatus((s) => (s === 'loading' ? 'idle' : s));
    const q = value.trim();
    if (q.length < MIN_CHARS) {
      setStatus('idle');
      setSugg(null);
      return;
    }
    suggestTimer.current = setTimeout(async () => {
      const c = new AbortController();
      suggestCtrl.current = c;
      try {
        const res = await api.suggest(q, c.signal);
        if (!c.signal.aborted) setSugg(res);
      } catch {
        // No suggestions is not an error: the «Αναζήτηση για …» row still works.
        if (!c.signal.aborted) setSugg(null);
      }
    }, SUGGEST_DEBOUNCE_MS);
  };

  const pick = (value: string) => {
    setText(value);
    run(value);
  };

  // A suggested kind («Καφές ελληνικός») searches the word narrowed to that kind.
  const pickTerm = (t: SuggestResponse['terms'][number]) => {
    if (t.q && t.type) {
      noteTaste('type', { type: t.type, title: t.text });
      setText(t.q);
      run(t.q, t.type);
    } else pick(t.text);
  };

  const pickKind = (key: string) => {
    // A «Τι είδους;» chip is a deliberate narrowing: it teaches «Για σένα» that
    // kind (lib/taste). Un-picking it teaches nothing.
    if (key !== kind) noteTaste('type', { type: key, title: kinds.find((k) => k.key === key)?.label ?? '' });
    run(searched, key === kind ? undefined : key, true);
  };

  const openAisle = (id: string) => {
    noteInterest('filter', { category: id });
    // A page on top of the search, so Back returns here (round 7).
    router.push({ pathname: '/aisle', params: { category: id } });
  };

  const clear = () => {
    setText('');
    cancelSuggest();
    cancelSearch();
    current.current = '';
    setSugg(null);
    setStatus('idle');
    // Keep the cursor in the field: after «×» the next letters went nowhere
    // until a second tap (persona tests r2 + r3).
    input.current?.focus();
  };

  const typedQ = text.trim();
  // `searched` outlives a cleared field, so retyping the same word must still
  // count as typing: with nothing on screen for it (idle) there is no result to
  // fall back to, and the screen would show recents under a filled field.
  const typing = typedQ.length >= MIN_CHARS && (typedQ !== searched || status === 'idle');
  const showResults = !typing && status !== 'idle';
  const done = showResults && status === 'done';

  // Results of some hours ago, or of yesterday, when the shopper comes back.
  const renew = (asked: boolean) => {
    // The banner goes while its «Δοκίμασε ξανά» runs, and comes back if that fails.
    if (asked) setAge((a) => ({ ...a, stale: false }));
    if (!shouldRenew({ shown: done, busy: busy.current, loadedAt: age.loadedAt }, Date.now())) return;
    void run(searched, kindShown.current ?? undefined, true, true);
  };
  useComingBack(() => renew(false));

  const chainFacetList = useMemo(() => chainFacets(results), [results]);
  const deptFacetList = useMemo(() => departmentFacets(results, 4), [results]);
  const sizeFacetList = useMemo(() => sizeFacets(results), [results]);
  const view = useMemo(() => sortDeals(applyFacets(results, sel), sort, strong), [results, sel, sort, strong]);
  // A sorted list in two parts, the second under «Σχετικά με …», where the
  // prices start again (owner 2026-12-16; search-model relatedFrom).
  const split = useMemo(() => relatedFrom(view, sort, strong), [view, sort, strong]);
  const exact = useMemo(() => (split === null ? view : view.slice(0, split)), [view, split]);
  const apart = useMemo(() => dealsApart(exact), [exact]);

  const chainOf = (id: string) => chains.find((c) => c.id === id);
  const categoryLabel = (id: string) => meta?.categories.find((c) => c.id === id)?.label ?? id;

  const cardWidth = (width - Space[4] * 2 - Space[3]) / 2;
  const aisles = <AisleGrid categories={meta?.categories} onPick={(c) => openAisle(c.id)} />;

  const header = (
    <View>
      <Text style={styles.h1} accessibilityRole="header">Αναζήτηση</Text>
      <View style={styles.field}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink3Text} strokeWidth={2.2} strokeLinecap="round" style={styles.glass} pointerEvents="none">
          <Circle cx={11} cy={11} r={7} />
          <Path d="M20 20l-4-4" />
        </Svg>
        <TextInput
          ref={input}
          // Tapping a field that holds the last search selects it, so new words
          // replace it instead of being glued on (round 5).
          selectTextOnFocus
          value={text}
          onChangeText={onChangeText}
          onSubmitEditing={() => run(text)}
          placeholder={T.body > 16 ? 'Τι ψάχνεις;' : 'Τι ψάχνεις; π.χ. γάλα, καφές'}
          placeholderTextColor={C.ink3Text}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Αναζήτηση προϊόντος"
          style={styles.input}
        />
        {text.length > 0 ? (
          <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel="Καθαρισμός" hitSlop={8} style={styles.clear}>
            <Text style={styles.clearText}>×</Text>
          </Pressable>
        ) : (
          // The scanner (app/scan.tsx), as long as nothing is typed.
          <Pressable onPress={() => router.push('/scan')} accessibilityRole="button" accessibilityLabel="Σκανάρισμα barcode" hitSlop={8} style={styles.clear}>
            <BarcodeIcon size={26} color={C.brandText} />
          </Pressable>
        )}
      </View>
      {done && results.length > 0 && noStrong && catalog?.q === searched && catalog.rows.length > 0 ? (
        <View style={styles.noOffer}>
          {/* Roula, persona test r2: «Να βρίσκω φέτα όταν γράφω φέτα». The thing
              itself at its shelf price first, the offers that only contain it below. */}
          <Text style={styles.noOfferTitle}>{instead ? `Δεν βρήκαμε «${shown}». Δείχνουμε «${instead}»` : catalog.rows.slice(0, 4).some(onOffer) ? `Προϊόντα για «${shown}»` : `Δεν βρήκαμε ακριβώς «${shown}» σε προσφορά`}</Text>
          <Text style={styles.noOfferSub}>{catalog.rows.slice(0, 4).some(onOffer) ? 'Οι' : 'Οι κανονικές'} τιμές στα καταστήματα. Πιο κάτω, σχετικές προσφορές.</Text>
          {catalog.rows.slice(0, 4).map((p) => <ProductRowView key={p.productId} p={p} />)}
          <AllProductsLink query={searched} />
        </View>
      ) : done && results.length > 0 && noStrong && catalog?.q !== searched ? (
        // The shelf prices take a moment; say what is coming instead of
        // showing the pies first (persona test r3: Ρούλα looked too early).
        <View style={styles.noOffer}>
          <Text style={styles.noOfferTitle}>{instead ? `Δεν βρήκαμε «${shown}». Δείχνουμε «${instead}»` : `Δεν βρήκαμε ακριβώς «${shown}» σε προσφορά`}</Text>
          <Text style={styles.noOfferSub}>Φέρνουμε τις κανονικές τιμές στα καταστήματα…</Text>
          <GridSkeleton rows={1} />
        </View>
      ) : done && results.length > 0 ? (
        <AllProductsLink query={searched} />
      ) : null}
      {done && results.length > 0 ? (
        <View style={styles.resultsHead}>
          <Text style={styles.count} accessibilityLiveRegion="polite">
            {resultsLine({ query: shown, shown: view.length, all: results.length, more, related: noStrong })}
          </Text>
          {kinds.length > 0 ? (
            <View style={styles.kinds}>
              <Text style={styles.kindsTitle}>Τι είδους;</Text>
              {/* One sideways row, like the store chips: wrapped, 5 kinds took 4
                  rows and pushed the results off the first screen (lead 12-14). */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kindsRow}>
                <Chip label="Όλα" selected={kind === null} onPress={() => run(searched, undefined, true)} />
                {kinds.map((f) => (
                  <Chip key={f.key} label={`${f.label} (${f.count})`} selected={kind === f.key} onPress={() => pickKind(f.key)} />
                ))}
              </ScrollView>
            </View>
          ) : null}
          <ResultBar
            chains={chainFacetList}
            departments={deptFacetList}
            sizes={sizeFacetList}
            onToggleSize={(id) => setSel((s) => ({ ...s, sizes: toggle(s.sizes ?? [], id) }))}
            chainName={(id) => chainOf(id)?.name ?? id}
            chainColor={(id) => chainOf(id)?.color}
            departmentLabel={categoryLabel}
            selected={sel}
            onToggleChain={(id) => setSel((s) => ({ ...s, chains: toggle(s.chains, id) }))}
            onToggleDepartment={(id) => setSel((s) => ({ ...s, categories: toggle(s.categories, id) }))}
            onClear={() => setSel(NO_SELECTION)}
            sort={sort}
            onSort={setSort}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {done && age.stale ? (
        <View style={styles.old}>
          <StaleBanner updatedAt={age.loadedAt} onRetry={() => renew(true)} />
        </View>
      ) : null}
      <FlatList
        data={done ? exact : []}
        keyExtractor={(d) => d.id}
        numColumns={2}
        renderItem={({ item, index }) => <DealCardView deal={item} width={cardWidth} position={index} apart={apart.get(item.id)} />}
        columnWrapperStyle={{ gap: Space[3] }}
        ItemSeparatorComponent={() => <View style={{ height: Space[3] }} />}
        viewabilityConfig={impressions.viewabilityConfig}
        onViewableItemsChanged={impressions.onViewableItemsChanged}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListFooterComponent={
          done && split !== null ? <RelatedDeals query={searched} deals={view.slice(split)} from={split} cardWidth={cardWidth} /> : undefined
        }
        ListEmptyComponent={
          typing ? (
            <SuggestionList
              typed={typedQ}
              data={sugg}
              onSearch={() => run(text)}
              onTerm={pickTerm}
              onCategory={(c) => openAisle(c.id)}
            />
          ) : status === 'idle' ? (
            <View>
              {recent.length > 0 ? (
                <>
                  <View style={styles.recentHead}>
                    <Text style={[styles.h2, styles.recentTitle]}>Πρόσφατες αναζητήσεις</Text>
                    <Pressable
                      onPress={() => clearRecentSearches()}
                      accessibilityRole="button"
                      accessibilityLabel="Καθαρισμός πρόσφατων αναζητήσεων"
                      hitSlop={8}
                      style={styles.clearRecent}>
                      <Text style={styles.clearRecentText}>Καθαρισμός</Text>
                    </Pressable>
                  </View>
                  <View style={styles.wrap}>
                    {recent.map((r) => (
                      <Chip key={r} label={r} onPress={() => pick(r)} />
                    ))}
                  </View>
                </>
              ) : null}
              <Text style={[styles.h2, recent.length > 0 && styles.h2Gap]}>Δημοφιλείς αναζητήσεις</Text>
              <View style={styles.wrap}>
                {SUGGESTIONS.map((s) => (
                  <Chip key={s} label={s} onPress={() => pick(s)} />
                ))}
              </View>
              {aisles}
            </View>
          ) : status === 'loading' ? (
            <View style={styles.skeleton}>
              <GridSkeleton rows={3} />
            </View>
          ) : status === 'error' ? (
            <View style={styles.state}>
              <Text style={styles.stateText}>
                {errorStatus === 429
                  ? 'Πολλές αναζητήσεις μαζί. Δοκίμασε ξανά σε λίγο.'
                  : 'Δεν ολοκληρώθηκε η αναζήτηση. Έλεγξε τη σύνδεσή σου.'}
              </Text>
              <Pressable style={styles.retry} onPress={() => run(searched)} accessibilityRole="button">
                <Text style={styles.retryText}>Δοκίμασε ξανά</Text>
              </Pressable>
            </View>
          ) : results.length === 0 ? (
            <View>
              {catalog === null || catalog.q !== searched ? (
                <View style={styles.skeleton}>
                  <GridSkeleton rows={1} />
                </View>
              ) : catalog.rows.length > 0 ? (
                <View style={styles.noOffer}>
                  {/* «not on offer» only when none is: the catalogue can hold an offer the
                      offers search left out, and the heading then contradicted the row (round 2). */}
                  <Text style={styles.noOfferTitle}>
                    {catalog.instead ? `Δεν βρήκαμε «${shown}». Δείχνουμε «${catalog.instead}»` : catalog.rows.some(onOffer) ? `Προϊόντα για «${shown}»` : 'Δεν είναι σε προσφορά αυτή τη στιγμή'}
                  </Text>
                  <Text style={styles.noOfferSub}>Οι τιμές τους στα καταστήματα. Πάτησε ένα για σύγκριση ή για να το βάλεις στα αγαπημένα.</Text>
                  {catalog.rows.map((p) => <ProductRowView key={p.productId} p={p} />)}
                  {catalog.total > catalog.rows.length ? <AllProductsLink query={searched} /> : null}
                </View>
              ) : (
                <View style={styles.state}>
                  <Text style={styles.stateText}>
                    {isBarcode(searched)
                      ? `Δεν βρήκαμε προϊόν με barcode ${searched.trim()}. Δοκίμασε με το όνομά του.`
                      : `Δεν βρήκαμε «${shown}». Δοκίμασε μια πιο γενική λέξη.`}
                  </Text>
                </View>
              )}
              <AisleGrid categories={meta?.categories} onPick={(c) => openAisle(c.id)} title="Ή ψάξε ανά διάδρομο" />
            </View>
          ) : (
            <View style={styles.state}>
              <Text style={styles.stateText}>Κανένα αποτέλεσμα με αυτά τα φίλτρα.</Text>
              {hasSelection(sel) ? (
                <Pressable style={styles.retry} onPress={() => setSel(NO_SELECTION)} accessibilityRole="button">
                  <Text style={styles.retryText}>Καθαρισμός φίλτρων</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

// «Όλα τα προϊόντα»: the same words over the whole catalogue, on offer or not
// (owner 2026-12-02) — prices at each store and «Ειδοποίησέ με» for items
// that are not on offer today. Opens app/products.tsx.
function AllProductsLink({ query }: { query: string }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/products', params: { q: query } })}
      style={({ pressed }) => [styles.allLink, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`Όλα τα προϊόντα για «${query}», και όσα δεν είναι σε προσφορά`}>
      <View style={{ flex: 1 }}>
        <Text style={styles.allTitle}>Όλα τα προϊόντα για «{query}»</Text>
        <Text style={styles.allSub}>Και όσα δεν είναι σε προσφορά, με τις τιμές σε κάθε κατάστημα</Text>
      </View>
      <Text style={styles.allChevron} accessible={false}>›</Text>
    </Pressable>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    old: { paddingHorizontal: Space[4], paddingTop: Space[3] },
    noOffer: { gap: Space[2], marginTop: Space[3] },
    noOfferTitle: { ...T.text.bodyStrong, fontSize: T.text.title.fontSize, color: C.ink },
    noOfferSub: { ...T.text.secondary, color: C.ink2, marginBottom: Space[1] },
    allLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[3],
      minHeight: 64,
      marginTop: Space[3],
      paddingHorizontal: Space[4],
      paddingVertical: Space[3],
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: C.brandText,
      backgroundColor: C.surface,
    },
    allTitle: { ...T.text.bodyStrong, color: C.brandText },
    allSub: { ...T.text.caption, color: C.ink2, marginTop: 2 },
    allChevron: { ...T.text.h2, color: C.brandText },
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    h1: { ...T.text.hero, color: C.ink, marginBottom: Space[3] },
    field: { justifyContent: 'center' },
    glass: { position: 'absolute', left: Space[4], zIndex: 1 },
    input: {
      minHeight: 56,
      ...T.text.body,
      fontSize: T.bodyLg,
      color: C.ink,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line2,
      borderRadius: Radius.pill,
      paddingLeft: 52,
      paddingRight: 52,
    },
    clear: { position: 'absolute', right: 4, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    clearText: { ...T.text.h2, fontFamily: Fonts.sans500, color: C.ink2 },
    resultsHead: { marginTop: Space[3] },
    h2: { ...T.text.h2, color: C.ink, marginTop: Space[4], marginBottom: Space[3] },
    h2Gap: { marginTop: Space[6] },
    recentHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
    recentTitle: { flexShrink: 1 },
    clearRecent: { minHeight: 44, justifyContent: 'center', paddingLeft: Space[3] },
    clearRecentText: { ...T.text.bodyStrong, color: C.brandText },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[2] },
    count: { ...T.text.secondary, color: C.ink3Text, marginBottom: Space[3] },
    kinds: { marginBottom: Space[3] },
    kindsTitle: { ...T.text.bodyStrong, color: C.ink, marginBottom: Space[2] },
    // Wraps (never scrolls sideways) so every kind is visible in large text.
    kindsRow: { flexDirection: 'row', gap: Space[2], paddingRight: Space[4] },
    skeleton: { marginHorizontal: -Space[4], marginTop: Space[3] },
    state: { alignItems: 'center', paddingVertical: Space[6] },
    stateText: { ...T.text.body, color: C.ink2, textAlign: 'center' },
    retry: { marginTop: Space[5], minHeight: 52, justifyContent: 'center', backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6] },
    retryText: { ...T.text.button, color: '#fff' },
  });
