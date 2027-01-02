// Λίστα › Αγαπημένα (owner 2027-01-02: the heart keeps a product for later, the bell tells
// when it gets cheaper): one row per product with today's best price and where, its heart
// and its bell. Hearts live on the phone (lib/favourites), bells on the server (lib/alerts);
// a product with a bell is always here too.
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { atChain } from '@shared/list-basket';
import { refreshWatches, useWatches } from '@/lib/alerts';
import { useChains } from '@/lib/chains';
import { bestNow, keptItems, useFavourites, type KeptItem } from '@/lib/favourites';
import { formatPrice } from '@/lib/format';
import { tap } from '@/lib/haptics';
import { useListPrices } from '@/lib/list-prices';
import { useSettings } from '@/lib/settings';
import { AlertSheet, KeepIcon, startAlert, stopAlert, unkeep } from '@/components/watch-sheet';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

/** What the list asks today's price by: the store's item, else the offer. */
const priceId = (k: KeptItem): string => {
  const f = k.favourite;
  return f?.chain && f.code ? `shelf:${f.chain}:${f.code}` : f?.offerId ?? '';
};

export function useKeptItems() {
  const { favourites, loaded: here } = useFavourites();
  const { watches, loaded, failed } = useWatches();
  const items = useMemo(() => keptItems(favourites, watches), [favourites, watches]);
  return { items, loaded: here && (loaded || favourites.length > 0), failed };
}

export function KeptView() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { items, loaded, failed } = useKeptItems();
  // A bell brings its own price; the rest are asked for together, as the list's lines are.
  const asked = useMemo(() => items.filter((k) => !k.watch && priceId(k)).map((k) => ({ id: priceId(k) })), [items]);
  const prices = useListPrices(asked);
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
  if (items.length === 0 && failed) {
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
  if (items.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Δεν έχεις αγαπημένα ακόμα</Text>
        <Text style={styles.emptyText}>
          Πάτησε την καρδιά σε ένα προϊόν για να το βρίσκεις εδώ με τη σημερινή τιμή του. Με το καμπανάκι σε ειδοποιούμε όταν μπει σε προσφορά ή πέσει η τιμή.
        </Text>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {failed ? <Text style={styles.note}>Δεν ήρθαν οι σημερινές τιμές. Δείχνουμε τις τελευταίες που ξέρουμε.</Text> : null}
      {items.map((k) => <KeptRow key={k.key} k={k} now={k.watch ? k.watch.now : bestNow(prices[priceId(k)])} known={Boolean(k.watch) || Object.keys(prices).length > 0} />)}
    </ScrollView>
  );
}

// `known`: today's prices have come. Until then a row without one says nothing.
function KeptRow({ k, now, known }: { k: KeptItem; now: ReturnType<typeof bestNow>; known: boolean }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const nameOf = (id: string) => chains.find((c) => c.id === id)?.name ?? id;
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  // One rule for every alert (owner 2026-12-09); the only choice is which stores.
  const { myChains } = useSettings();
  const { watch, favourite } = k;
  const chain = watch?.chain ?? favourite?.chain ?? null;
  const code = watch?.code ?? favourite?.code ?? null;
  const mine = (watch?.chains?.length ?? 0) > 0;
  const open = () => {
    if (now?.offerId) router.push(`/offer/${now.offerId}`);
    else if (chain && code) router.push({ pathname: '/item/[chain]/[code]', params: { chain, code } });
    // An offer without an item may have ended; a favourite of the first versions never had one.
    else router.navigate({ pathname: '/search', params: { q: k.name, t: String(Date.now()) } });
  };
  const during = (act: Promise<void>) => {
    tap();
    setBusy(true);
    void act.finally(() => setBusy(false));
  };
  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <Pressable style={styles.main} onPress={open} accessibilityRole="button" accessibilityLabel={`Άνοιξε: ${k.name}`}>
          <Text style={styles.name} numberOfLines={3}>{k.name}</Text>
          {now ? (
            <Text style={styles.now}>
              Τώρα {formatPrice(now.price)} {atChain(now.chain, nameOf(now.chain))}
              {now.kind === 'offer' ? ' · σε προσφορά' : ''}
            </Text>
          ) : known && code ? (
            <Text style={styles.nowMuted}>Δεν έχουμε σημερινή τιμή</Text>
          ) : null}
          {watch ? (
            <Text style={styles.what}>
              Σε ειδοποιούμε όταν μπει σε προσφορά ή πέσει η τιμή{mine ? ', μόνο στα καταστήματά σου' : ''}.
            </Text>
          ) : null}
        </Pressable>
        <View>
          <Pressable style={styles.side} disabled={busy} onPress={() => during(unkeep(favourite, watch))} accessibilityRole="button" accessibilityLabel={`Αφαίρεση από τα αγαπημένα: ${k.name}`}>
            <KeepIcon kind="heart" on />
          </Pressable>
          {chain && (code || favourite?.offerId) ? (
            <Pressable
              style={styles.side}
              disabled={busy}
              onPress={() => during(watch ? stopAlert(watch) : startAlert({ chain, code, offerId: favourite?.offerId, productId: favourite?.productId, name: k.name }))}
              accessibilityRole="button"
              accessibilityState={{ selected: Boolean(watch) }}
              accessibilityLabel={watch ? `Σε ειδοποιούμε: ${k.name}. Πάτησε για να σταματήσει` : `Ειδοποίησέ με όταν μπει σε προσφορά ή πέσει η τιμή: ${k.name}`}>
              <KeepIcon kind="bell" on={Boolean(watch)} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {watch && myChains.length > 0 ? (
        <Pressable
          style={styles.mine}
          onPress={() => setEditing(true)}
          accessibilityRole="button"
          accessibilityLabel={`Σε ποια καταστήματα: ${k.name}`}>
          <Text style={styles.mineText}>Σε ποια καταστήματα</Text>
        </Pressable>
      ) : null}
      {editing && watch ? (
        <AlertSheet chain={watch.chain} itemCode={watch.code} name={k.name} watch={watch} onClose={() => setEditing(false)} />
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
    side: { width: 56, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
    mine: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[3], marginBottom: Space[1] },
    mineText: { ...T.text.bodyStrong, color: C.brandText, textDecorationLine: 'underline' },
  });
