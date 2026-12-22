// «Διάλεξε προϊόν» for a line the shopper typed («γάλα»): today's offers that
// match, cheapest per kilo / litre first, only at their stores when «Μόνο τα
// καταστήματά μου» is on. Tapping one puts that offer in the list IN PLACE of
// the typed line, so it has a price and counts in the total and the store
// comparison (owner 2026-12-09: «give them milks so they can choose»; persona
// round 6: Σοφία and Κώστας typed their whole week and got no total).
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { atChain } from '@shared/list-basket';
import { api, type DealCard } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { formatPrice, formatUnitPrice } from '@/lib/format';
import { getSettings, useSettings } from '@/lib/settings';
import { replaceNoteWithOffer } from '@/lib/shopping-list';
import { noteQuery, pickChoices, quantityFor } from './pick-choices';
import { showToast } from '@/components/ui/toast';
import { tap } from '@/lib/haptics';
import { Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type State = { status: 'loading' } | { status: 'error' } | { status: 'done'; deals: DealCard[]; exact: boolean };

export function PickProductSheet({ noteId, text, onClose }: { noteId: string; text: string; onClose: () => void }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const nameOf = (id: string | null) => chains.find((c) => c.id === id)?.name ?? id ?? '';
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const settings = useSettings();
  const onlyMine = settings.onlyMine && settings.myChains.length > 0;
  // «γάλα x3»: search «γάλα», keep the 3 (quantityFor).
  const { query } = useMemo(() => noteQuery(text), [text]);

  useEffect(() => {
    const c = new AbortController();
    const st = getSettings();
    const only = st.onlyMine && st.myChains.length > 0;
    api
      .search(query, only ? st.myChains.join(',') : undefined, c.signal, only ? undefined : st.myChains)
      .then((res) => setState({ status: 'done', ...pickChoices(res.deals, res.strong) }))
      .catch(() => {
        if (!c.signal.aborted) setState({ status: 'error' });
      });
    return () => c.abort();
  }, [query, attempt]);

  const pick = (d: DealCard) => {
    tap();
    const quantity = quantityFor(text, d);
    void replaceNoteWithOffer(noteId, d, quantity);
    onClose();
    // More than one: the price said is for all of them, as on the row.
    const what = quantity && quantity > 1
      ? `${quantity} × ${d.title || d.name}, σύνολο ${formatPrice(d.price * quantity)}`
      : `${d.title || d.name}, ${formatPrice(d.price)}`;
    showToast({ message: `Στη λίστα: ${what} ${atChain(d.chain ?? '', nameOf(d.chain))}.` });
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Κλείσιμο" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">Διάλεξε: {text}</Text>
          {state.status === 'done' && state.deals.length > 0 ? (
            <Text style={styles.lead}>
              {state.exact
                ? 'Οι προσφορές σήμερα. Πάτα αυτό που θέλεις.'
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
          ) : state.deals.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Δεν βρήκαμε προσφορές για «{query}»{onlyMine ? ' στα καταστήματά σου' : ''}. Μένει στη λίστα όπως το έγραψες.</Text>
            </View>
          ) : (
            <FlatList
              data={state.deals}
              keyExtractor={(d) => d.id}
              style={styles.list}
              ItemSeparatorComponent={() => <View style={styles.sep} />}
              renderItem={({ item: d }) => {
                const count = quantityFor(text, d) ?? 1;
                return (
                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                  onPress={() => pick(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`Διάλεξε: ${d.title || d.name}, ${formatPrice(d.price)} ${atChain(d.chain ?? '', nameOf(d.chain))}${count > 1 ? `, ${count} τεμάχια ${formatPrice(d.price * count)}` : ''}`}>
                  {d.imageUrl ? (
                    <Image source={{ uri: d.imageUrl }} style={styles.thumb} contentFit="contain" />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={styles.body}>
                    <Text style={styles.name} numberOfLines={5}>
                      {d.title || d.name}
                      {d.size ? <Text style={styles.size}> {d.size}</Text> : null}
                    </Text>
                    <Text style={styles.store}>{nameOf(d.chain)}</Text>
                  </View>
                  <View style={styles.right}>
                    <Text style={styles.price}>{formatPrice(d.price)}</Text>
                    {d.unit ? <Text style={styles.unit}>{formatUnitPrice(d.unit)}</Text> : null}
                    {/* «2 λίτρα» with 1-litre cartons: what tapping puts on the list. */}
                    {count > 1 ? <Text style={styles.unit}>{count} τεμ.: {formatPrice(d.price * count)}</Text> : null}
                  </View>
                </Pressable>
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
