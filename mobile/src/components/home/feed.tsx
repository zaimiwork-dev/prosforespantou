// Home building blocks driven by data: «Όλες →» of a section, the category
// chips and «Είδες πρόσφατα». The sections themselves are home/rail-paged.
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { FeedSection, MetaResponse } from '@/lib/api';
import { dealsLink } from '@/components/deals/deals-link';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { useRecentlyViewed, type ViewedOffer } from '@/lib/recently-viewed';
import { Radius, Space, useType, useColors, type Palette } from '@/constants/theme';
import { ProductPhoto } from '@/components/product-photo';
import { countOf, offersIn } from './count';
import { CategoryIcon } from './icons';

const GAP = Space[3];
const Separator = () => <View style={{ width: GAP }} />;

// «Όλες →» goes to the Προσφορές tab with exactly the section's parameters.
export function openSeeAll(seeAll: NonNullable<FeedSection['seeAll']>) {
  // «Δες περισσότερα» of «Τα βασικά της εβδομάδας» has its own page.
  if (seeAll.screen === 'essentials') {
    router.push('/essentials');
    return;
  }
  if (seeAll.screen === 'for-you') {
    router.push('/for-you');
    return;
  }
  // «Τα πιο δημοφιλή» → «Όλες» (owner 2026-12-16).
  if (seeAll.screen === 'popular') {
    router.push('/popular');
    return;
  }
  const params: Parameters<typeof dealsLink>[0] = {};
  if (seeAll.chain) params.chain = seeAll.chain;
  if (seeAll.category) params.category = seeAll.category;
  if (seeAll.sort) params.sort = seeAll.sort;
  router.navigate(dealsLink(params));
}

/** `stores`: count (and show) only what these stores have today. */
export function CategoryChips({ categories, stores }: { categories: MetaResponse['categories']; stores?: string[] }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  const rows = useMemo(() => categories.map((c) => ({ ...c, offers: offersIn(c, stores) })).filter((c) => c.offers > 0), [categories, stores]);
  if (rows.length === 0) return null;
  return (
    <FlatList
      horizontal
      data={rows}
      keyExtractor={(c) => c.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: Space[4], gap: Space[2] }}
      // The whole catalogue (owner 2026-12-11), first among the aisles.
      ListHeaderComponent={
        <Pressable onPress={() => router.push('/browse')} accessibilityRole="button" accessibilityLabel="Όλα τα προϊόντα, ανά κατηγορία" style={({ pressed }) => [s.chip, { backgroundColor: C.brand, borderColor: C.brand }, pressed && { opacity: 0.7 }]}>
          <Text style={[T.text.chip, { color: '#fff' }]}>Όλα τα προϊόντα</Text>
        </Pressable>
      }
      renderItem={({ item: c }) => (
        <Pressable
          onPress={() => router.navigate(dealsLink({ category: c.id }))}
          accessibilityRole="button"
          accessibilityLabel={`${c.full}, ${countOf(c.offers, 'προσφορά', 'προσφορές')}`}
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
        <ProductPhoto uri={item.imageUrl} style={{ width: '100%', height: '100%' }} emptyStyle={{ backgroundColor: C.bgSoft }} />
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
  title: { color: C.ink },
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
