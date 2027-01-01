// «Για σένα» — the page behind the home row's «Όλες»: up to 40 offers, the
// same list as the row (lib/for-you), as the home's small cards: three across,
// two with «Μεγάλα γράμματα», each with the quiet «×» (owner 2026-12-15).
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { hiddenKey, useForYou, useHiddenForYou } from '@/lib/for-you';
import { useSettings } from '@/lib/settings';
import { dealsApart } from '@/lib/tell-apart';
import { ForYouCard } from '@/components/home/for-you-card';
import { gapFor, pagedCardWidth } from '@/components/home/rail-paged';
import { PagedRailSkeleton } from '@/components/ui/skeleton';
import { Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export default function ForYouScreen() {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const { width } = useWindowDimensions();
  const { textSize } = useSettings();
  const cols = textSize === 'large' ? 2 : 3;
  const gap = gapFor(cols);
  const cardWidth = pagedCardWidth(width, cols);
  const { deals, loading, failed, refresh } = useForYou();
  const hidden = useHiddenForYou();
  const apart = useMemo(() => dealsApart(deals), [deals]);

  return (
    <FlatList
      // numColumns cannot change on a mounted list: a new list per column count.
      key={`cols-${cols}`}
      style={styles.screen}
      data={deals}
      keyExtractor={(d) => d.id}
      numColumns={cols}
      initialNumToRender={5}
      maxToRenderPerBatch={4}
      windowSize={7}
      renderItem={({ item, index }) => <ForYouCard deal={item} width={cardWidth} position={index} hidden={hidden.has(hiddenKey(item))} apart={apart.get(item.id)} />}
      columnWrapperStyle={[styles.row, { gap, marginBottom: gap }]}
      ListEmptyComponent={
        loading ? (
          <PagedRailSkeleton cols={cols} cardWidth={cardWidth} gap={gap} rows={3} title={false} />
        ) : (
          <View style={styles.state}>
            <Text style={styles.stateTitle}>{failed ? 'Δεν φορτώθηκαν οι προτάσεις' : 'Δεν υπάρχουν ακόμα προτάσεις'}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" style={styles.retry}>
              <Text style={styles.retryText}>Δοκίμασε ξανά</Text>
            </Pressable>
          </View>
        )
      }
      contentContainerStyle={styles.content}
    />
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { paddingTop: Space[4], paddingBottom: Space[7] },
    row: { paddingHorizontal: Space[4] },
    state: { alignItems: 'center', justifyContent: 'center', padding: Space[6], paddingTop: Space[7] },
    stateTitle: { ...T.text.bodyStrong, color: C.ink, textAlign: 'center' },
    retry: { minHeight: 48, justifyContent: 'center', marginTop: Space[2] },
    retryText: { ...T.text.bodyStrong, color: C.brandText, textDecorationLine: 'underline' },
  });
