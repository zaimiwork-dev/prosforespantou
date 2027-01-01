// A «Για σένα» card: the small home card with a quiet «×» (owner 2026-12-15).
// Tapping «×» hides the product from «Για σένα» for good (lib/for-you keeps it
// on the phone); the card's slot then says so, with «Αναίρεση», until the next
// refresh leaves it out. Used by the home row and by its «Όλες» page.
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DealCard } from '@/lib/api';
import { hideFromForYou, unhideFromForYou } from '@/lib/for-you';
import { DealCardCompact } from '@/components/deal-card-compact';
import { Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export const ForYouCard = memo(function ForYouCard({ deal, width, position, hidden, apart }: { deal: DealCard; width: number; position: number; hidden: boolean; apart?: readonly number[] }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  if (hidden) {
    return (
      <View style={[s.panel, { width }]}>
        <Text style={s.text}>Δεν θα το ξαναδείς εδώ</Text>
        <Pressable
          onPress={() => unhideFromForYou(deal)}
          accessibilityRole="button"
          accessibilityLabel={`Αναίρεση: ${deal.title || deal.name}`}
          style={s.undo}>
          <Text style={s.undoText}>Αναίρεση</Text>
        </Pressable>
      </View>
    );
  }
  return <DealCardCompact deal={deal} width={width} position={position} source="for_you" feed={{ onHide: () => hideFromForYou(deal) }} apart={apart} />;
});

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    // Fills the card's slot, so the row keeps its shape.
    panel: {
      alignSelf: 'stretch',
      justifyContent: 'center',
      gap: Space[2],
      padding: Space[3],
      backgroundColor: C.bgSoft,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: C.line,
    },
    text: { ...T.text.secondary, color: C.ink },
    undo: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
    undoText: { ...T.text.bodyStrong, color: C.brandText, textDecorationLine: 'underline' },
  });
