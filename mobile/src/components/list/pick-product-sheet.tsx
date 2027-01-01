// «Διάλεξε προϊόν» for a line the shopper typed («γάλα»): today's offers that
// match, cheapest per kilo / litre first, only at their stores when «Μόνο τα
// καταστήματά μου» is on. Tapping one puts that offer in the list IN PLACE of
// the typed line, so it has a price and counts in the total and the store
// comparison (owner 2026-12-09: «give them milks so they can choose»; persona
// round 6: Σοφία and Κώστας typed their whole week and got no total). Under
// them, or alone when nothing matches, products at their regular price: most
// of what a family writes is not on offer today (testers, 2026-12-31).
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { atChain } from '@shared/list-basket';
import { unitPrice } from '@shared/pack-info';
import { ProductPhoto } from '@/components/product-photo';
import { api, type DealCard, type ProductRow } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { formatPrice, formatUnitPrice } from '@/lib/format';
import { getSettings, useSettings } from '@/lib/settings';
import { amountOf, isByKilo, replaceNoteWithOffer, replaceNoteWithShelf } from '@/lib/shopping-list';
import { noteQuery, pickChoices, pickShelf, quantityFor } from './pick-choices';
import { showToast } from '@/components/ui/toast';
import { tap } from '@/lib/haptics';
import { Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type State = { status: 'loading' } | { status: 'error' } | { status: 'done'; deals: DealCard[]; more: DealCard[]; shelf: ProductRow[]; exact: boolean };

// One row to choose: an offer, or a product at its regular price.
type Choice = {
  key: string; title: string; size: string | null; maker?: string | null; chain: string; price: number; unit: DealCard['unit'];
  imageUrl: string | null; heading?: string; put: (quantity: number | null) => unknown;
};

export function PickProductSheet({ noteId, text, onClose }: { noteId: string; text: string; onClose: () => void }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const nameOf = (id: string | null) => chains.find((c) => c.id === id)?.name ?? id ?? '';
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [showMore, setShowMore] = useState(false);
  const settings = useSettings();
  const onlyMine = settings.onlyMine && settings.myChains.length > 0;
  // «γάλα x3»: search «γάλα», keep the 3 (quantityFor).
  const { query } = useMemo(() => noteQuery(text), [text]);

  useEffect(() => {
    const c = new AbortController();
    const st = getSettings();
    const only = st.onlyMine && st.myChains.length > 0;
    Promise.all([
      api.search(query, only ? st.myChains.join(',') : undefined, c.signal, only ? undefined : st.myChains),
      // The offers alone are still a sheet when this one fails.
      api.products(query, 0, c.signal, only ? st.myChains : undefined).then((r) => r.products, () => []),
    ])
      .then(([res, products]) => {
        const picked = pickChoices(res.deals, res.strong);
        const shelf = pickShelf(products, picked.exact ? [...picked.deals, ...picked.more] : []);
        // Not on offer, but a store has exactly that: better than offers that only look like it.
        setState({ status: 'done', exact: picked.exact, deals: picked.exact || shelf.length === 0 ? picked.deals : [], more: picked.more, shelf });
      })
      .catch(() => {
        if (!c.signal.aborted) setState({ status: 'error' });
      });
    return () => c.abort();
  }, [query, attempt]);

  const more = state.status === 'done' ? state.more : [];
  const lastShown = state.status === 'done' && more.length > 0 && !showMore ? state.deals[state.deals.length - 1].id : null;
  const choices: Choice[] = state.status !== 'done' ? [] : [
    ...[...state.deals, ...(showMore ? more : [])].map((d): Choice => ({
      key: d.id, title: d.title || d.name, size: d.size, chain: d.chain ?? '', price: d.price, unit: d.unit, imageUrl: d.imageUrl,
      put: (quantity) => replaceNoteWithOffer(noteId, d, quantity),
    })),
    ...state.shelf.map((p, i): Choice => {
      const { chain, code } = p.item;
      const price = p.price!.value;
      return {
        // Two «Φρέσκο Γάλα Ελαφρύ 1lt» of one store, 2,31 € and 1,05 €: who makes it tells them apart (persona test r11).
        key: `shelf:${chain}:${code}`, title: p.name, size: null, maker: p.brand, chain, price, imageUrl: p.imageUrl,
        unit: unitPrice(p.unitInfo ? `${p.name} ${p.unitInfo}` : p.name, price),
        heading: i === 0 && state.deals.length > 0 ? 'Χωρίς προσφορά, στην κανονική τιμή' : undefined,
        put: (quantity) => replaceNoteWithShelf(noteId, { chain, code, name: p.name, price, imageUrl: p.imageUrl, productId: p.productId }, quantity),
      };
    }),
  ];

  const pick = (d: Choice) => {
    tap();
    const quantity = quantityFor(text, d);
    void d.put(quantity);
    onClose();
    // More than one: the price said is for all of them, as on the row.
    const what = quantity && quantity > 1
      ? `${quantity} × ${d.title}, σύνολο ${formatPrice(d.price * quantity)}`
      : `${d.title}, ${formatPrice(d.price)}`;
    showToast({ message: `Στη λίστα: ${what} ${atChain(d.chain, nameOf(d.chain))}.` });
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Κλείσιμο" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">Διάλεξε: {text}</Text>
          {state.status === 'done' && choices.length > 0 ? (
            <Text style={styles.lead}>
              {state.exact
                ? 'Οι προσφορές σήμερα. Πάτα αυτό που θέλεις.'
                : state.deals.length === 0
                ? `Δεν είναι σε προσφορά σήμερα${onlyMine ? ' στα καταστήματά σου' : ''}. Οι κανονικές τιμές:`
                : `Δεν βρήκαμε ακριβώς «${query}» σε προσφορά σήμερα${onlyMine ? ' στα καταστήματά σου' : ''}. Αυτά μοιάζουν πιο πολύ:`}
            </Text>
          ) : null}

          {state.status === 'loading' ? (
            <ActivityIndicator style={{ marginVertical: Space[6] }} />
          ) : state.status === 'error' ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Δεν φορτώθηκαν. Έλεγξε τη σύνδεση.</Text>
              <Pressable style={styles.retry} onPress={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }} accessibilityRole="button">
                <Text style={styles.retryText}>Δοκίμασε ξανά</Text>
              </Pressable>
            </View>
          ) : choices.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Δεν βρήκαμε «{query}»{onlyMine ? ' στα καταστήματά σου' : ''}. Μένει στη λίστα όπως το έγραψες.</Text>
            </View>
          ) : (
            <FlatList
              data={choices}
              keyExtractor={(d) => d.key}
              style={styles.list}
              ItemSeparatorComponent={() => <View style={styles.sep} />}
              renderItem={({ item: d }) => {
                const count = quantityFor(text, d) ?? 1;
                const amount = amountOf(count, isByKilo({ name: `${d.title} ${d.size ?? ''}` }));
                return (
                <>
                {d.heading ? <Text style={styles.heading} accessibilityRole="header">{d.heading}</Text> : null}
                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                  onPress={() => pick(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`Διάλεξε: ${d.title}${d.maker ? `, ${d.maker}` : ''}, ${formatPrice(d.price)} ${atChain(d.chain, nameOf(d.chain))}${count > 1 ? `, ${amount} ${formatPrice(d.price * count)}` : ''}`}>
                  {d.imageUrl ? (
                    <ProductPhoto uri={d.imageUrl} style={styles.thumb} emptyStyle={null} />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={styles.body}>
                    <Text style={styles.name} numberOfLines={5}>
                      {d.title}
                      {d.size ? <Text style={styles.size}> {d.size}</Text> : null}
                    </Text>
                    {d.maker ? <Text style={styles.store}>{d.maker}</Text> : null}
                    <Text style={styles.store}>{nameOf(d.chain)}</Text>
                  </View>
                  <View style={styles.right}>
                    <Text style={styles.price}>{formatPrice(d.price)}</Text>
                    {d.unit ? <Text style={styles.unit}>{formatUnitPrice(d.unit)}</Text> : null}
                    {/* «2 λίτρα» with 1-litre cartons: what tapping puts on the list. */}
                    {count > 1 ? <Text style={styles.unit}>{amount}: {formatPrice(d.price * count)}</Text> : null}
                  </View>
                </Pressable>
                {d.key === lastShown ? (
                  <Pressable style={styles.retry} onPress={() => setShowMore(true)} accessibilityRole="button">
                    <Text style={styles.retryText}>{more.length === 1 ? 'Δείξε ακόμα μία προσφορά' : `Δείξε ακόμα ${more.length} προσφορές`}</Text>
                  </Pressable>
                ) : null}
                </>
                );
              }}
            />
          )}

          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button">
            <Text style={styles.closeText}>Άκυρο</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      maxHeight: '85%', backgroundColor: C.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
      padding: Space[5], paddingBottom: Space[5],
    },
    title: { ...T.text.h2, color: C.ink },
    lead: { ...T.text.secondary, color: C.ink2, marginTop: Space[1], marginBottom: Space[3] },
    list: { flexGrow: 0 },
    heading: { ...T.text.bodyStrong, color: C.ink, paddingTop: Space[4], paddingBottom: Space[1] },
    sep: { height: 1, backgroundColor: C.line },
    row: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 72, paddingVertical: Space[2] },
    thumb: { width: 52, height: 52, borderRadius: Radius.sm, backgroundColor: C.bg },
    body: { flex: 1 },
    name: { ...T.text.bodyStrong, color: C.ink },
    size: { ...T.text.secondary, color: C.ink2 },
    store: { ...T.text.secondary, color: C.ink2, marginTop: 2 },
    right: { alignItems: 'flex-end' },
    price: { ...T.text.bodyStrong, color: C.ink },
    unit: { ...T.text.secondary, color: C.ink2 },
    empty: { paddingVertical: Space[5], gap: Space[3] },
    emptyText: { ...T.text.body, color: C.ink2 },
    retry: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
    retryText: { ...T.text.bodyStrong, color: C.brandText },
    close: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: Space[2] },
    closeText: { ...T.text.bodyStrong, color: C.ink2 },
  });
