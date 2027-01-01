// A home section as TWO rows of whole cards (owner 2026-12-15: «we need 2 rows of
// each section … 2.5 [cards], the other one is not showing, so it doesn't look
// that good»). Swiping moves a whole page: never a half card at the edge. Dots
// under the rows say there is more to the right.
import { Fragment, memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DealCard, FeedSection } from '@/lib/api';
import { dedupeCards } from '@/lib/lists';
import { usePagedImpressionTracker } from '@/lib/impressions';
import { noteRailShown } from '@/lib/for-you';
import { dealsApart } from '@/lib/tell-apart';
import { Fonts, Space, useType, type TypeScale } from '@/constants/theme';
import { openSeeAll } from './feed';
import { ArrowRightIcon } from './icons';

const ROWS = 2;
// Three across keeps an 8 dp gutter: every dp goes to the card's text, so a long
// brand («ΠΑΠΑΓΑΛΟΣ») fits on a 360 dp phone instead of breaking mid-word.
export const gapFor = (cols: number) => (cols >= 3 ? Space[2] : Space[3]);

/** Width of one card when `cols` whole cards fill the screen. */
export const pagedCardWidth = (screenWidth: number, cols: number) =>
  Math.floor((screenWidth - Space[4] * 2 - gapFor(cols) * (cols - 1)) / cols);

export const RailPaged = memo(function RailPaged({
  section,
  cols,
  screenWidth,
  renderCard,
}: {
  section: FeedSection;
  cols: number;
  screenWidth: number;
  renderCard: (deal: DealCard, index: number, width: number, apart?: readonly number[]) => ReactNode;
}) {
  const T = useType();
  const C = T.c;
  const s = useMemo(() => makeStyles(T), [T]);
  const deals = useMemo(() => dedupeCards(section.deals), [section.deals]);
  const apart = useMemo(() => dealsApart(deals), [deals]);
  const per = cols * ROWS;
  const pages = useMemo(() => {
    const out: DealCard[][] = [];
    for (let i = 0; i < deals.length; i += per) out.push(deals.slice(i, i + per));
    return out;
  }, [deals, per]);
  const cardW = pagedCardWidth(screenWidth, cols);
  const gap = gapFor(cols);
  const [page, setPage] = useState(0);
  // «Για σένα» remembers what its first page really showed (lib/for-you skip).
  const forYou = section.id === 'for-you';
  const onPage = useCallback(
    (cards: DealCard[], index: number) => {
      if (forYou && index === 0) noteRailShown(cards.map((d) => d.id));
    },
    [forYou],
  );
  const tracker = usePagedImpressionTracker('home:' + section.id, per, onPage);
  if (deals.length === 0) return null;

  return (
    <View style={s.section} testID={`rail-${section.id}`}>
      <View style={s.head}>
        {/* Never cut: a long name wraps to a second line instead. */}
        <Text style={s.title} accessibilityRole="header" numberOfLines={2}>
          {section.title}
        </Text>
        {section.seeAll ? (
          <Pressable
            onPress={() => openSeeAll(section.seeAll!)}
            accessibilityRole="button"
            accessibilityLabel={`Όλες: ${section.title}`}
            hitSlop={8}
            style={s.seeAll}>
            <Text style={[T.text.bodyStrong, { color: C.brandText }]}>Όλες</Text>
            <ArrowRightIcon size={16} color={C.brandText} />
          </Pressable>
        ) : null}
      </View>
      <FlatList
        horizontal
        pagingEnabled
        data={pages}
        keyExtractor={(_, i) => String(i)}
        getItemLayout={(_, i) => ({ length: screenWidth, offset: screenWidth * i, index: i })}
        // The page in sight first; the next one a moment later, before a finger gets there.
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / screenWidth))}
        viewabilityConfig={tracker.viewabilityConfig}
        onViewableItemsChanged={tracker.onViewableItemsChanged}
        renderItem={({ item, index: p }) => (
          <View style={[s.page, { width: screenWidth, gap }]}>
            {Array.from({ length: ROWS }, (_, r) => item.slice(r * cols, r * cols + cols)).filter((row) => row.length > 0).map((row, r) => (
              <View key={r} style={[s.row, { gap }]}>
                {row.map((d, j) => (
                  <Fragment key={d.id}>{renderCard(d, p * per + r * cols + j, cardW, apart.get(d.id))}</Fragment>
                ))}
              </View>
            ))}
          </View>
        )}
      />
      {pages.length > 1 ? (
        <View style={s.dots} accessibilityLabel={`Σελίδα ${page + 1} από ${pages.length}`}>
          {pages.map((_, i) => (
            <View key={i} style={[s.dot, i === page && { backgroundColor: C.brand, width: 18 }]} />
          ))}
        </View>
      ) : null}
    </View>
  );
});

const makeStyles = (T: TypeScale, C = T.c) =>
  StyleSheet.create({
    section: { marginTop: Space[6] },
    head: { flexDirection: 'row', alignItems: 'center', gap: Space[2], paddingHorizontal: Space[4], marginBottom: Space[2] },
    title: { ...T.text.h2, fontFamily: Fonts.serif, fontSize: Math.min(T.text.h2.fontSize, 22), lineHeight: Math.min(T.text.h2.lineHeight, 27), color: C.ink, flex: 1 },
    seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingLeft: Space[2] },
    page: { paddingHorizontal: Space[4] },
    row: { flexDirection: 'row' },
    dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: Space[3] },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.line },
  });
