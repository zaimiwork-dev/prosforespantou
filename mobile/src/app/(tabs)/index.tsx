// Αρχική — a discovery feed. The server (GET /api/v1/feed?v=2) decides which
// sections exist, their titles and order; this screen draws them in the order
// received, plus «Για σένα» from the phone's own taste (lib/for-you): 4th for a
// new shopper, first once the server says it knows them (owner 2026-12-15).
// Every section is two rows of whole small cards, swiped a page at a time —
// three across, two with «Μεγάλα γράμματα». One vertical, virtualised list
// whose rows are sections, so those far below the fold are not mounted until
// the shopper scrolls near them.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View, FlatList, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, type DealCard, type FeedSection } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useMeta } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { useShoppingList } from '@/lib/shopping-list';
import { TOP_AFTER, forYouSection, hiddenKey, insertForYou, shownIds, useForYou, useHiddenForYou, withoutRepeats } from '@/lib/for-you';
import { shouldShowAskCard } from '@/lib/ask-card';
import { AskCard } from '@/components/ask-card';
import { formatCount, storesWithOffers } from '@/components/home/count';
import { StaleBanner } from '@/components/ui/stale-banner';
import { PagedRailSkeleton } from '@/components/ui/skeleton';
import { Radius, Space, useType, useColors, type Palette } from '@/constants/theme';
import { CategoryChips, RecentRail } from '@/components/home/feed';
import { RailPaged, gapFor, pagedCardWidth } from '@/components/home/rail-paged';
import { DealCardCompact } from '@/components/deal-card-compact';
import { ForYouCard } from '@/components/home/for-you-card';
import { ArrowRightIcon } from '@/components/home/icons';
import { ChainStrip, HomeError, HomeHeader, HomeHero, PromoBanner, SearchPill } from '@/components/home/sections';
import { BrowseEntry } from '@/components/browse-entry';

type Row =
  | { key: string; type: 'search' }
  | { key: string; type: 'chips' }
  | { key: string; type: 'browse' }
  | { key: string; type: 'chains' }
  | { key: string; type: 'recent' }
  | { key: string; type: 'section'; section: FeedSection }
  | { key: string; type: 'ask' }
  | { key: string; type: 'banner' }
  | { key: string; type: 'footer' }
  | { key: string; type: 'skeleton' };

const BANNER_AFTER = 5;
const RECENT_AFTER = 2;

