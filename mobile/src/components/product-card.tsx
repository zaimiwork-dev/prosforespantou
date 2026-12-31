// One product in «Όλα τα προϊόντα» v2 (owner 2026-12-16: a grid, «at least 6
// or 8 at the main screen»): three across (two with large text), like the
// home's small cards. The photo carries the discount of the price shown and
// the logo of the store with that price; under it where it is sold (the store,
// or «N καταστήματα»), the name, the size and the lowest price («από» when
// several stores sell it). ♡ follows it at every store (alerts), «+» puts the
// shown price in the list; a tap opens the store item with every price.
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChainLogo, ProductPhoto } from '@/components/product-photo';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import type { ListProduct } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { fitFontSize } from '@/lib/fit-text';
import { formatPrice, formatUnitPrice } from '@/lib/format';
import { listTarget, openTarget, pctOf, shortName, trailingSize, unitOf } from '@/lib/product-list-view';
import { addNote, addShelfToList, addToList, amountOf, changeQuantity, isByKilo, type ListItem } from '@/lib/shopping-list';
import { tap } from '@/lib/haptics';
import { FollowHeart } from '@/components/watch-sheet';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, TextRoles, useType, type Palette, type TypeScale } from '@/constants/theme';

/** Narrower than this (three across on a small phone) the card uses its dense sizes. */
export const DENSE_BELOW = 130;
const DENSE_NAME = 14;
// One store under a narrow card: «ΑΒ Βασιλόπουλος» does not fit three across.
const SHORT: Record<string, string> = { ab: 'ΑΒ' };

