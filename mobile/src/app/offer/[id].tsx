// Product page — the website's product sheet (OfferDetails + PriceComparison +
// PriceHistory) from GET /api/v1/offers/:id, laid out per DESIGN.md «Product
// page». The server answers for ended offers too (shared links, saved lists)
// with active:false, so an old price is never shown as if it were current.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Path } from 'react-native-svg';
import { expiryInfo, formatFullDate, isEnded } from '@shared/expiry-label';
import { conditionHelp, noteLeft } from '@shared/sticker';
import { api, ApiError, type OfferResponse } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useApi } from '@/lib/use-api';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { addToList, amountOf, changeQuantity, isByKilo, useShoppingList } from '@/lib/shopping-list';
import { AlertBell, KeepHeart } from '@/components/watch-sheet';
import { ReportLink } from '@/components/report-sheet';
import { ShareOfferButton } from '@/components/share-offer';
import { recordView } from '@/lib/recently-viewed';
import { TasteDwell } from '@/components/taste-dwell';
import { tap } from '@/lib/haptics';
import { showToast } from '@/components/ui/toast';
import { OfferSkeleton } from '@/components/offer/offer-skeleton';
import { StaleBanner } from '@/components/ui/stale-banner';
import { badgeOf, DealCardView } from '@/components/deal-card';
import { dealsApart } from '@/lib/tell-apart';
import { ChainLogo, ProductPhoto } from '@/components/product-photo';
import { ComparisonSection } from '@/components/offer/comparison-section';
import { holdsLine, packLine } from '@/components/offer/page-words';
import { usualPriceOf } from '@/components/deal-card-model';
import { useSettings } from '@/lib/settings';
import { PriceHistory } from '@/components/offer/price-history-chart';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';

export default function OfferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  // A 404 is an answer («no such offer»), not a connection problem: remember
  // which id it was for, so the error view can say so and not offer a retry.
  const [missingId, setMissingId] = useState<string | null>(null);
  const { data, error, refresh, stale, updatedAt } = useApi<OfferResponse>(`offer:${id}`, (signal) =>
    api.offer(id, signal).catch((e) => {
      if (e instanceof ApiError && e.status === 404) setMissingId(id);
      throw e;
    }),
  );
  const chainName = data ? chains.find((c) => c.id === data.offer.chain)?.name : undefined;
  // The top bar names the page, not the store: «ΑΒ Βασιλόπουλος» up there read
  // as a store page to a tester (persona round 6). The store is in the price label.
  const headerOptions = {
    title: 'Προσφορά',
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
    const notFound = missingId === id;
    return (
      <View style={styles.center}>
        <Stack.Screen options={headerOptions} />
        <Text style={styles.errorTitle}>{notFound ? 'Η προσφορά δεν βρέθηκε' : 'Δεν φορτώθηκε η προσφορά'}</Text>
        {notFound ? null : <Text style={styles.errorText}>Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>}
        {notFound ? (
          <Pressable
            style={styles.primary}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityRole="button">
            <Text style={styles.primaryText}>Πίσω</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.primary} onPress={refresh} accessibilityRole="button">
            <Text style={styles.primaryText}>Δοκίμασε ξανά</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          ...headerOptions,
          headerRight: () => (
            <ShareOfferButton
              id={data.offer.id}
              name={data.offer.title || data.offer.name}
              price={data.offer.price}
              chain={data.offer.chain}
              chainName={chainName}
            />
          ),
        }}
      />
      <OfferContent data={data} banner={stale ? <StaleBanner updatedAt={updatedAt} onRetry={refresh} /> : null} />
    </>
  );
}

