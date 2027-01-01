import { useMemo } from 'react';
// The home screen's blocks, in the order of the website's landing page
// (HomeClient + Hero): header, hero, search, chain strip, rails, banner,
// category tiles. The screen file only fetches data and stacks them.
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Chain } from '@/lib/api';
import { dealsLink } from '@/components/deals/deals-link';
import { ChainLogo } from '@/components/product-photo';
import { BarcodeIcon } from '@/components/scan/barcode-icon';
import { Fonts, Radius, Space, useType, useColors, type Palette, readableOn } from '@/constants/theme';
import { countOf, formatCount } from './count';
import { ArrowRightIcon, GearIcon, SearchIcon } from './icons';

/** `total` null: not known yet, so only the name stands there. */
export function HomeHeader({ total }: { total: number | null }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  return (
    <View style={s.header}>
      <View style={s.mark} accessible={false}>
        <Text style={s.markText}>Π</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[T.text.title, s.brand]} accessibilityRole="header" numberOfLines={1}>Προσφορές Παντού</Text>
        {total ? (
          <Text style={[T.text.caption, s.trustText]}>
            {formatCount(total)} {total === 1 ? 'προσφορά' : 'προσφορές'} σήμερα
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={() => router.push('/settings')}
        accessibilityRole="button"
        accessibilityLabel="Ρυθμίσεις"
        hitSlop={4}
        style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}>
        <GearIcon size={26} color={C.brandText} />
      </Pressable>
    </View>
  );
}

// Looks like the website's big search pill; the field itself lives on the
// Search tab, which focuses its input on ?focus=1.
export function SearchPill() {
  const s = useS();
  const T = useType();
  const C = T.c;
  const open = () => router.navigate({ pathname: '/search', params: { focus: '1' } });
  return (
    <View style={s.search}>
      <Pressable onPress={open} accessibilityRole="search" accessibilityLabel="Αναζήτηση προσφορών" style={s.searchTap}>
        <SearchIcon size={22} color={C.brandText} />
        <Text style={[T.text.body, s.searchHint]} numberOfLines={1}>
          Τι ψάχνεις;
        </Text>
      </Pressable>
      <Pressable onPress={() => router.push('/scan')} accessibilityRole="button" accessibilityLabel="Σκανάρισμα barcode" style={s.iconBtn}>
        <BarcodeIcon size={26} color={C.brandText} />
      </Pressable>
    </View>
  );
}

export function ChainStrip({ chains }: { chains: Chain[] }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  if (chains.length === 0) return null;
  return (
    <FlatList
      horizontal
      data={chains}
      keyExtractor={(c) => c.id}
      showsHorizontalScrollIndicator={false}
      style={s.bleed}
      contentContainerStyle={{ paddingHorizontal: Space[4], gap: Space[3] }}
      renderItem={({ item: c }) => (
        <Pressable
          onPress={() => router.navigate(dealsLink({ chain: c.id }))}
          accessibilityRole="button"
          accessibilityLabel={`${c.name}, ${countOf(c.offers, 'προσφορά', 'προσφορές')}`}
          style={({ pressed }) => [s.chainTile, pressed && s.pressed]}>
          <View style={s.logoBox}>
            {c.logoUrl ? (
              <ChainLogo uri={c.logoUrl} style={s.logo} />
            ) : (
              <Text style={[T.text.bodyStrong, { color: readableOn(c.color, C.imageBg, C.ink) }]}>{c.short}</Text>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

// The site's `.promo` block: eyebrow, serif headline, gold button → all offers.
export function PromoBanner({ total }: { total: number }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  return (
    <Pressable onPress={() => router.navigate('/deals')} accessibilityRole="button" accessibilityLabel="Δες όλες τις προσφορές" style={s.promo}>
      <Text style={[T.text.caption, s.eyebrow]}>ΟΛΕΣ ΟΙ ΠΡΟΣΦΟΡΕΣ</Text>
      <Text style={[T.text.h2, s.promoTitle]}>Περιήγηση σε {formatCount(total)} προσφορές</Text>
      <Text style={[T.text.body, s.promoSub]}>Φίλτραρε ανά κατάστημα, κατηγορία ή τιμή</Text>
      <View style={s.goldBtn}>
        <Text style={[T.text.button, { color: C.promo }]}>Δες όλες</Text>
        <ArrowRightIcon size={18} color={C.promo} />
      </View>
    </Pressable>
  );
}

export function HomeError({ onRetry }: { onRetry: () => void }) {
  const s = useS();
  const T = useType();
  const C = T.c;
  return (
    <View style={s.error}>
      <Text style={[T.text.h2, { color: C.ink, textAlign: 'center' }]}>Δεν φορτώθηκαν οι προσφορές</Text>
      <Text style={[T.text.body, { color: C.ink2, marginTop: Space[2], textAlign: 'center' }]}>Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" style={s.retry}>
        <Text style={[T.text.button, { color: '#fff' }]}>Δοκίμασε ξανά</Text>
      </Pressable>
    </View>
  );
}

const makeS = (C: Palette) => StyleSheet.create({
  pressed: { opacity: 0.7 },
  bleed: { marginHorizontal: -Space[4] },
  header: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 56, marginTop: Space[1] },
  mark: { width: 38, height: 38, borderRadius: 10, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  markText: { color: '#fff', fontFamily: Fonts.sans900, fontSize: 18, lineHeight: 24 },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  brand: { color: C.ink, fontFamily: Fonts.sans900, letterSpacing: -0.3 },
  trustText: { color: C.ink3Text },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[2],
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: Radius.pill,
    paddingRight: Space[1],
    height: 54,
  },
  searchTap: { flex: 1, height: 54, flexDirection: 'row', alignItems: 'center', gap: Space[2], paddingLeft: Space[4] },
  searchHint: { flex: 1, color: C.ink3Text },
  chainTile: { alignItems: 'center', width: 72 },
  logoBox: {
    width: 72,
    height: 54,
    borderRadius: Radius.md,
    backgroundColor: C.imageBg,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  logo: { width: '100%', height: '100%' },
  promo: { backgroundColor: C.promo, borderRadius: Radius.lg, padding: Space[5], overflow: 'hidden' },
  eyebrow: { color: C.gold, fontFamily: Fonts.sans700, letterSpacing: 1 },
  promoTitle: { color: C.brandInk, marginTop: Space[2] },
  promoSub: { color: 'rgba(243,238,226,0.85)', marginTop: Space[1] },
  goldBtn: {
    marginTop: Space[4],
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[2],
    minHeight: 52,
    paddingHorizontal: Space[5],
    borderRadius: Radius.pill,
    backgroundColor: C.gold,
  },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space[6] },
  retry: { marginTop: Space[5], minHeight: 52, justifyContent: 'center', backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6] },
});

// Rebuilt when the palette changes (light/dark).
function useS() {
  const C = useColors();
  return useMemo(() => makeS(C), [C]);
}