export const ProductCard = memo(function ProductCard({ p, width, inList, showUnit, searched, common }: {
  p: ListProduct;
  width: number;
  /** the list line already holding this product, if any */
  inList: ListItem | null;
  /** «Φθηνότερο ανά κιλό»: show the price per unit it sorts by */
  showUnit: boolean;
  /** the search (or branch name): its word is left out of the short name */
  searched?: string | null;
  /** words most of the list shares, left out too (lib/product-list-view commonWords) */
  common?: ReadonlySet<string>;
}) {
  const T = useType();
  const C = T.c;
  const dense = width < DENSE_BELOW;
  const s = useMemo(() => makeStyles(T, dense), [T, dense]);
  const chains = useChains();
  const best = p.prices[0];
  // The badge belongs to the price shown: a «−41%» elsewhere next to another
  // store's lower regular price would say the shown price is an offer.
  const pct = pctOf(best);
  const n = p.prices.length;
  const store = chains.find((c) => c.id === best.chain);
  const where = n === 1 ? ((dense ? SHORT[best.chain] : null) ?? store?.name ?? best.chain) : `${n} καταστήματα`;
  const big = T.text.secondary.fontSize > TextRoles.secondary.fontSize;
  const unit = showUnit ? unitOf(p) : null;
  // No size on file: the one at the end of the name moves to the size line.
  const size = p.size || trailingSize(p.name);
  const shown = useMemo(() => shortName(p.name, size, searched, common), [p.name, size, searched, common]);
  // «παστερίωση / ς»: a word longer than the card makes the name a little
  // smaller (never under 12) instead of breaking.
  const nameSize = dense ? DENSE_NAME : T.text.secondary.fontSize;
  const fitted = fitFontSize(shown, width - 2 * (dense ? 6 : Space[2]) - 2, nameSize, 'regular', Math.max(0.75, 12 / nameSize));
  const priceText = formatPrice(best.price);
  const target = openTarget(p);
  const item = target && 'code' in target ? target : null;

  const open = () => {
    if (!target) return;
    if ('code' in target) router.push({ pathname: '/item/[chain]/[code]', params: { chain: target.chain, code: target.code } });
    else router.push({ pathname: '/offer/[id]', params: { id: target.offerId } });
  };

  const add = () => {
    tap();
    if (inList) {
      // One more, as on the offers' cards: the same ✓ meant two things (persona test r9).
      void changeQuantity(inList.id, 1);
      showToast({ message: `Στη λίστα: ${amountOf(inList.quantity + 1, isByKilo(inList))}`, actionLabel: 'Αναίρεση', onAction: () => void changeQuantity(inList.id, -1) });
      return;
    }
    const t = listTarget(p);
    if (t?.kind === 'offer') {
      void addToList({
        id: t.price.offerId!, productId: p.id, name: p.name, title: p.name, chain: t.price.chain, price: t.price.price, imageUrl: p.image,
        validUntil: t.price.until ?? new Date(Date.now() + 7 * 86400000).toISOString(), datesFromSource: Boolean(t.price.until),
      });
    } else if (t) {
      void addShelfToList({ chain: t.price.chain, code: t.price.code!, name: p.name, price: t.price.price, imageUrl: p.image, productId: p.id });
    } else {
      void addNote(p.name);
    }
    // No «στο …»: Greek store names take different articles (στον Σκλαβενίτη, στη Lidl).
    showToast({ message: `Προστέθηκε στη λίστα: ${store?.name ?? best.chain}, ${formatPrice(best.price)}` });
  };

  const label = [
    p.name,
    p.size,
    `${n > 1 ? 'από ' : ''}${formatPrice(best.price)}`,
    best.offer ? (pct > 0 ? `σε προσφορά, −${pct}%` : 'σε προσφορά') : null,
    n > 1 ? `${n} καταστήματα, φθηνότερο: ${store?.name ?? best.chain}` : `κατάστημα: ${store?.name ?? best.chain}`,
  ].filter(Boolean).join(', ');

  return (
    <View style={[s.card, { width }]}>
      <Pressable onPress={open} disabled={!target} style={({ pressed }) => [s.body, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={label}>
        <View style={s.photo}>
          <ProductPhoto uri={p.image} style={[s.image, width >= 150 && s.imageWide]} emptyStyle={s.noImage} />
          {pct > 0 ? (
            <View style={s.badge} pointerEvents="none"><Text style={s.badgeText}>−{pct}%</Text></View>
          ) : null}
          {store?.logoUrl ? (
            <View style={s.logoBox} pointerEvents="none">
              <ChainLogo uri={store.logoUrl} style={s.logo} />
            </View>
          ) : null}
        </View>
        <View style={s.text}>
          <Text style={[s.where, n > 1 && s.whereMany]} numberOfLines={1}>{where}</Text>
          <Text style={[s.title, fitted < nameSize && { fontSize: fitted }]} numberOfLines={3}>{shown}</Text>
          <Text style={s.size} numberOfLines={dense || big ? 2 : 1}>{size || ' '}</Text>
          <View style={s.priceRow}>
            {n > 1 ? <Text style={s.from}>από</Text> : null}
            <Text style={[s.price, dense && n > 1 && priceText.length >= 7 && s.priceLong, best.offer && s.priceSale]} numberOfLines={1}>{priceText}</Text>
            {best.offer && best.was ? <Text style={s.was} numberOfLines={1}>{formatPrice(best.was)}</Text> : null}
          </View>
          {unit ? <Text style={s.unit} numberOfLines={1}>{formatUnitPrice(unit)}</Text> : null}
        </View>
      </Pressable>
      <View style={s.heart}>
        <FollowHeart
          compact={dense ? 'dense' : 'card'}
          chain={item?.chain ?? null}
          itemCode={item?.code ?? null}
          offerId={item ? undefined : (target && 'offerId' in target ? target.offerId : undefined)}
          also={p.prices.map((x) => ({ chain: x.chain, code: x.code }))}
          name={p.name}
          productId={p.id}
        />
      </View>
      <Pressable onPress={add} hitSlop={dense ? 6 : 4} accessibilityRole="button"
        accessibilityLabel={inList ? `Στη λίστα, πρόσθεσε άλλο ένα: ${p.name}` : `Πρόσθεσε στη λίστα: ${p.name}`}
        style={({ pressed }) => [s.add, inList && s.addOn, pressed && s.pressed]}>
        <Svg width={dense ? 18 : 22} height={dense ? 18 : 22} viewBox="0 0 24 24" fill="none" stroke={inList ? C.brandText : '#fff'} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <Path d={inList ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'} />
        </Svg>
      </Pressable>
    </View>
  );
});

/** The card's shape while the list loads. */
export function ProductCardSkeleton({ width }: { width: number }) {
  const T = useType();
  const dense = width < DENSE_BELOW;
  const s = useMemo(() => makeStyles(T, dense), [T, dense]);
  return (
    <View style={[s.card, { width }]} accessible={false}>
      <View style={[s.photo, { backgroundColor: T.c.line }]}><View style={[s.image, width >= 150 && s.imageWide]} /></View>
      <View style={s.text}>
        <View style={[s.bar, { width: '55%' }]} />
        <View style={[s.bar, { width: '95%' }]} />
        <View style={[s.bar, { width: '80%' }]} />
        <View style={[s.bar, { width: '45%', height: 18 }]} />
      </View>
    </View>
  );
}

const makeStyles = (T: TypeScale, dense: boolean, C: Palette = T.c) => {
  const price = dense ? 18 : Math.round(T.text.price.fontSize * 0.77);
  const small = dense ? { fontSize: 12, lineHeight: 16 } : null;
  const name = dense ? { fontSize: DENSE_NAME, lineHeight: 18 } : { fontSize: T.text.secondary.fontSize, lineHeight: T.text.secondary.lineHeight };
  const pad = dense ? 6 : Space[2];
  const add = dense ? 32 : 40;
  const logo = dense ? 22 : 26;
  return StyleSheet.create({
    card: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    body: { flex: 1 },
    pressed: { opacity: 0.85 },
    photo: { backgroundColor: C.imageBg, padding: pad },
    image: { width: '100%', aspectRatio: 1 },
    imageWide: { aspectRatio: 4 / 3 },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.sm },
    badge: { position: 'absolute', left: dense ? 4 : 6, bottom: dense ? 4 : 6, backgroundColor: C.accent, borderRadius: Radius.sm, paddingHorizontal: dense ? 4 : 5, paddingVertical: 1 },
    badgeText: { ...T.text.badge, fontSize: dense ? 13 : 15, lineHeight: dense ? 17 : 19, color: '#fff' },
    logoBox: {
      position: 'absolute', right: dense ? 4 : 6, bottom: dense ? 4 : 6, width: logo, height: logo, borderRadius: 5,
      backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, padding: 1, alignItems: 'center', justifyContent: 'center',
    },
    logo: { width: '100%', height: '100%' },
    text: { padding: pad, gap: dense ? 1 : 2 },
    where: { ...T.text.caption, ...small, fontFamily: Fonts.sans700, color: C.ink2 },
    // «7 καταστήματα» fits three across at 12 only a touch lighter and tighter.
    whereMany: { color: C.brandText, fontFamily: dense ? Fonts.sans600 : Fonts.sans700, letterSpacing: dense ? -0.2 : 0 },
    title: { ...T.text.secondary, ...name, color: C.ink, minHeight: name.lineHeight * 3 },
    size: { ...T.text.caption, ...small, color: C.ink3Text, minHeight: small?.lineHeight ?? T.text.caption.lineHeight },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', columnGap: dense ? 3 : 5, flexWrap: 'wrap', marginTop: dense ? 1 : 2 },
    from: { ...T.text.caption, ...small, color: C.ink2 },
    price: { ...T.text.price, fontSize: price, lineHeight: Math.round(price * 1.2), color: C.ink, letterSpacing: dense ? -0.3 : -0.4, fontVariant: ['tabular-nums'] },
    // «από 19,50 €» on one line three across.
    priceLong: { fontSize: price - 2, lineHeight: Math.round((price - 2) * 1.2), letterSpacing: -0.5 },
    priceSale: { color: C.accentText },
    was: { ...T.text.caption, ...small, color: C.ink3Text, textDecorationLine: 'line-through' },
    unit: { ...T.text.caption, ...small, color: C.ink2, fontFamily: Fonts.sans600 },
    heart: { position: 'absolute', top: 0, left: 0 },
    add: {
      position: 'absolute', top: dense ? 4 : 6, right: dense ? 4 : 6, width: add, height: add, borderRadius: add / 2,
      backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.surface,
    },
    addOn: { backgroundColor: C.surface, borderColor: C.brandText },
    bar: { height: 12, borderRadius: 6, backgroundColor: C.line, marginVertical: 3 },
  });
};