function OfferContent({ data, banner }: { data: OfferResponse; banner: ReactNode }) {
  const { offer, comparison, timeline, similar: allSimilar } = data;
  const { onlyMine, myChains } = useSettings();
  // «Μόνο τα καταστήματά μου»: similar offers from their stores only (r3).
  const similar = onlyMine && myChains.length > 0 ? allSimilar.filter((d) => d.chain != null && myChains.includes(d.chain)) : allSimilar;
  const apart = useMemo(() => dealsApart(allSimilar), [allSimilar]);
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const chain = chains.find((c) => c.id === offer.chain);
  const exp = useMemo(
    () =>
      expiryInfo({
        validFrom: offer.validFrom,
        validUntil: offer.validUntil,
        updatedAt: offer.updatedAt,
        datesFromSource: offer.datesFromSource,
      }),
    [offer.validFrom, offer.validUntil, offer.updatedAt, offer.datesFromSource],
  );
  // Also by the date itself: without a connection the page comes from the phone's
  // memory, and yesterday's offer still said active.
  const muted = isEnded({ isActive: offer.active, validUntil: offer.validUntil });
  const holds = holdsLine(exp, muted);
  const struck = offer.originalPrice != null;
  const help = muted ? null : conditionHelp(offer.condition);
  const pack = packLine(offer, help !== null);
  const usual = usualPriceOf(offer);
  const badge = badgeOf(offer);
  const note = noteLeft(offer.description, badge);
  const updated = formatFullDate(offer.updatedAt);

  // Once per loaded offer, not per focus.
  useEffect(() => {
    recordView(offer);
  }, [offer]);

  const openLeaflet = () => {
    track('leaflet_click', { discountId: offer.id, supermarket: offer.chain ?? undefined });
    WebBrowser.openBrowserAsync(offer.leafletUrl as string);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <TasteDwell target={{ offerId: offer.id, productId: offer.productId, title: offer.title || offer.name, category: offer.category, chain: offer.chain }} />
      {banner}
      {muted ? (
        <View style={styles.ended} accessibilityRole="alert">
          <Text style={styles.endedText}>Η προσφορά έχει λήξει</Text>
        </View>
      ) : null}

      <View style={styles.imagePanel}>
        <ProductPhoto large uri={offer.imageUrl} style={styles.image} emptyStyle={styles.noImage} />
        {badge ? (
          <View style={styles.badge}>
            <Text style={[styles.badgeText, offer.percent ? styles.badgeBig : null]}>{badge}</Text>
          </View>
        ) : null}
      </View>

      {/* Which store, what, how much: three lines, nothing in capitals (owner 2027-01-01). */}
      {chain ? (
        <View style={styles.store}>
          {chain.logoUrl ? <ChainLogo uri={chain.logoUrl} style={styles.storeLogo} /> : null}
          <Text style={styles.storeName}>{chain.name}</Text>
        </View>
      ) : null}
      <Text style={styles.name} accessibilityRole="header">{offer.title || offer.name}</Text>
      {pack ? <Text style={styles.size}>{pack}</Text> : null}
      <View style={styles.priceRow}>
        <Text style={[styles.price, struck && !muted && styles.priceSale, muted && styles.priceMuted]}>
          {formatPrice(offer.price)}
        </Text>
        {struck ? <Text style={styles.was}>{formatPrice(offer.originalPrice!)}</Text> : null}
      </View>
      {offer.points ? (
        <Text style={styles.baseline}>Πόντοι με την κάρτα, η τιμή δεν αλλάζει.</Text>
      ) : null}
      {note ? <Text style={styles.baseline}>{note}</Text> : null}
      {help ? <Text style={styles.baseline}>{help}</Text> : null}
      {offer.atUsual && !muted ? (
        <Text style={styles.baseline}>Είναι η συνηθισμένη του τιμή.</Text>
      ) : null}
      {usual !== null ? (
        <Text style={styles.baseline}>κανονικά {formatPrice(usual)}</Text>
      ) : null}

      {holds ? <Text style={[styles.holds, exp.urgent && styles.holdsUrgent, exp.upcoming && styles.holdsLater]}>{holds}</Text> : null}

      <ListActions offer={offer} />

      {updated ? <Text style={styles.fresh}>Ενημερώθηκε {updated}</Text> : null}

      <View style={styles.section}>
        <Text style={styles.h2} accessibilityRole="header">Σε άλλα καταστήματα</Text>
        <ComparisonSection current={offer} comparison={comparison} ended={muted} />
      </View>

      {timeline && timeline.quality !== 'none' ? (
        <View style={styles.section}>
          <Text style={styles.h2} accessibilityRole="header">Ιστορικό τιμής</Text>
          <PriceHistory timeline={timeline} price={offer.price} />
        </View>
      ) : null}

      {similar.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.h2} accessibilityRole="header">Παρόμοιες προσφορές</Text>
          <FlatList
            horizontal
            data={similar}
            keyExtractor={(d) => d.id}
            renderItem={({ item, index }) => <DealCardView deal={item} width={170} position={index} apart={apart.get(item.id)} />}
            ItemSeparatorComponent={() => <View style={{ width: Space[3] }} />}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: Space[4] }}
            style={{ marginHorizontal: -Space[4] }}
          />
        </View>
      ) : null}

      {/* Secondary actions as small links at the end (owner 2026-12-03: «too
          many options to push»); sharing stays in the top bar. */}
      <View style={styles.footLinks}>
        {offer.leafletUrl ? (
          <Pressable
            style={styles.footLink}
            onPress={openLeaflet}
            accessibilityRole="link"
            accessibilityLabel={`Δες το φυλλάδιο του ${chain?.name ?? 'καταστήματος'}`}>
            <Text style={styles.footLinkText}>Δες το φυλλάδιο</Text>
          </Pressable>
        ) : null}
        <ReportLink offerId={offer.id} name={offer.title || offer.name} price={offer.price} />
      </View>
    </ScrollView>
  );
}

