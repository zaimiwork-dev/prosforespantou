import { useMemo } from 'react';
// A chain as a tile: logo on white, name under it, a check mark when picked.
// Used by the offers filter sheet, settings and onboarding (2-column grid).
// `children` replaces the logo (the «Τα καταστήματά μου» tile has no chain).
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChainLogo } from '@/components/product-photo';
import Svg, { Path } from 'react-native-svg';
import type { Chain } from '@/lib/api';
import { FitText } from '@/components/fit-text';
import { StoreIcon } from '@/components/home/icons';
import { Fonts, Radius, Space, useType, useColors, type Palette, readableOn } from '@/constants/theme';

export function ChainTile({
  chain,
  label,
  selected,
  onPress,
  children,
  compact = false,
}: {
  chain?: Chain;
  label?: string;
  selected: boolean;
  onPress: () => void;
  children?: ReactNode;
  // Three to a row (first run): a smaller name that shrinks to fit, so
  // «Σκλαβενίτης» is not broken as «Σκλαβενίτ ης» (round 5).
  compact?: boolean;
}) {
  const styles = useStyles();
  const T = useType();
  const C = T.c;
  const name = label ?? chain?.name ?? '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.tile, compact && styles.tileCompact, selected && styles.tileOn, pressed && { opacity: 0.85 }]}>
      <View style={styles.logoBox}>
        {children ??
          (chain?.logoUrl ? (
            <ChainLogo uri={chain.logoUrl} style={styles.logo} label={name} />
          ) : (
            <Text style={[T.text.h2, { color: readableOn(chain?.color, C.imageBg, C.ink) }]}>{chain?.short ?? name.slice(0, 2)}</Text>
          ))}
      </View>
      {/* Each word on one line, shrinking to fit: «Σκλαβενίτ / ης», «AB Βασιλόπο…»
          and «Τα καταστήματά ..» (rounds 5–6; adjustsFontSizeToFit is native-only
          and counts a split word as fitting). */}
      <FitText
        style={[T.text.caption, styles.name, compact && { fontSize: 14, lineHeight: 18 }, selected && { fontFamily: Fonts.sans700 }]}
        numberOfLines={2}>
        {name}
      </FitText>
      {selected ? (
        <View style={styles.check}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5l4.5 4.5L19 7.5" />
          </Svg>
        </View>
      ) : null}
    </Pressable>
  );
}

// «Όλα τα καταστήματα»: one tap for «I shop anywhere» (owner 12-11). Picked
// when no single store is: an empty myChains already means every store, so a
// chain added later is included too. Sits above the grid, full width.
export function AllChainsTile({ selected, onPress, hint = 'Ψωνίζω παντού' }: { selected: boolean; onPress: () => void; hint?: string }) {
  const styles = useStyles();
  const T = useType();
  const C = T.c;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`Όλα τα καταστήματα. ${hint}`}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [styles.allRow, selected && styles.tileOn, pressed && { opacity: 0.85 }]}>
      <View style={styles.allIcon}>
        <StoreIcon size={26} color={C.brandText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[T.text.bodyStrong, { color: C.ink }]}>Όλα τα καταστήματα</Text>
        <Text style={[T.text.caption, { color: C.ink3Text }]}>{hint}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? (
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5l4.5 4.5L19 7.5" />
          </Svg>
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (C: Palette) => StyleSheet.create({
  tile: {
    flex: 1,
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space[2],
    padding: Space[3],
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  // Three to a row on a 360 px phone leaves ~70 px for the name: the side
  // padding goes to the name so «Σκλαβενίτης» shrinks less (round 6: 10 px).
  tileCompact: { paddingHorizontal: Space[1] },
  tileOn: { borderColor: C.brandText, backgroundColor: C.bgSoft },
  logoBox: { height: 52, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: C.imageBg, borderRadius: Radius.sm },
  logo: { height: 44, width: '80%' },
  name: { color: C.ink, textAlign: 'center' },
  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[3],
    minHeight: 72,
    paddingHorizontal: Space[3],
    paddingVertical: Space[2],
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  allIcon: { width: 48, height: 48, borderRadius: Radius.sm, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: C.brand, borderColor: C.brand },
  check: {
    position: 'absolute',
    top: Space[2],
    right: Space[2],
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// Tiles in rows of two; an odd last tile gets an empty partner so it keeps its width.
// columns 3 on the first-run screen: all nine stores on one screen (with two,
// the ninth sat alone below the fold and a tester never saw it, 2026-12-02).
export function TileGrid({ children, columns = 2 }: { children: ReactNode[]; columns?: number }) {
  const items = children.filter(Boolean);
  const gap = columns >= 3 ? Space[2] : Space[3];
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap }}>
          {r}
          {/* A tile's own padding and border, or the last tile came out 13 px wider than the rest. */}
          {Array.from({ length: columns - r.length }, (_, k) => (
            <View key={k} style={{ flex: 1, paddingHorizontal: columns >= 3 ? Space[1] : Space[3], borderWidth: 1.5, borderColor: 'transparent' }} />
          ))}
        </View>
      ))}
    </View>
  );
}

// Rebuilt when the palette changes (light/dark).
function useStyles() {
  const C = useColors();
  return useMemo(() => makeStyles(C), [C]);
}
