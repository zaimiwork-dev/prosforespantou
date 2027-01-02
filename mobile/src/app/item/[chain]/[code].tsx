// Any store item, on offer or not (owner 2026-12-02: «the whole catalog exists
// so that people can check the items they want even if they are not on a
// sale, and they can get notifications … and of course for price
// comparison»). GET /api/v1/items/:chain/:code — the same data as the
// website's /item page (lib/item-view): every price we can prove today,
// cheapest first, «Ειδοποίησέ με», and the price history at its own store.
// Opened from «Όλα τα προϊόντα», a watch in Λίστα › Ειδοποιήσεις, or a push.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChainLogo, ProductPhoto } from '@/components/product-photo';
import { packLine } from '@/components/offer/page-words';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { atChain } from '@shared/list-basket';
import { offerUnitPrice } from '@shared/offer-unit';
import { packAtEnd, prettySize } from '@shared/pack-info';
import { api, ApiError, type ItemResponse, type PricePoint } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useChains } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { SAME_PRICE, sameEverywhere, scopeComparison } from '@/components/offer/comparison-scope';
import { formatPrice } from '@/lib/format';
import { AlertBell, KeepHeart } from '@/components/watch-sheet';
import { ReportLink } from '@/components/report-sheet';
import { addNote, addShelfToList, addToList, isNote, removeFromList, useShoppingList } from '@/lib/shopping-list';
import { tap } from '@/lib/haptics';
import { TasteDwell } from '@/components/taste-dwell';
import { showToast } from '@/components/ui/toast';
import Svg, { Path } from 'react-native-svg';
import { OfferSkeleton } from '@/components/offer/offer-skeleton';
import { StaleBanner } from '@/components/ui/stale-banner';
import { PriceHistory } from '@/components/offer/price-history-chart';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export default function ItemScreen() {
  const { chain, code } = useLocalSearchParams<{ chain: string; code: string }>();
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const [missing, setMissing] = useState<string | null>(null);
  const key = `${chain}#${code}`;
  const { data, error, refresh, stale, updatedAt } = useApi<ItemResponse>(`item:${key}`, (signal) =>
    api.item(chain, code, signal).catch((e) => {
      if (e instanceof ApiError && e.status === 404) setMissing(key);
      throw e;
    }),
  );
  const headerOptions = {
    title: 'Προϊόν',
    headerTitleStyle: { fontFamily: Fonts.sans700, fontSize: T.title, color: C.ink },
  };

  if (!data && !error) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={headerOptions} />
        <OfferSkeleton />
      </View>
    );
  }
  if (!data) {
    const notFound = missing === key;
    return (
      <View style={styles.center}>
        <Stack.Screen options={headerOptions} />
        <Text style={styles.errorTitle}>{notFound ? 'Το προϊόν δεν βρέθηκε' : 'Δεν φορτώθηκε το προϊόν'}</Text>
        {notFound ? null : <Text style={styles.errorText}>Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>}
        <Pressable
          style={styles.primary}
          onPress={notFound ? () => (router.canGoBack() ? router.back() : router.replace('/')) : refresh}
          accessibilityRole="button">
          <Text style={styles.primaryText}>{notFound ? 'Πίσω' : 'Δοκίμασε ξανά'}</Text>
        </Pressable>
      </View>
    );
  }

  const { item, prices, timeline } = data;
  const best = prices[0];
  const nameOf = (id: string) => chains.find((c) => c.id === id)?.name ?? id;
  const onOffer = prices.some((p) => p.kind === 'offer');
  const own = prices.find((p) => p.chain === item.chain) ?? null;
  const ownPrice = own?.price ?? best?.price ?? null;
  // Name, then «1kg · 0,85 €/κιλό», as on the offer's page; the maker only when the name leaves it out.
  const { title, size } = packAtEnd(item.name);
  const says = (word: string) => item.name.toLocaleLowerCase('el').includes(word.toLocaleLowerCase('el'));
  const maker = item.brand && item.brand !== '-' && !says(item.brand) ? item.brand : '';
  const pack = packLine({ name: item.name, price: ownPrice ?? 0, size: prettySize(size) ?? (item.unitInfo !== '-' ? item.unitInfo : null), sticker: null, unit: ownPrice === null ? null : offerUnitPrice({ name: item.name, price: ownPrice }) }, false);
  const line = [maker, pack].filter(Boolean).join(' · ');
  const store = chains.find((c) => c.id === item.chain);
  const others = prices.filter((p) => p !== own);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={headerOptions} />
      <TasteDwell target={{ productId: item.productId, ref: `shelf:${item.chain}:${item.code}`, title: item.name, chain: item.chain }} />
      {stale ? <StaleBanner updatedAt={updatedAt} onRetry={refresh} /> : null}

      <View style={styles.imagePanel}>
        <ProductPhoto large uri={item.imageUrl} style={styles.image} emptyStyle={styles.noImage} />
      </View>

      {/* Which store, what, how much, as on the offer's page (owner 2027-01-01). Without a price
          of this store the price below names its own. */}
      {own && store ? (
        <View style={styles.store}>
          {store.logoUrl ? <ChainLogo uri={store.logoUrl} style={styles.storeLogo} /> : null}
          <Text style={styles.storeName}>{store.name}</Text>
        </View>
      ) : null}
      <Text style={styles.name} accessibilityRole="header">{title || item.name}</Text>
      {line ? <Text style={styles.size}>{line}</Text> : null}
      {ownPrice !== null ? (
        <View style={styles.priceRow}>
          {!own && prices.length > 1 ? <Text style={styles.where}>από</Text> : null}
          <Text style={[styles.price, (own ?? best).kind === 'offer' && styles.priceSale]}>{formatPrice(ownPrice)}</Text>
          {own ? null : <Text style={styles.where}>{atChain(best.chain, nameOf(best.chain))}</Text>}
        </View>
      ) : null}
      {(own ?? best)?.kind === 'offer' ? <Text style={styles.offerTag}>Σε προσφορά</Text> : null}
      {!onOffer ? <Text style={styles.note}>Δεν είναι σε προσφορά. Με το καμπανάκι σε ειδοποιούμε μόλις μπει.</Text> : null}

      <ItemActions chain={item.chain} code={item.code} name={item.name} own={own} imageUrl={item.imageUrl} productId={item.productId} />

      <View style={styles.section}>
        <Text style={styles.h2} accessibilityRole="header">{own ? 'Σε άλλα καταστήματα' : 'Τιμές'}</Text>
        {prices.length === 0 ? (
          <Text style={styles.empty}>Δεν έχουμε σημερινή τιμή για αυτό το προϊόν.</Text>
        ) : others.length === 0 ? (
          <Text style={styles.empty}>Δεν βρήκαμε το ίδιο προϊόν σε άλλο κατάστημα ακόμα</Text>
        ) : (
          <PriceRows prices={prices} self={{ chain: item.chain, code: item.code, name: item.name }} />
        )}
      </View>

      {timeline && timeline.quality !== 'none' && ownPrice != null ? (
        <View style={styles.section}>
          <Text style={styles.h2} accessibilityRole="header">Ιστορικό τιμής{own ? '' : ` · ${nameOf(item.chain)}`}</Text>
          <PriceHistory timeline={timeline} price={ownPrice} />
        </View>
      ) : null}

      <View style={styles.footLinks}>
        <ReportLink chain={item.chain} code={item.code} name={item.name} price={ownPrice} />
      </View>
    </ScrollView>
  );
}