// ♡ keeps it for later, the bell tells when it gets cheaper (owner 2027-01-02),
// and «Στη λίστα». Each further tap on «Στη λίστα» adds one more; the amount
// is changed on the Λίστα tab.
function ListActions({ offer }: { offer: OfferResponse['offer'] }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { items } = useShoppingList();
  const onList = items.some((i) => i.id === offer.id);
  const target = { offerId: offer.id, chain: offer.chain, code: offer.itemCode ?? null, name: offer.title || offer.name, productId: offer.productId, category: offer.category };
  return (
    <View style={styles.actions}>
      <KeepHeart {...target} />
      <AlertBell {...target} />
      <Pressable
        style={[styles.listBtn, onList && styles.listBtnOn]}
        onPress={() => {
          tap();
          const have = items.find((i) => i.id === offer.id);
          void addToList(offer, 1);
          showToast({
            message: have ? `Στη λίστα: ${amountOf(have.quantity + 1, isByKilo(have))}` : 'Προστέθηκε στη λίστα',
            actionLabel: 'Αναίρεση',
            onAction: () => void changeQuantity(offer.id, -1),
          });
        }}
        accessibilityRole="button"
        accessibilityLabel={onList ? 'Στη λίστα. Πάτησε για να προσθέσεις ακόμα' : 'Πρόσθεσε στη λίστα'}>
        {onList ? (
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.brandText} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5l4.5 4.5L19 7.5" />
          </Svg>
        ) : null}
        <Text style={[styles.listBtnText, onList && { color: C.brandText }]} numberOfLines={1}>
          Στη λίστα
        </Text>
      </Pressable>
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
    primary: {
      marginTop: Space[5],
      minHeight: 52,
      justifyContent: 'center',
      backgroundColor: C.brand,
      borderRadius: Radius.pill,
      paddingHorizontal: Space[6],
    },
    primaryText: { ...T.text.button, color: '#fff' },
    ended: { backgroundColor: C.discountBg, borderRadius: Radius.md, padding: Space[3], marginBottom: Space[3] },
    endedText: { ...T.text.bodyStrong, color: C.accentText, textAlign: 'center' },
    imagePanel: {
      backgroundColor: C.imageBg,
      borderRadius: Radius.lg,
      padding: Space[4],
      marginBottom: Space[4],
    },
    image: { width: '100%', aspectRatio: 1.14 },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.md },
    store: { flexDirection: 'row', alignItems: 'center', gap: Space[2] },
    storeLogo: { width: 24, height: 24, borderRadius: 4, backgroundColor: '#fff' },
    storeName: { ...T.text.bodyStrong, fontFamily: Fonts.sans600, color: C.ink2 },
    holds: { ...T.text.body, color: C.ink2, marginTop: Space[1] },
    holdsUrgent: { color: C.accentText, fontFamily: Fonts.sans700 },
    holdsLater: { color: C.brandText, fontFamily: Fonts.sans700 },
    badgeBig: { fontSize: Math.round(T.text.badge.fontSize * 1.5), lineHeight: Math.round(T.text.badge.fontSize * 1.9) },
    badge: { position: 'absolute', top: Space[3], right: Space[3], backgroundColor: C.accent, borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
    badgeText: { ...T.text.badge, color: '#fff' },
    name: { fontFamily: Fonts.sans700, fontSize: Math.round(T.title * 1.22), lineHeight: Math.round(T.title * 1.22) + 6, color: C.ink, marginTop: Space[1] },
    size: { ...T.text.body, color: C.ink2, marginTop: 2 },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: Space[3], marginTop: Space[2] },
    price: { ...T.text.priceLarge, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    priceSale: { color: C.accentText },
    // Ended offer: muted but still readable (3.5:1; large text needs 3:1). ink4 was 2.0:1.
    priceMuted: { color: C.ink3 },
    was: { ...T.text.title, color: C.ink3Text, textDecorationLine: 'line-through' },
    baseline: { ...T.text.secondary, color: C.ink3Text, marginTop: 2 },
    actions: { flexDirection: 'row', alignItems: 'center', gap: Space[2], marginTop: Space[4] },
    listBtn: {
      flex: 1,
      minWidth: 0,
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Space[2],
      borderRadius: 28,
      borderWidth: 2,
      borderColor: C.brand,
      backgroundColor: C.brand,
      paddingHorizontal: Space[3],
    },
    listBtnOn: { backgroundColor: C.surface, borderColor: C.brandText },
    listBtnText: { ...T.text.button, color: '#fff' },
    fresh: { ...T.text.caption, color: C.ink3Text, textAlign: 'center', marginTop: Space[3] },
    footLinks: { marginTop: Space[6], alignItems: 'center', gap: Space[1] },
    footLink: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[3] },
    footLinkText: { ...T.text.bodyStrong, color: C.brandText, textDecorationLine: 'underline' },
    section: { marginTop: Space[6] },
    h2: { ...T.text.h2, color: C.ink, marginBottom: Space[3] },
  });
