// «Όλα τα προϊόντα» v2 (owner 2026-12-16: «it will take me years to find the
// coffee I want … I want it like a grid … at least 6 or 8 at the main screen …
// a filter, like instant coffee, maybe espresso, maybe Greek coffee … and the
// brand»). Opened from the search screen with ?q=, or for one branch of
// «Όλα τα προϊόντα» (app/browse.tsx): ?cat=drinks&sub=coffee&leaf=greek&title=….
// One request brings every product with every store's price today
// (GET /api/v1/products?v=2); the chips — kind, brand, «Σε προσφορά», «Στα
// καταστήματά μου», the order — work on the phone (lib/product-list-view).
// The chip rows name themselves («Όλα τα είδη», «Όλες οι μάρκες») instead of
// headings, so two full rows of cards show under them on a phone.
// A shelf has its own search field over it (owner 2026-12-16: «when I am on
// this I don't have the option to search for something I want»): it narrows
// the loaded shelf as you type; ?find= fills it (the browse screen's search).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { api, ApiError, type ListProduct, type ProductListResponse } from '@/lib/api';
import { isBarcode } from '@/lib/barcode';
import { useSettings } from '@/lib/settings';
import { useShoppingList, type ListItem } from '@/lib/shopping-list';
import { commonWords, shortName, trailingSize, viewList, type ListSort } from '@/lib/product-list-view';
import { tellApart, withoutNappyNo } from '@/lib/tell-apart';
import { Chip } from '@/components/chip';
import { SearchField } from '@/components/search-field';
import { useStoreNames } from '@/components/browse-entry';
import { ProductCard, ProductCardSkeleton } from '@/components/product-card';
import { gapFor, pagedCardWidth } from '@/components/home/rail-paged';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Status = 'loading' | 'done' | 'error';

const SORTS: { id: ListSort; label: (unit: string | null) => string }[] = [
  { id: 'relevance', label: () => 'Πιο σχετικά' },
  { id: 'unit', label: (u) => `Φθηνότερο ανά ${u ?? 'κιλό'}` },
  // The lowest store price; «Φθηνότερο» alone read as per kilo (round 8, search-model).
  { id: 'cheapest', label: () => 'Χαμηλότερη τιμή' },
  { id: 'discount', label: () => 'Μεγαλύτερη έκπτωση' },
];
// A row of brands is for finding one, not for reading 70.
const MAX_BRANDS = 30;

// Three across on a phone (two with large text), more on a tablet.
const columnsFor = (width: number, large: boolean) =>
  large ? (width >= 700 ? 3 : 2) : width >= 900 ? 5 : width >= 600 ? 4 : 3;