// ♡, the bell and «Στη λίστα», as on the offer page. The line carries this store's price
// (its offer, else its regular price) so the total counts it; only without any
// price does it become a written line (round 5: «it landed with no price»).
function ItemActions({ chain, code, name, own, imageUrl, productId }: {
  chain: string; code: string; name: string; own: PricePoint | null; imageUrl: string | null; productId: string | null;
}) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { items } = useShoppingList();
  const key = name.replace(/\s+/g, ' ').trim().slice(0, 80).toLocaleLowerCase('el');
  const priced = own ? (own.kind === 'offer' && own.offerId ? own.offerId : `shelf:${chain}:${code}`) : null;
  const line = items.find((i) => (priced && i.id === priced) || (isNote(i) && i.name.toLocaleLowerCase('el') === key));
  return (
    <View style={styles.actions}>
      <KeepHeart chain={chain} code={code} name={name} productId={productId} />
      <AlertBell chain={chain} code={code} name={name} productId={productId} />
      <Pressable
        style={[styles.listBtn, line && styles.listBtnOn]}
        onPress={() => {
          tap();
          if (line) {
            showToast({ message: 'Είναι ήδη στη λίστα.', actionLabel: 'Αφαίρεση', onAction: () => void removeFromList(line.id) });
            return;
          }
          if (own && own.kind === 'offer' && own.offerId) {
            void addToList({ id: own.offerId, productId, name, title: name, chain, price: own.price, imageUrl, validUntil: new Date(Date.now() + 7 * 86400000).toISOString(), datesFromSource: false });
          } else if (own) {
            void addShelfToList({ chain, code, name, price: own.price, imageUrl, productId });
          } else {
            void addNote(name);
          }
          showToast({ message: 'Προστέθηκε στη λίστα' });
        }}
        accessibilityRole="button"
        accessibilityLabel={line ? 'Είναι ήδη στη λίστα' : 'Πρόσθεσε στη λίστα'}>
        {line ? (
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.brandText} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5l4.5 4.5L19 7.5" />
          </Svg>
        ) : null}
        <Text style={[styles.listBtnText, line && { color: C.brandText }]} numberOfLines={1}>
          Στη λίστα
        </Text>
      </Pressable>
    </View>
  );
}

