// One catalogue product in «Όλα τα προϊόντα» (GET /api/v1/products), on offer
// or not (owner 2026-12-02). Tapping it opens the store item: prices at each
// store and «Ειδοποίησέ με».
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { formatShortDate } from '@shared/expiry-label';
import type { ProductRow } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { formatPrice, formatUnitPrice } from '@/lib/format';
import { dietLabels } from '@/lib/diet';
import { atChain } from '@shared/list-basket';
import { unitPrice } from '@shared/pack-info';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export const itemHref = (chain: string, code: string) => ({ pathname: '/item/[chain]/[code]' as const, params: { chain, code } });

export const ProductRowView = memo(function ProductRowView({ p }: { p: ProductRow }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const price = p.price;
  const chain = price ? chains.find((c) => c.id === price.chain) : undefined;
  const meta = [p.brand, p.unitInfo].filter(Boolean).join(' · ');
  // €/κιλό · €/λίτρο like the offer cards (round 4: «no €/λίτρο on olive oil rows»).
  const unit = price ? unitPrice(p.unitInfo ? `${p.name} ${p.unitInfo}` : p.name, price.value) : null;
  const when = price?.kind === 'shelf' && price.recordedAt ? ` · τιμή της ${formatShortDate(price.recordedAt)}` : '';
  // The same product on offer at another store: said, never «δεν είναι σε προσφορά» (persona test r11).
  const elsewhere = p.elsewhere
    ? `Σε προσφορά ${atChain(p.elsewhere.chain, chains.find((c) => c.id === p.elsewhere!.chain)?.name ?? p.elsewhere.chain)}: ${formatPrice(p.elsewhere.value)}`
    : null;
  const label = [
    p.name,
    price ? `${formatPrice(price.value)} ${chain?.name ?? price.chain}` : 'χωρίς σημερινή τιμή',
    price?.kind === 'offer' ? 'σε προσφορά' : null,
    elsewhere,
  ].filter(Boolean).join(', ');

  return (
    <Pressable
      onPress={() => router.push(itemHref(p.item.chain, p.item.code))}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <View style={styles.photo}>
        {p.imageUrl ? (
          <Image source={{ uri: p.imageUrl }} style={styles.img} contentFit="contain" transition={120} accessible={false} />
        ) : null}
      </View>
      <View style={styles.mid}>
        {/* A row grows with its name: at three lines two coffees of 96 g read the same (persona test r11). */}
        <Text style={styles.name} numberOfLines={5}>{p.name}</Text>
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
        {dietLabels(p.name).length > 0 ? <Text style={styles.diet}>{dietLabels(p.name).join(' · ')}</Text> : null}
        {price ? (
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatPrice(price.value)}</Text>
            {/* The store's colour as a dot, the name in ink: olive or navy text
                on the dark background was unreadable (checked 2026-12-02). */}
            <View style={[styles.dot, { backgroundColor: chain?.color ?? C.ink3 }]} />
            <Text style={styles.chain} numberOfLines={1}>{chain?.name ?? price.chain}</Text>
          </View>
        ) : null}
        {unit ? <Text style={styles.note}>{formatUnitPrice(unit)}</Text> : null}
        {price?.kind === 'offer' ? (
          <Text style={styles.offer}>
            Σε προσφορά{price.originalPrice ? ` · αντί ${formatPrice(price.originalPrice)}` : ''}
          </Text>
        ) : elsewhere ? (
          <Text style={styles.offer}>{elsewhere}</Text>
        ) : price ? (
          <Text style={styles.note}>Δεν είναι σε προσφορά{when}</Text>
        ) : (
          <Text style={styles.note}>Δεν έχουμε σημερινή τιμή</Text>
        )}
      </View>
      <Text style={styles.chevron} accessible={false}>›</Text>
    </Pressable>
  );
});

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[3],
      minHeight: 96,
      padding: Space[3],
      backgroundColor: C.surface,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: C.line,
    },
    pressed: { opacity: 0.85 },
    photo: { width: 72, height: 72, borderRadius: Radius.sm, backgroundColor: C.imageBg, overflow: 'hidden' },
    img: { width: '100%', height: '100%' },
    mid: { flex: 1, gap: 2 },
    name: { ...T.text.title, fontFamily: Fonts.sans600, color: C.ink },
    meta: { ...T.text.caption, color: C.ink3Text },
    diet: { ...T.text.secondary, color: C.good, fontFamily: Fonts.sans700 },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: Space[2], marginTop: Space[1] },
    price: { ...T.text.bodyStrong, fontFamily: Fonts.sans900, fontSize: T.text.title.fontSize + 2, color: C.ink, fontVariant: ['tabular-nums'] },
    dot: { width: 10, height: 10, borderRadius: 5, alignSelf: 'center' },
    chain: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.ink2, flexShrink: 1 },
    offer: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.accentText },
    note: { ...T.text.caption, color: C.ink3Text },
    chevron: { ...T.text.h2, color: C.ink4 },
  });
