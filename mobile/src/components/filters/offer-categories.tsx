// The categories of Προσφορές — the «Όλα τα προϊόντα» tree (owner 2026-12-16:
// «when I click on fruits and vegetables I don't get to choose any sub
// categories»). No category picked: one row of photo tiles, one per category,
// with today's offers in it. A category picked: «‹ Όλες οι κατηγορίες», then
// its sub-categories as chips («Όλα», «Φρούτα (27)» …), and, when the picked
// one has kinds of its own (Γάλα → Φυτικά ροφήματα …), a second row of those.
// The numbers are offers for the stores shown, the list's own total.
import { useMemo, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { BrowseBranch, OfferTreeNode } from '@/lib/api';
import { nodesFor } from '@/lib/offer-tree';
import { Chip } from '@/components/chip';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

const n = (x: number) => x.toLocaleString('el-GR');

export function OfferCategories({
  tree,
  place,
  onPick,
}: {
  tree: OfferTreeNode[] | null;
  place: BrowseBranch | null;
  onPick: (p: BrowseBranch | null) => void;
}) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  if (!tree || tree.length === 0) return null;

  if (!place) {
    return (
      <View style={s.block}>
        <Text style={[T.text.bodyStrong, s.heading]} accessibilityRole="header">
          Κατηγορίες
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tiles}>
          {tree.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => onPick({ cat: g.id })}
              accessibilityRole="button"
              accessibilityLabel={`${g.label}, ${n(g.offers)} προσφορές`}
              style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
              <View style={s.photo}>
                {g.image ? <Image source={{ uri: g.image }} style={s.img} contentFit="contain" recyclingKey={g.image} /> : null}
              </View>
              <Text style={s.tileLabel} numberOfLines={3}>
                {g.label}
              </Text>
              <Text style={s.tileCount} numberOfLines={2}>
                {n(g.offers)} προσφορές
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  const { group, sub } = nodesFor(tree, place);
  const subs = group?.subs ?? [];
  const leaves = sub?.subs ?? [];
  return (
    <View style={s.block}>
      {subs.length > 0 ? (
        <ChipRow
          picked={subs.findIndex((x) => x.id === place.sub) + 1}
          chips={[
            <Chip key="all" label="Όλα" selected={!place.sub} onPress={() => onPick({ cat: place.cat })} />,
            ...subs.map((x) => (
              <Chip
                key={x.id}
                label={`${x.label} (${n(x.offers)})`}
                selected={place.sub === x.id}
                onPress={() => onPick(place.sub === x.id ? { cat: place.cat } : { cat: place.cat, sub: x.id })}
              />
            )),
          ]}
        />
      ) : null}
      {leaves.length > 0 && place.sub ? (
        <ChipRow
          picked={leaves.findIndex((x) => x.id === place.leaf) + 1}
          chips={[
            <Chip key="all" label="Όλα" selected={!place.leaf} onPress={() => onPick({ cat: place.cat, sub: place.sub })} />,
            ...leaves.map((x) => (
              <Chip
                key={x.id}
                label={`${x.label} (${n(x.offers)})`}
                selected={place.leaf === x.id}
                onPress={() => onPick(place.leaf === x.id ? { cat: place.cat, sub: place.sub } : { cat: place.cat, sub: place.sub, leaf: x.id })}
              />
            )),
          ]}
        />
      ) : null}
    </View>
  );
}

// A row of chips that scrolls the picked one into view (a link straight to
// «Φυτικά ροφήματα» must not leave it off-screen at the far right).
function ChipRow({ chips, picked }: { chips: ReactNode[]; picked: number }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={rowStyle}>
      {chips.map((c, i) => (
        <View
          key={i}
          onLayout={i === picked && picked > 0 ? (e) => ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - Space[6]), animated: false }) : undefined}>
          {c}
        </View>
      ))}
    </ScrollView>
  );
}

const rowStyle = { flexDirection: 'row' as const, gap: Space[2], paddingHorizontal: Space[4] };

const makeStyles = (T: TypeScale, C: Palette = T.c) => {
  // Wider tiles with large text, so «Κρέας, Πουλερικά & Ψάρι» still fits.
  const W = T.body > 16 ? 132 : 112;
  return StyleSheet.create({
    block: { gap: Space[2], marginBottom: Space[3] },
    heading: { color: C.ink, paddingHorizontal: Space[4] },
    tiles: { flexDirection: 'row', gap: Space[3], paddingHorizontal: Space[4], alignItems: 'flex-start' },
    tile: { width: W, gap: 4 },
    photo: { width: W, height: W * 0.75, borderRadius: Radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line2, padding: Space[2], overflow: 'hidden' },
    img: { width: '100%', height: '100%' },
    tileLabel: { ...T.text.secondary, color: C.ink, fontFamily: Fonts.sans600 },
    tileCount: { ...T.text.caption, color: C.ink3Text },
  });
};