export default function HomeScreen() {
  const styles = useStyles();
  const C = useColors();
  const { width } = useWindowDimensions();
  const { meta, error: metaError, retry: retryMeta } = useMeta();
  const { items } = useShoppingList();
  const { myChains, onlyMine, consent, firstSeenAt, askedAt, declinedAt, textSize } = useSettings();
  // Three small cards across (owner 12-15); «Μεγάλα γράμματα» would not fit three.
  const cols = textSize === 'large' ? 2 : 3;
  // «Help us» card: fixed at mount so the rows do not reshuffle mid-scroll.
  const [now] = useState(Date.now);
  const showAsk = shouldShowAskCard({ consent, firstSeenAt, askedAt, declinedAt }, now);
  // «Μόνο τα καταστήματά μου»: every rail keeps only their stores (server).
  const only = onlyMine && myChains.length > 0;
  // The key carries the lists and the switch so any change refetches.
  const key = `feed:${myChains.join(',')}|${only ? 'only' : 'all'}`;
  // fallbackKey: until this key's feed arrives, the last feed this phone had
  // (other stores) is shown, never an empty screen (persona r8).
  const feed = useApi(key, (signal) => api.feed({ chains: myChains, only }, signal), { fallbackKey: 'feed:last' });
  const { refresh } = feed;
  const data = feed.data;
  // «Για σένα»: from this phone's own taste, asked for once the feed is here so
  // it never repeats what the headline rows already show (lib/for-you).
  const shown = useMemo(() => (data ? shownIds(data.sections) : undefined), [data]);
  const forYou = useForYou({ shown, ready: !!data && !feed.placeholder });
  const { refresh: refreshForYou } = forYou;
  const hidden = useHiddenForYou();

  const onRefresh = useCallback(() => {
    refresh();
    refreshForYou();
    if (metaError) retryMeta();
  }, [refresh, refreshForYou, metaError, retryMeta]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [{ key: 'search', type: 'search' }];
    if (meta) {
      out.push({ key: 'chips', type: 'chips' }, { key: 'chains', type: 'chains' });
    }
    // The whole catalogue by category (owner 2026-12-11), right under the stores.
    out.push({ key: 'browse', type: 'browse' });
    if (!data) {
      out.push({ key: 'recent', type: 'recent' }, { key: 'skeleton', type: 'skeleton' });
      return out;
    }
    const sections = withoutRepeats(
      insertForYou(data.sections.filter((x) => x.deals.length > 0), forYouSection(forYou.deals), forYou.personal >= TOP_AFTER),
    );
    sections.forEach((section, i) => {
      out.push({ key: 'section:' + section.id, type: 'section', section });
      // One-time ask, after the first rail.
      if (i === 0 && showAsk) out.push({ key: 'ask', type: 'ask' });
      // One small «Είδες πρόσφατα» row after the two headline rails (owner
      // 2026-12-10: the hottest products first, recently seen kept small).
      if (i === RECENT_AFTER - 1) out.push({ key: 'recent', type: 'recent' });
      if (i === BANNER_AFTER - 1) out.push({ key: 'banner', type: 'banner' });
    });
    if (sections.length < RECENT_AFTER) out.push({ key: 'recent', type: 'recent' });
    if (sections.length < BANNER_AFTER) out.push({ key: 'banner', type: 'banner' });
    out.push({ key: 'footer', type: 'footer' });
    return out;
  }, [data, meta, showAsk, forYou.deals, forYou.personal]);

  // Every section uses the small card; «Για σένα» adds only a quiet «×».
  const plainCard = useCallback(
    (deal: DealCard, index: number, w: number, apart?: readonly number[]) => <DealCardCompact deal={deal} width={w} position={index} apart={apart} />,
    [],
  );
  const forYouCard = useCallback(
    (deal: DealCard, index: number, w: number, apart?: readonly number[]) => <ForYouCard deal={deal} width={w} position={index} hidden={hidden.has(hiddenKey(deal))} apart={apart} />,
    [hidden],
  );
  const skeletonWidth = pagedCardWidth(width, cols);
  // Lines in the list, as the Λίστα tab badge counts them (a tester saw 4 here
  // and 1 on the tab for one item ×4, 2026-12-02).
  const listCount = items.length;

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      switch (item.type) {
        case 'search':
          return (
            <View style={styles.sticky}>
              <SearchPill />
            </View>
          );
        case 'chips':
          return meta ? (
            <View style={{ marginTop: Space[2] }}>
              <CategoryChips categories={meta.categories} stores={only ? myChains : undefined} />
            </View>
          ) : null;
        case 'chains':
          return meta ? (
            <View style={{ marginTop: Space[4], paddingHorizontal: Space[4] }}>
              <ChainStrip chains={only ? meta.chains.filter((c) => myChains.includes(c.id)) : meta.chains} />
            </View>
          ) : null;
        case 'browse':
          return (
            <View style={{ marginTop: Space[4], paddingHorizontal: Space[4] }}>
              <BrowseEntry />
            </View>
          );
        case 'recent':
          return <RecentRail />;
        case 'section':
          return (
            <RailPaged
              section={item.section}
              cols={cols}
              screenWidth={width}
              renderCard={item.section.id === 'for-you' ? forYouCard : plainCard}
            />
          );
        case 'ask':
          return (
            <View style={{ marginTop: Space[6], paddingHorizontal: Space[4] }}>
              <AskCard />
            </View>
          );
        case 'banner':
          return (
            <View style={{ marginTop: Space[6], paddingHorizontal: Space[4] }}>
              <PromoBanner total={data?.total ?? 0} />
            </View>
          );
        case 'footer':
          return <SeeAllButton total={data?.total ?? 0} />;
        case 'skeleton':
          return (
            <View style={{ gap: Space[6], marginTop: Space[6] }}>
              <PagedRailSkeleton cols={cols} cardWidth={skeletonWidth} gap={gapFor(cols)} />
              <PagedRailSkeleton cols={cols} cardWidth={skeletonWidth} gap={gapFor(cols)} />
            </View>
          );
      }
    },
    [meta, only, myChains, cols, width, skeletonWidth, forYouCard, plainCard, data?.total, styles],
  );

  // Nothing to show and nothing cached: the only full-screen failure.
  if (!data && feed.error) {
    return (
      <SafeAreaView style={styles.screen}>
        <HomeError onRetry={refresh} />
      </SafeAreaView>
    );
  }

  const header = (
    <View style={{ paddingHorizontal: Space[4] }}>
      {feed.stale ? <StaleBanner updatedAt={feed.updatedAt} onRetry={refresh} /> : null}
      <HomeHeader listCount={listCount} />
      {/* «Μόνο τα καταστήματά μου»: their count, not «9 αλυσίδες» (round 2). */}
      {/* Until their feed is here no number: every store's 20.195 stood beside «2 αλυσίδες» (r9). */}
      <HomeHero total={(feed.placeholder ? null : data?.total) ?? (only ? null : meta?.total ?? null)} chainCount={storesWithOffers(meta?.chains ?? [], only ? myChains : null)} />
      {metaError ? <MetaFallback onRetry={retryMeta} /> : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={rows}
        keyExtractor={rowKey}
        renderItem={renderItem}
        ListHeaderComponent={header}
        // ScrollView children: 0 = ListHeaderComponent, 1 = the search row (checked on web).
        stickyHeaderIndices={STICKY}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={5}
        contentContainerStyle={{ paddingBottom: Space[7] * 2 }}
        refreshControl={<RefreshControl refreshing={feed.refreshing} onRefresh={onRefresh} tintColor={C.brandText} />}
      />
    </SafeAreaView>
  );
}

