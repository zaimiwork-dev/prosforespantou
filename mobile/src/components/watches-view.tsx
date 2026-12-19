// Λίστα › Αγαπημένα (owner 2026-12-03: the heart = favourite + «Ειδοποίησέ με»):
// every followed product with today's best price and where, what we alert on,
// «Σε ποια καταστήματα» (every store or only mine), and the heart to stop following.
// `legacy`: hearts saved on the phone before 12-03 (no alert behind them).
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { atChain } from '@shared/list-basket';
import { refreshWatches, useWatches } from '@/lib/alerts';
import type { WatchView } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { formatPrice } from '@/lib/format';
import { AlertSheet, HEART_PATH, unfollow } from '@/components/watch-sheet';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export function WatchesView({ legacy, legacyCount = 0 }: { legacy?: ReactNode; legacyCount?: number }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { watches, loaded, failed } = useWatches();
  const [retrying, setRetrying] = useState(false);
  useFocusEffect(useCallback(() => {
    refreshWatches().catch(() => {});
  }, []));
  const retry = () => {
    setRetrying(true);
    refreshWatches().catch(() => {}).finally(() => setRetrying(false));
  };

  if (!loaded) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={C.brandText} />
      </View>
    );
  }
  if (watches.length === 0 && legacyCount === 0 && failed) {
    // A failed load is not «no favourites» (persona test r8, Νίκος).
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Δεν φορτώθηκαν τα αγαπημένα σου</Text>
        <Text style={styles.emptyText}>Δεν ήταν δυνατή η σύνδεση. Τα αγαπημένα σου δεν χάθηκαν.</Text>
        <Pressable
          style={({ pressed }) => [styles.retry, pressed && { opacity: 0.85 }]}
          onPress={retry}
          disabled={retrying}
          accessibilityRole="button"
          accessibilityLabel="Δοκίμασε ξανά">
          {retrying ? <ActivityIndicator color={C.brandText} /> : <Text style={styles.retryText}>Δοκίμασε ξανά</Text>}
        </Pressable>
      </View>
    );
  }
  if (watches.length === 0 && legacyCount === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Δεν έχεις αγαπημένα ακόμα</Text>
        <Text style={styles.emptyText}>
          Πάτησε την καρδιά σε ένα προϊόν. Θα το βρίσκεις εδώ με τη σημερινή τιμή του, και θα σε ειδοποιούμε όταν μπει σε προσφορά ή πέσει η τιμή.
        </Text>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {failed ? <Text style={styles.note}>Δεν ήρθαν οι σημερινές τιμές. Δείχνουμε τις τελευταίες που ξέρουμε.</Text> : null}
      {watches.map((w) => <WatchRow key={w.id} w={w} />)}
      {legacy}
    </ScrollView>
  );
}

function WatchRow({ w }: { w: WatchView }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const nameOf = (id: string) => chains.find((c) => c.id === id)?.name ?? id;
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  // One rule for every alert (owner 2026-12-09); the only choice is which stores.
  const { myChains } = useSettings();
  const mine = (w.chains?.length ?? 0) > 0;
  const open = () => {
    if (w.now?.offerId) router.push(`/offer/${w.now.offerId}`);
    else router.push({ pathname: '/item/[chain]/[code]', params: { chain: w.chain, code: w.code } });
  };
  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <Pressable style={styles.main} onPress={open} accessibilityRole="button" accessibilityLabel={`Άνοιξε: ${w.name}`}>
          <Text style={styles.name} numberOfLines={3}>{w.name}</Text>
          {w.now ? (
            <Text style={styles.now}>
              Τώρα {formatPrice(w.now.price)} {atChain(w.now.chain, nameOf(w.now.chain))}
              {w.now.kind === 'offer' ? ' · σε προσφορά' : ''}
            </Text>
          ) : (
            <Text style={styles.nowMuted}>Δεν έχουμε σημερινή τιμή</Text>
          )}
          <Text style={styles.what}>
            Σε ειδοποιούμε όταν μπει σε προσφορά ή πέσει η τιμή{mine ? ', μόνο στα καταστήματά σου' : ''}.
          </Text>
        </Pressable>
        <Pressable
          style={styles.remove}
          disabled={busy}
          onPress={() => { setBusy(true); unfollow(w).catch(() => setBusy(false)); }}
          accessibilityRole="button"
          accessibilityLabel={`Αφαίρεση από τα αγαπημένα: ${w.name}`}>
          <Svg width={26} height={26} viewBox="0 0 24 24" fill={C.accent} stroke={C.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d={HEART_PATH} />
          </Svg>
        </Pressable>
      </View>
      {myChains.length > 0 ? (
        <Pressable
          style={styles.mine}
          onPress={() => setEditing(true)}
          accessibilityRole="button"
          accessibilityLabel={`Σε ποια καταστήματα: ${w.name}`}>
          <Text style={styles.mineText}>Σε ποια καταστήματα</Text>
        </Pressable>
      ) : null}
      {editing ? (
        <AlertSheet chain={w.chain} itemCode={w.code} name={w.name} watch={w} onClose={() => setEditing(false)} />
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    content: { padding: Space[4], paddingBottom: Space[6] },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space[6] },
    emptyTitle: { ...T.text.h2, color: C.ink, textAlign: 'center' },
    emptyText: { ...T.text.body, color: C.ink2, textAlign: 'center', marginTop: Space[2] },
    note: { ...T.text.secondary, color: C.ink3Text, marginBottom: Space[3] },
    retry: {
      marginTop: Space[4],
      minHeight: 52,
      minWidth: 200,
      paddingHorizontal: Space[5],
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: Radius.pill,
      borderWidth: 2,
      borderColor: C.brandText,
      backgroundColor: C.surface,
    },
    retryText: { ...T.text.button, color: C.brandText },
    row: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, marginBottom: Space[3] },
    main: { flex: 1, padding: Space[3], minHeight: 56 },
    name: { ...T.text.title, fontFamily: Fonts.sans700, color: C.ink },
    now: { ...T.text.bodyStrong, color: C.brandText, marginTop: Space[1], fontVariant: ['tabular-nums'] },
    nowMuted: { ...T.text.body, color: C.ink3Text, marginTop: Space[1] },
    what: { ...T.text.secondary, color: C.ink2, marginTop: Space[1] },
    top: { flexDirection: 'row', alignItems: 'flex-start' },
    remove: { width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
    mine: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[3], marginBottom: Space[1] },
    mineText: { ...T.text.bodyStrong, color: C.brandText, textDecorationLine: 'underline' },
  });