// Cheapest first, like the offer page's «Σε άλλα καταστήματα». Offer rows open
// that offer; a regular price opens that store's item (when the server sends
// its code and it is not this page). The store's own name runs full width
// under the store and price, never cut (persona test r8, Ελένη).
function PriceRows({ prices: allPrices, self }: { prices: PricePoint[]; self: { chain: string; code: string; name: string } }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  // «Μόνο τα καταστήματά μου»: their stores + one cheaper store elsewhere, the
  // rest one tap away (same rule as the offer page, persona test r3).
  const { onlyMine, myChains } = useSettings();
  const [showAll, setShowAll] = useState(false);
  const { shown: prices, hidden } = scopeComparison(allPrices, onlyMine ? myChains : null, showAll);
  if (prices.length === 0) return null;
  const cheapest = prices[0].price;
  const same = sameEverywhere(allPrices);
  const mixed = allPrices.some((p) => p.kind === 'offer');
  // The size stands under the product's name; on the rows only when the packs differ, as on the offer's page.
  const sizes = allPrices.map((p) => prettySize(packAtEnd(p.name ?? self.name).size));
  const samePack = sizes.every((s) => s && s === sizes[0]);
  return (
    <View>
      {same ? <Text style={styles.sameLine}>{SAME_PRICE}</Text> : null}
      <View style={styles.list}>
      {prices.map((row, i) => {
        const chain = chains.find((c) => c.id === row.chain);
        const name = chain?.name ?? row.chain;
        const isBest = prices.length > 1 && !same && row.price - cheapest < 0.005;
        const diff = row.price - cheapest;
        const isSelf = row.chain === self.chain && (!row.code || row.code === self.code);
        const body = (
          <>
            <View style={styles.top}>
              {chain?.logoUrl ? <ChainLogo uri={chain.logoUrl} style={styles.logo} /> : <View style={styles.logo} />}
              <View style={styles.mid}>
                <Text style={styles.chain}>{name}</Text>
                {isBest ? <Text style={styles.best}>Φθηνότερα</Text> : null}
                {isSelf ? <Text style={styles.current}>Αυτό το προϊόν</Text> : null}
                {row.kind === 'offer' ? <Text style={styles.offerTag}>Σε προσφορά</Text> : mixed ? <Text style={styles.shelfTag}>Κανονική τιμή</Text> : null}
              </View>
              <View style={styles.right}>
                <Text style={styles.rowPrice}>{formatPrice(row.price)}</Text>
                {diff > 0.004 ? <Text style={styles.diff}>+{formatPrice(diff)}</Text> : null}
              </View>
            </View>
            {/* The store's own name for it, so the shopper can see it is the same
                product and size (round 5, a dietitian checking every row). */}
            {row.name && !isSelf ? <Text style={styles.rowName}>{samePack ? packAtEnd(row.name).title || row.name : row.name}</Text> : null}
          </>
        );
        const rowStyle = [styles.row, i > 0 && styles.rowLine];
        const open =
          row.kind === 'offer' && row.offerId
            ? () => router.push({ pathname: '/offer/[id]', params: { id: row.offerId as string } })
            : row.kind === 'shelf' && row.code && !(row.chain === self.chain && row.code === self.code)
              ? () => router.push({ pathname: '/item/[chain]/[code]', params: { chain: row.chain, code: row.code as string } })
              : null;
        return open ? (
          <Pressable
            key={`${row.chain}-${i}`}
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel={`${name}${row.name ? `, ${row.name}` : ''}, ${formatPrice(row.price)}, ${row.kind === 'offer' ? 'σε προσφορά' : 'κανονική τιμή'}`}
            style={({ pressed }) => [rowStyle, pressed && styles.pressed]}>
            {body}
          </Pressable>
        ) : (
          <View key={`${row.chain}-${i}`} style={rowStyle}>
            {body}
          </View>
        );
      })}
      </View>
      {hidden > 0 ? (
        <Pressable onPress={() => setShowAll(true)} accessibilityRole="button" style={styles.showAll}>
          <Text style={styles.showAllText}>{hidden === 1 ? 'Δες και 1 ακόμα κατάστημα' : `Δες και τα άλλα ${hidden} καταστήματα`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, padding: Space[6] },
    errorTitle: { ...T.text.h2, fontSize: T.title, lineHeight: T.title + 6, fontFamily: Fonts.sans700, color: C.ink, textAlign: 'center' },
    errorText: { ...T.text.body, color: C.ink2, marginTop: Space[2], textAlign: 'center' },
    primary: { marginTop: Space[5], minHeight: 52, justifyContent: 'center', backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6] },
    primaryText: { ...T.text.button, color: '#fff' },
    imagePanel: { backgroundColor: C.imageBg, borderRadius: Radius.lg, padding: Space[4], marginBottom: Space[4] },
    image: { width: '100%', aspectRatio: 1.14 },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.md },
    store: { flexDirection: 'row', alignItems: 'center', gap: Space[2] },
    storeLogo: { width: 24, height: 24, borderRadius: 4, backgroundColor: '#fff' },
    storeName: { ...T.text.bodyStrong, fontFamily: Fonts.sans600, color: C.ink2 },
    name: { fontFamily: Fonts.sans700, fontSize: Math.round(T.title * 1.22), lineHeight: Math.round(T.title * 1.22) + 6, color: C.ink, marginTop: Space[1] },
    size: { ...T.text.body, color: C.ink2, marginTop: 2 },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: Space[2], marginTop: Space[2] },
    priceSale: { color: C.accentText },
    price: { ...T.text.priceLarge, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    where: { ...T.text.body, color: C.ink2 },
    note: { ...T.text.secondary, color: C.ink3Text, marginTop: 2 },
    section: { marginTop: Space[6] },
    h2: { ...T.text.h2, color: C.ink, marginBottom: Space[3] },
    empty: { ...T.text.body, color: C.ink2 },
    sameLine: { ...T.text.bodyStrong, color: C.good, marginBottom: Space[2] },
    list: { backgroundColor: C.surface, borderRadius: Radius.lg, paddingHorizontal: Space[3] },
    showAll: { marginTop: Space[3], minHeight: 52, paddingHorizontal: Space[4], paddingVertical: Space[2], alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, borderWidth: 2, borderColor: C.brandText, backgroundColor: C.surface },
    showAllText: { ...T.text.button, color: C.brandText, textAlign: 'center' },
    row: { minHeight: 56, paddingVertical: Space[2] + 2 },
    rowLine: { borderTopWidth: 1, borderTopColor: C.line },
    pressed: { opacity: 0.85 },
    top: { flexDirection: 'row', alignItems: 'center', gap: Space[3] },
    logo: { width: 28, height: 28, borderRadius: 4, backgroundColor: '#fff' },
    mid: { flex: 1, gap: 2 },
    chain: { ...T.text.title, fontFamily: Fonts.sans700, color: C.ink },
    best: { ...T.text.badge, color: C.good },
    // Lined up with the store name (logo 28 + gap).
    rowName: { ...T.text.caption, color: C.ink3Text, marginLeft: 28 + Space[3] },
    offerTag: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.accentText },
    shelfTag: { ...T.text.secondary, color: C.ink3Text },
    current: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.brandText },
    right: { alignItems: 'flex-end' },
    rowPrice: { ...T.text.price, fontSize: Math.round(T.text.price.fontSize * 0.85), color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    diff: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.accentText },
    actions: { flexDirection: 'row', alignItems: 'center', gap: Space[2], marginTop: Space[4] },
    listBtn: {
      flex: 1, minWidth: 0, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space[2],
      borderRadius: 28, borderWidth: 2, borderColor: C.brand, backgroundColor: C.brand, paddingHorizontal: Space[3],
    },
    listBtnOn: { backgroundColor: C.surface, borderColor: C.brandText },
    listBtnText: { ...T.text.button, color: '#fff' },
    footLinks: { marginTop: Space[6], alignItems: 'center' },
  });