const STICKY = [1];
const rowKey = (r: Row) => r.key;

function SeeAllButton({ total }: { total: number }) {
  const styles = useStyles();
  const T = useType();
  return (
    <View style={{ marginTop: Space[6], paddingHorizontal: Space[4] }}>
      <Pressable
        onPress={() => router.navigate('/deals')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.seeAllBtn, pressed && { opacity: 0.85 }]}>
        <Text style={[T.text.button, { color: '#fff' }]}>Δες όλες τις {formatCount(total)} προσφορές</Text>
        <ArrowRightIcon size={18} color="#fff" />
      </Pressable>
    </View>
  );
}

// /meta failed but the feed loaded: the page still works, only the category
// chips and chain strip are missing — say so in one row.
function MetaFallback({ onRetry }: { onRetry: () => void }) {
  const styles = useStyles();
  const T = useType();
  const C = T.c;
  return (
    <View style={styles.fallback}>
      <Text style={[T.text.caption, { flexShrink: 1, color: C.ink2 }]}>Δεν φορτώθηκαν τα καταστήματα</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" style={styles.fallbackBtn}>
        <Text style={[T.text.caption, { color: C.brandText, textDecorationLine: 'underline' }]}>Δοκίμασε ξανά</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (C: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  sticky: { backgroundColor: C.bg, paddingHorizontal: Space[4], paddingTop: Space[3], paddingBottom: Space[2] },
  seeAllBtn: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space[2],
    backgroundColor: C.brand,
    borderRadius: Radius.pill,
    paddingHorizontal: Space[5],
  },
  fallback: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: Space[3],
    minHeight: 44,
    paddingHorizontal: Space[3],
    marginTop: Space[3],
    backgroundColor: C.bgSoft,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: C.line,
  },
  fallbackBtn: { minHeight: 48, justifyContent: 'center' },
});

// Rebuilt when the palette changes (light/dark).
function useStyles() {
  const C = useColors();
  return useMemo(() => makeStyles(C), [C]);
}
