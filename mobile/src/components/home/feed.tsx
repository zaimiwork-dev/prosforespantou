// Home v2 building blocks that are driven by data: one rail per feed section,
// the category chips and «Είδες πρόσφατα». Nothing here knows a section id.
import { memo, useEffect, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { DealCard, FeedSection, MetaResponse } from '@/lib/api';
import { DealCardView } from '@/components/deal-card';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { dedupeCards } from '@/lib/lists';
import { noteInterest } from '@/lib/interest';
import { RAIL_FIRST, noteRailShown } from '@/lib/for-you';
import { useImpressionTracker } from '@/lib/impressions';
import { useRecentlyViewed, type ViewedOffer } from '@/lib/recently-viewed';
import { Radius, Space, useType, useColors, type Palette } from '@/constants/theme';
import { ArrowRightIcon, CategoryIcon } from './icons';

const GAP = Space[3];
const Separator = () => <View style={{ width: GAP }} />;

// «Όλες →» goes to the Προσφορές tab with exactly the section's parameters.
function openSeeAll(seeAll: NonNullable<FeedSection['seeAll']>) {
  // «Δες περισσότερα» of «Τα βασικά της εβδομάδας» has its own page.
  if (seeAll.screen === 'essentials') {
    router.push('/essentials');
    return;
  }
  if (seeAll.screen === 'for-you') {
    router.push('/for-you');
    return;
  }
  const params: Record<string, string> = {};
  if (seeAll.chain) params.chain = seeAll.chain;
  if (seeAll.category) params.category = seeAll.category;
  if (seeAll.sort) params.sort = seeAll.sort;
  router.navigate({ pathname: '/deals', params });
}

// One component instance per rail = one useImpressionTracker call, so the
// FlatList always receives the same handlers (it throws otherwise).
export const FeedRail = memo(function FeedRail({ section, width }: { section: FeedSection; width: number }) {
  const T = useType();
  const C = T.c;
  const s = useS();
  const tracker = useImpressionTracker('home:' + section.id);
  const deals = useMemo(() => dedupeCards(section.deals), [section.deals]);
  // «Για σένα» is built on the phone: count the offers it really showed (first
  // cards) once per app day, and tag its taps (lib/for-you).
  const forYou = section.id === 'for-you';
  const shownKey = forYou ? deals.slice(0, RAIL_FIRST).map((d) => d.id).join(',') : '';
  useEffect(() => {
    if (shownKey) noteRailShown(shownKey.split(','));
  }, [shownKey]);
  if (deals.length === 0) return null;
  return (
    <View style={s.rail} testID={`rail-${section.id}`}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={[T.text.h2, s.title]} accessibilityRole="header">
            {section.title}
          </Text>
          {section.subtitle ? <Text style={[T.text.body, s.subtitle]}>{section.subtitle}</Text> : null}
        </View>
        {section.seeAll ? (
          <Pressable
            onPress={() => openSeeAll(section.seeAll!)}
            accessibilityRole="button"
            accessibilityLabel={`${section.seeAll.screen ? 'Δες περισσότερα' : 'Δες όλες'}: ${section.title}`}
            hitSlop={8}
            style={s.seeAll}>
            <Text style={[T.text.bodyStrong, { color: C.brandText }]}>
              {section.seeAll.screen ? 'Δες περισσότερα' : 'Όλες'}
            </Text>
            <ArrowRightIcon size={16} color={C.brandText} />
          </Pressable>
        ) : null}
      </View>
      <FlatList
        horizontal
        data={deals}
        keyExtractor={cardKey}
        renderItem={({ item, index }) => <DealCardView deal={item} width={width} position={index} source={forYou ? 'for_you' : undefined} />}
        getItemLayout={(_, index) => ({ length: width, offset: Space[4] + index * (width + GAP), index })}
        ItemSeparatorComponent={Separator}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Space[4] }}
        {...tracker}
      />
    </View>
  );
});

const cardKey = (d: DealCard) => d.id;

export function CategoryChips({ categories }: { categories: MetaResponse['categories'] }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  const rows = useMemo(() => categories.filter((c) => c.offers > 0), [categories]);
  if (rows.length === 0) return null;
  return (
    <FlatList
      horizontal
      data={rows}
      keyExtractor={(c) => c.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: Space[4], gap: Space[2] }}
      renderItem={({ item: c }) => (
        <Pressable
          onPress={() => {
            noteInterest('filter', { category: c.id });
            router.navigate({ pathname: '/deals', params: { category: c.id } });
          }}
          accessibilityRole="button"
          accessibilityLabel={`${c.full}, ${c.offers} προσφορές`}
          style={({ pressed }) => [s.chip, pressed && { opacity: 0.7 }]}>
          <CategoryIcon id={c.id} size={22} color={C.brandText} />
          <Text style={[T.text.chip, { color: C.ink }]}>{c.label}</Text>
        </Pressable>
      )}
    />
  );
}

const RECENT_MAX = 8;

export function RecentRail() {
  const s = useS();
  const T = useType();
  const { items: all } = useRecentlyViewed();
  // A short row, not a second home (owner 2026-12-10).
  const items = all.slice(0, RECENT_MAX);
  if (items.length === 0) return null;
  return (
    <View style={s.rail} testID="rail-recent">
      <Text style={[T.text.title, s.title, { paddingHorizontal: Space[4], marginBottom: Space[2], fontFamily: T.text.bodyStrong.fontFamily }]} accessibilityRole="header">
        Είδες πρόσφατα
      </Text>
      <FlatList
        horizontal
        data={items}
        keyExtractor={viewedKey}
        renderItem={({ item }) => <RecentCard item={item} />}
        ItemSeparatorComponent={Separator}
        initialNumToRender={4}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Space[4] }}
      />
    </View>
  );
}

const viewedKey = (v: ViewedOffer) => v.id;

function RecentCard({ item }: { item: ViewedOffer }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  const chains = useChains();
  const color = chains.find((c) => c.id === item.chain)?.color ?? C.ink3Text;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/offer/[id]', params: { id: item.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${formatPrice(item.price)}`}
      style={({ pressed }) => [s.recent, pressed && { opacity: 0.7 }]}>
      <View style={s.thumb}>
        {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[T.text.secondary, { color: C.ink }]} numberOfLines={3}>
          {item.name}
        </Text>
        <View style={s.priceRow}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <Text style={[T.text.bodyStrong, { color: C.ink }]}>{formatPrice(item.price)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const makeS = (C: Palette) => StyleSheet.create({
  rail: { marginTop: Space[6] },
  head: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: Space[3], gap: Space[2], paddingHorizontal: Space[4] },
  title: { color: C.ink },
  subtitle: { color: C.ink3Text, marginTop: 2 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingLeft: Space[2] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[2],
    minHeight: 48,
    paddingHorizontal: Space[4],
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: Radius.pill,
  },
  recent: {
    width: 250,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[3],
    padding: Space[2],
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: Radius.md,
  },
  thumb: { width: 60, height: 60, borderRadius: Radius.sm, backgroundColor: C.imageBg, overflow: 'hidden' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: Space[2] },
  dot: { width: 10, height: 10, borderRadius: 5 },
});

// Rebuilt when the palette changes (light/dark).
function useS() {
  const C = useColors();
  return useMemo(() => makeS(C), [C]);
}