export default function ProductsScreen() {
  const { q = '', cat, sub, leaf, title, find, stores } = useLocalSearchParams<{ q?: string; cat?: string; sub?: string; leaf?: string; title?: string; find?: string; stores?: string }>();
  // One store's catalogue (Αρχική → Lidl → «Όλα τα προϊόντα», owner
  // 2026-12-16): only its products and prices, until «Μόνο σε: Lidl» is undone.
  const only = useMemo(() => {
    const ids = (stores ?? '').split(',').filter((x) => /^[a-z]{2,20}$/.test(x));
    return ids.length > 0 ? ids : null;
  }, [stores]);
  const onlyNames = useStoreNames(only);
  const [onlyOn, setOnlyOn] = useState(true);
  const T = useType();
  const C = T.c;
  const s = useMemo(() => makeStyles(T), [T]);
  const { width } = useWindowDimensions();
  const { textSize, myChains, onlyMine } = useSettings();
  const cols = columnsFor(width, textSize === 'large');
  const cardW = pagedCardWidth(width, cols);
  const gap = gapFor(cols);
  const query = q.trim();

  const [data, setData] = useState<ProductListResponse | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);
  const [onOffer, setOnOffer] = useState(false);
  // «Μόνο τα καταστήματά μου» in Settings starts the list on the shopper's stores.
  const [mine, setMine] = useState(onlyMine && myChains.length > 0);
  const [sort, setSort] = useState<ListSort>('relevance');
  const [sortOpen, setSortOpen] = useState(false);
  const [text, setText] = useState(find ?? '');

  useEffect(() => {
    if (!cat && query.length < 2) return;
    const c = new AbortController();
    // Deferred one tick so no state is set synchronously inside the effect.
    const start = setTimeout(() => {
      setStatus('loading');
      api.productList(cat ? { cat, sub: sub || undefined, leaf: leaf || undefined } : { q: query }, c.signal)
        .then((res) => {
          if (c.signal.aborted) return;
          setData(res);
          setStatus('done');
        })
        .catch((e) => {
          if (c.signal.aborted) return;
          setErrorStatus(e instanceof ApiError ? e.status : null);
          setStatus('error');
        });
    }, 0);
    return () => { clearTimeout(start); c.abort(); };
  }, [query, cat, sub, leaf, attempt]);

  const chains = only && onlyOn ? only : mine && myChains.length > 0 ? myChains : null;
  const view = useMemo(
    () => (data ? viewList(data.products, data.types, data.brands, { kind, brand, onOffer, chains, text: cat ? text : '' }, sort) : null),
    [data, kind, brand, onOffer, chains, sort, cat, text],
  );

  // Which products are already in the list (any store's line for it).
  const { items } = useShoppingList();
  const inListBy = useMemo(() => {
    const m = new Map<string, ListItem>();
    for (const i of items) if (i.productId && !m.has(i.productId)) m.set(i.productId, i);
    return m;
  }, [items]);

  const showUnit = sort === 'unit';
  // A branch's own name works like a search word («Καφές» on every coffee).
  const searched = cat ? title ?? null : query;
  // Over the whole answer, not the chips: a card's name does not change while filtering.
  const { names, apart } = useMemo(() => {
    const products = data?.products ?? [];
    const common = commonWords(products);
    const list = products.map((p) => ({ id: p.id, name: shortName(withoutNappyNo(p.name), p.size || trailingSize(p.name), searched, common) }));
    return { names: new Map(list.map((x) => [x.id, x.name])), apart: tellApart(list, Infinity) };
  }, [data, searched]);
  const renderItem = useCallback(
    ({ item }: { item: ListProduct }) => (
      <ProductCard p={item} width={cardW} inList={inListBy.get(item.id) ?? null} showUnit={showUnit} name={names.get(item.id) ?? item.name} apart={apart.get(item.id)} />
    ),
    [cardW, inListBy, showUnit, names, apart],
  );

  const clearFilters = () => { setKind(null); setBrand(null); setOnOffer(false); setMine(false); setText(''); };
  const typed = cat ? text.trim() : '';
  const n = view?.products.length ?? 0;
  const sortLabel = SORTS.find((x) => x.id === sort)!.label(view?.unit ?? null);

  const field = cat ? (
    <View style={s.field}>
      <SearchField
        value={text}
        onChangeText={setText}
        label={`Αναζήτηση σε: ${title || 'αυτή την κατηγορία'}`}
        // Short, so it is never cut; the screen title already names the shelf.
        placeholder={textSize === 'large' ? 'Ψάξε εδώ' : 'Ψάξε εδώ, π.χ. μάρκα'}
        returnKeyType="search"
      />
    </View>
  ) : null;

  const chipsHead = status === 'done' && data && view && data.products.length > 0 ? (
    <View style={s.head}>
      <Text style={s.count} accessibilityLiveRegion="polite">
        {n.toLocaleString('el-GR')} {n === 1 ? 'προϊόν' : 'προϊόντα'}{cat ? (typed ? ` για «${typed}»` : '') : ` για «${query}»`}
      </Text>
      {view.kinds.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip label="Όλα τα είδη" selected={kind === null} onPress={() => { setKind(null); setBrand(null); }} />
          {view.kinds.map((k) => (
            <Chip key={k.key} label={`${k.label} (${k.count})`} selected={kind === k.key} onPress={() => { setKind(kind === k.key ? null : k.key); setBrand(null); }} />
          ))}
        </ScrollView>
      ) : null}
      {view.brands.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip label="Όλες οι μάρκες" selected={brand === null} onPress={() => setBrand(null)} />
          {view.brands.slice(0, MAX_BRANDS).map((b) => (
            <Chip key={b.key} label={`${b.label} (${b.count})`} selected={brand === b.key} onPress={() => setBrand(brand === b.key ? null : b.key)} />
          ))}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {/* First: on a small phone it stood past the edge, and a tester who wanted the cheapest
            per kilo read 149 cards by hand (persona test r10). */}
        <Chip label={`Σειρά: ${sortLabel}`} selected={sortOpen} onPress={() => setSortOpen((v) => !v)} />
        <Chip label="Σε προσφορά" selected={onOffer} onPress={() => setOnOffer((v) => !v)} />
        {only ? (
          <Chip label={`Μόνο σε: ${onlyNames}`} selected={onlyOn} onPress={() => setOnlyOn((v) => !v)} />
        ) : myChains.length > 0 ? (
          <Chip label="Στα καταστήματά μου" selected={mine} onPress={() => setMine((v) => !v)} />
        ) : null}
      </ScrollView>
      {sortOpen ? (
        <View style={s.sortBox}>
          {SORTS.map((o) => (
            <Pressable key={o.id} onPress={() => { setSort(o.id); setSortOpen(false); }} accessibilityRole="radio" accessibilityState={{ checked: sort === o.id }} style={s.sortItem}>
              <Text style={[s.sortText, sort === o.id && s.sortOn]}>{o.label(view.unit)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  ) : null;
  const header = field || chipsHead ? <View>{field}{chipsHead}</View> : null;

  const empty = status === 'loading' ? (
    <View style={[s.skeleton, { gap }]}>
      {Array.from({ length: cols * 2 }, (_, i) => <ProductCardSkeleton key={i} width={cardW} />)}
    </View>
  ) : status === 'error' ? (
    <View style={s.state}>
      <Text style={s.stateText}>
        {errorStatus === 429 ? 'Πολλές αναζητήσεις μαζί. Δοκίμασε ξανά σε λίγο.' : 'Δεν φορτώθηκαν τα προϊόντα. Έλεγξε τη σύνδεσή σου.'}
      </Text>
      <Pressable style={s.button} onPress={() => setAttempt((a) => a + 1)} accessibilityRole="button">
        <Text style={s.buttonText}>Δοκίμασε ξανά</Text>
      </Pressable>
    </View>
  ) : data && data.products.length > 0 && typed ? (
    <View style={s.state}>
      <Text style={s.stateText}>Κανένα προϊόν για «{typed}» εδώ.</Text>
      <Pressable style={s.button} onPress={() => router.push({ pathname: '/products', params: { q: typed } })} accessibilityRole="button">
        <Text style={s.buttonText}>Ψάξε σε όλα τα προϊόντα</Text>
      </Pressable>
      <Pressable style={s.link} onPress={clearFilters} accessibilityRole="button">
        <Text style={s.linkText}>Καθάρισε τα φίλτρα</Text>
      </Pressable>
    </View>
  ) : data && data.products.length > 0 ? (
    <View style={s.state}>
      <Text style={s.stateText}>Κανένα προϊόν με αυτά τα φίλτρα.</Text>
      <Pressable style={s.button} onPress={clearFilters} accessibilityRole="button">
        <Text style={s.buttonText}>Καθάρισε τα φίλτρα</Text>
      </Pressable>
    </View>
  ) : (
    <View style={s.state}>
      <Text style={s.stateText}>
        {cat ? 'Δεν υπάρχουν προϊόντα εδώ σήμερα.' : isBarcode(query) ? `Δεν βρήκαμε προϊόν με barcode ${query.trim()}. Δοκίμασε με το όνομά του.` : `Δεν βρήκαμε προϊόν για «${query}». Δοκίμασε μια πιο γενική λέξη.`}
      </Text>
      {cat ? null : (
        <Pressable style={s.button} onPress={() => router.navigate({ pathname: '/search', params: { focus: '1' } })} accessibilityRole="button">
          <Text style={s.buttonText}>Ψάξε κάτι άλλο</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: title || 'Όλα τα προϊόντα', headerTitleStyle: { fontFamily: Fonts.sans700, fontSize: T.title, color: C.ink } }} />
      <FlatList
        key={`cols-${cols}`}
        data={status === 'done' && view ? view.products : []}
        keyExtractor={(p) => p.id}
        numColumns={cols}
        columnWrapperStyle={{ gap }}
        ItemSeparatorComponent={() => <View style={{ height: gap }} />}
        contentContainerStyle={s.content}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={empty}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        initialNumToRender={cols * 4}
        windowSize={7}
      />
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    head: { marginBottom: Space[3], gap: Space[2] },
    field: { marginBottom: Space[3] },
    link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[4] },
    linkText: { ...T.text.bodyStrong, color: C.brandText },
    count: { ...T.text.bodyStrong, color: C.ink },
    chips: { flexDirection: 'row', gap: Space[2], paddingRight: Space[4] },
    sortBox: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    sortItem: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[4], borderBottomWidth: 1, borderBottomColor: C.line },
    sortText: { ...T.text.body, color: C.ink },
    sortOn: { fontFamily: Fonts.sans700, color: C.brandText },
    skeleton: { flexDirection: 'row', flexWrap: 'wrap' },
    state: { alignItems: 'center', paddingVertical: Space[6], gap: Space[3] },
    stateText: { ...T.text.body, color: C.ink2, textAlign: 'center' },
    button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[5], borderRadius: Radius.pill, backgroundColor: C.brand },
    buttonText: { ...T.text.button, color: C.brandInk },
  });
