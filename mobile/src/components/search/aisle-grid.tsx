// «Ανά διάδρομο» — department tiles (icon, short name, offer count). Shown on the
// idle search screen and under an empty result, so there is always a way forward.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type MetaResponse } from '@/lib/api';
import { Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';
import { CategoryIcon } from '@/components/home/icons';
import { FitText } from '@/components/fit-text';
import { useMemo } from 'react';
import { placeOffers } from '@/lib/offer-tree';
import { useSettings } from '@/lib/settings';
import { useApi } from '@/lib/use-api';

type Cat = MetaResponse['categories'][number];

export function AisleGrid({ categories, onPick, title = 'Ανά διάδρομο' }: { categories: Cat[] | undefined; onPick: (c: Cat) => void; title?: string }) {
  const T = useType();
  const C = T.c;
  const s = useMemo(() => makeStyles(T), [T]);
  const { myChains, onlyMine } = useSettings();
  // The count the tile's list will show: an aisle opens on the shopper's own
  // stores when «Μόνο τα καταστήματά μου» is on (tile 564, list 284 — round 6),
  // and on its branch of the offers tree (lib/offer-tree placeOffers).
  const only = onlyMine ? myChains : [];
  const tree = useApi(`deals-tree:${only.length ? only.join(',') : 'all'}`, (signal) => api.dealsTree(only, signal));
  const groups = tree.data?.groups;
  const tiles = (categories ?? [])
    .map((c) => ({ ...c, offers: placeOffers(groups, c.id) ?? aisleCount(c, only) }))
    .filter((c) => c.offers > 0);
  if (tiles.length === 0) return null;
  return (
    <View>
      <Text style={s.h2} accessibilityRole="header">{title}</Text>
      <View style={s.grid}>
        {tiles.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => onPick(c)}
            accessibilityRole="button"
            accessibilityLabel={`${c.full}, ${c.offers} προσφορές`}
            style={({ pressed }) => [s.tile, pressed && s.pressed]}>
            <View style={s.icon}>
              <CategoryIcon id={c.id} size={26} color={C.brandText} />
            </View>
            <View>
              {/* «Γαλακτοκομικά» broke as «Γαλακτοκομικ / ά» in large text (round 6). */}
              <FitText style={s.label} numberOfLines={2}>{c.label}</FitText>
              <Text style={s.count}>{c.offers.toLocaleString('el-GR')} προσφορές</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Offers in an aisle across `chains` (all stores when empty, or when the
// server sent no per-store counts).
export function aisleCount(c: Cat, chains: string[]): number {
  if (!chains.length || !c.byChain) return c.offers;
  return chains.reduce((n, id) => n + (c.byChain?.[id] ?? 0), 0);
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    h2: { ...T.text.h2, color: C.ink, marginTop: Space[6], marginBottom: Space[3] },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[3] },
    tile: {
      flexBasis: '47%',
      flexGrow: 1,
      minHeight: 112,
      gap: Space[2],
      padding: Space[3],
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: Radius.md,
    },
    pressed: { opacity: 0.8 },
    icon: { width: 44, height: 44, borderRadius: Radius.pill, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
    label: { ...T.text.bodyStrong, color: C.ink },
    count: { ...T.text.caption, color: C.ink3Text },
  });
