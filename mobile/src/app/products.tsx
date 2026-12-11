// «Όλα τα προϊόντα» for a search: the whole catalogue, on offer or not (owner
// 2026-12-02: «the whole catalog exists so that people can check the items
// they want even if they are not on a sale, and they can get notifications …
// and of course for price comparison»). Opened from the search screen with
// ?q=. GET /api/v1/products, 24 a page; each row opens the store item.
// Or one branch of «Όλα τα προϊόντα» (app/browse.tsx, 2026-12-11):
// ?cat=drinks&sub=coffee&leaf=greek&title=Ελληνικός — offers first.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { api, ApiError, type ProductRow } from '@/lib/api';
import { getSettings } from '@/lib/settings';
import { ProductRowView } from '@/components/product-row';
import { Fonts, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Status = 'loading' | 'done' | 'error';

export default function ProductsScreen() {
  const { q = '', cat, sub, leaf, title } = useLocalSearchParams<{ q?: string; cat?: string; sub?: string; leaf?: string; title?: string }>();
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<number | null>(0);
  const [status, setStatus] = useState<Status>('loading');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const busy = useRef(false);

  const load = useCallback(async (offset: number) => {
    if (busy.current || (!cat && q.trim().length < 2)) return;
    busy.current = true;
    if (offset === 0) setStatus('loading');
    try {
      const st = getSettings();
      const mine = st.onlyMine && st.myChains.length > 0 ? st.myChains : undefined;
      const res = cat
        ? await api.productsIn({ cat, sub: sub || undefined, leaf: leaf || undefined }, offset, undefined, mine)
        : await api.products(q.trim(), offset, undefined, mine);
      setRows((prev) => {
        const merged = offset === 0 ? res.products : [...prev, ...res.products];
        const seen = new Set<string>();
        return merged.filter((r) => (seen.has(r.productId) ? false : (seen.add(r.productId), true)));
      });
      setTotal(res.total);
      setNext(res.nextOffset);
      setStatus('done');
    } catch (e) {
      setErrorStatus(e instanceof ApiError ? e.status : null);
      if (offset === 0) setStatus('error');
    } finally {
      busy.current = false;
    }
  }, [q, cat, sub, leaf]);

  useEffect(() => {
    setRows([]);
    setNext(0);
    void load(0);
  }, [load]);

  const header = (
    <View style={styles.head}>
      {status === 'done' && rows.length > 0 ? (
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {total.toLocaleString('el-GR')} {total === 1 ? 'προϊόν' : 'προϊόντα'}{cat ? '' : ` για «${q}»`}
        </Text>
      ) : null}
      <Text style={styles.lead}>
        {cat ? 'Πρώτα όσα είναι σε προσφορά.' : 'Και όσα δεν είναι σε προσφορά.'} Πάτησε ένα για τις τιμές σε κάθε κατάστημα. Με την καρδιά σε ειδοποιούμε όταν μπει σε προσφορά.
      </Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: title || 'Όλα τα προϊόντα', headerTitleStyle: { fontFamily: Fonts.sans700, fontSize: T.title, color: C.ink } }} />
      <FlatList
        data={status === 'done' ? rows : []}
        keyExtractor={(r) => r.productId}
        renderItem={({ item }) => <ProductRowView p={item} />}
        ItemSeparatorComponent={() => <View style={{ height: Space[2] }} />}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (next != null && next > 0) void load(next); }}
        ListFooterComponent={status === 'done' && next != null && next > 0 ? (
          <ActivityIndicator style={styles.more} color={C.brandText} />
        ) : undefined}
        ListEmptyComponent={
          status === 'loading' ? (
            <ActivityIndicator style={styles.more} size="large" color={C.brandText} />
          ) : status === 'error' ? (
            <View style={styles.state}>
              <Text style={styles.stateText}>
                {errorStatus === 429 ? 'Πολλές αναζητήσεις μαζί. Δοκίμασε ξανά σε λίγο.' : 'Δεν φορτώθηκαν τα προϊόντα. Έλεγξε τη σύνδεσή σου.'}
              </Text>
              <Pressable style={styles.retry} onPress={() => void load(0)} accessibilityRole="button">
                <Text style={styles.retryText}>Δοκίμασε ξανά</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.state}>
              <Text style={styles.stateText}>
                {cat ? 'Δεν υπάρχουν προϊόντα εδώ σήμερα στα καταστήματα που διάλεξες.' : `Δεν βρήκαμε προϊόν για «${q}». Δοκίμασε μια πιο γενική λέξη.`}
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    head: { marginBottom: Space[3], gap: Space[1] },
    count: { ...T.text.bodyStrong, color: C.ink },
    lead: { ...T.text.secondary, color: C.ink2 },
    more: { marginVertical: Space[5] },
    state: { alignItems: 'center', paddingVertical: Space[6], gap: Space[3] },
    stateText: { ...T.text.body, color: C.ink2, textAlign: 'center' },
    retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[5], borderRadius: 999, backgroundColor: C.brand },
    retryText: { ...T.text.button, color: C.brandInk },
  });
