// The SMALL offer card of the home rows (owner 2026-12-15: «the products are too
// big … so much information on the little square … I need the main thing. Only
// show more information when they click on that»). Photo + discount, store,
// name, size, price — nothing else. Everything else (the green comparison pill,
// per-kilo price, staple label, diet words) lives on the offer page.
//
// «Για σένα» passes `feed`: a quiet «×» to hide the card. No «why» line under
// the card — it made those cards taller than every other row's and is the
// «algorithm talking» the owner cut.
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChainLogo, ProductPhoto } from '@/components/product-photo';
import Svg, { Path } from 'react-native-svg';
import type { DealCard as Deal } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { cardName, sizeLine, titleOf } from '@/lib/tell-apart';
import { formatPrice } from '@/lib/format';
import { Fonts, Radius, Space, TextRoles, readableOn, useType, type Palette, type TypeScale } from '@/constants/theme';
import { badgeOf, useCardActions } from '@/components/deal-card';
import { spokenCard } from '@/components/deal-card-model';
import { CloseIcon } from '@/components/home/icons';

// Greeks say «ΑΒ»; the full «ΑΒ Βασιλόπουλος» was cut on every small card.
// The offer page keeps the full name.
const SHORT_NAME: Record<string, string> = { ab: 'ΑΒ' };

const ADD = 40; // drawn size; hitSlop makes the target 48 dp
const ADD_DENSE = 32; // three across: drawn smaller, still a 48 dp target
const HIT = 48;
// Below this width the card is one of THREE in a row (owner 12-15: «make the
// words a bit smaller, but of course readable, so that we can keep 3 in each
// row»). Dense = no text under 12 and the buttons drawn smaller with the same
// touch area. Large-text users never get here: the home gives them two.
// At every size the store logo sits on the photo, so the store NAME has the
// card's full width («Σκλαβενίτης» was cut next to the logo with large text).
const DENSE_BELOW = 130;
const DENSE_NAME = 14;

export type CompactFeed = { onHide: () => void };

export function DealCardCompact({
  deal,
  width,
  position,
  source,
  feed,
  apart,
}: {
  deal: Deal;
  width: number;
  position?: number;
  source?: 'for_you';
  feed?: CompactFeed;
  /** where its name parts from a neighbour's that begins the same (lib/tell-apart) */
  apart?: readonly number[];
}) {
  const T = useType();
  const C = T.c;
  const dense = width < DENSE_BELOW;
  const s = useMemo(() => makeStyles(T, dense), [T, dense]);
  const chain = useChains().find((c) => c.id === deal.chain);
  const { open, add, added } = useCardActions(deal, { position, source });
  const badge = badgeOf(deal);
  const struck = deal.originalPrice != null;
  const chainName = (deal.chain && SHORT_NAME[deal.chain]) || chain?.name || deal.chain || '';
  // Two across: a slightly shorter photo keeps two rows of cards on one screen.
  const wide = width >= 150;
  const addSize = dense ? ADD_DENSE : ADD;
  // Large text: a third line for the name too (two left «Αυγά Αχυρώνα …»),
  // and a second for the size («850g + 150g δώρο» was cut two across).
  const big = T.text.secondary.fontSize > TextRoles.secondary.fontSize;
  const nameLines = dense || big ? 3 : 2;
  const title = deal.title || deal.name;
  // «Συμπυκνωμέν / ο»: a word longer than the card makes the name a little
  // smaller (never under 12) instead of breaking.
  const nameSize = dense ? DENSE_NAME : T.text.secondary.fontSize;
  const { text: shown, size: fitted } = cardName(titleOf(deal), apart, { width: width - 2 * (dense ? 6 : Space[2]) - 2, base: nameSize, min: Math.max(12, nameSize * 0.75), lines: nameLines });

  return (
    <View style={[s.card, { width }]}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={spokenCard(deal, chain?.name ?? deal.chain ?? '')}
        style={({ pressed }) => [s.body, pressed && s.pressed]}>
        <View style={s.photo}>
          <ProductPhoto uri={deal.imageUrl} style={[s.image, wide && s.imageWide]} emptyStyle={s.noImage} />
          {badge ? (
            <View style={s.badge} pointerEvents="none">
              {/* Three across: a long store sticker («SUPER ΤΙΜΗ») wraps, never «…». */}
              <Text style={s.badgeText} numberOfLines={dense ? 2 : 1}>{badge}</Text>
            </View>
          ) : null}
          {chain?.logoUrl ? (
            <View style={[s.photoLogo, s.logoBox]} pointerEvents="none">
              <ChainLogo uri={chain.logoUrl} style={s.logo} />
            </View>
          ) : null}
        </View>
        <View style={s.text}>
          <Text style={[s.chain, { color: readableOn(chain?.color, C.surface, C.ink2) }]} numberOfLines={1}>
            {chainName}
          </Text>
          {/* Lines kept even for a short name, so prices line up along a row. */}
          <Text style={[s.title, fitted < nameSize && { fontSize: fitted }]} numberOfLines={nameLines}>
            {shown}
          </Text>
          <Text style={s.size} numberOfLines={dense || big ? 2 : 1}>{sizeLine(deal.name, deal.size) || ' '}</Text>
          <View style={s.priceRow}>
            <Text style={[s.price, struck && s.priceSale]} numberOfLines={1}>
              {formatPrice(deal.price)}
            </Text>
            {struck ? <Text style={s.was} numberOfLines={1}>{formatPrice(deal.originalPrice!)}</Text> : null}
          </View>
        </View>
      </Pressable>

      {/* Siblings of the card's Pressable (no button inside a button). */}
      <Pressable
        onPress={add}
        hitSlop={(HIT - addSize) / 2}
        accessibilityRole="button"
        accessibilityLabel={`Προσθήκη στη λίστα: ${title}`}
        accessibilityState={{ selected: added }}
        style={({ pressed }) => [s.add, added && s.addDone, pressed && s.pressed]}>
        <Svg width={dense ? 18 : 22} height={dense ? 18 : 22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <Path d={added ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'} />
        </Svg>
      </Pressable>
      {feed ? (
        <Pressable
          onPress={feed.onHide}
          accessibilityRole="button"
          accessibilityLabel={`Δεν με ενδιαφέρει: ${deal.title || deal.name}`}
          style={({ pressed }) => [s.hide, pressed && s.pressed]}>
          <View style={s.hideDisc}>
            <CloseIcon size={dense ? 12 : 14} color={C.ink2} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, dense: boolean, C: Palette = T.c) => {
  // Dense sizes are fixed (never below 12); normal sizes follow the text-size setting.
  const price = dense ? 18 : Math.round(T.text.price.fontSize * 0.77);
  const small = dense ? { fontSize: 12, lineHeight: 16 } : null;
  const name = dense ? { fontSize: DENSE_NAME, lineHeight: 18 } : { fontSize: T.text.secondary.fontSize, lineHeight: T.text.secondary.lineHeight };
  const add = dense ? ADD_DENSE : ADD;
  const pad = dense ? 6 : Space[2];
  const nameLines = dense || T.text.secondary.fontSize > TextRoles.secondary.fontSize ? 3 : 2;
  const badgeLine = dense ? 17 : Math.min(T.text.badge.lineHeight, 19);
  const badgeBottom = dense ? 4 : 6;
  const badgePadV = dense ? 1 : 2;
  return StyleSheet.create({
    card: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    body: { flex: 1 },
    pressed: { opacity: 0.85 },
    photo: { backgroundColor: C.imageBg, padding: pad },
    image: { width: '100%', aspectRatio: 1 },
    imageWide: { aspectRatio: 4 / 3 },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.sm },
    badge: {
      position: 'absolute', left: badgeBottom, bottom: badgeBottom, backgroundColor: C.accent, borderRadius: Radius.sm,
      paddingHorizontal: dense ? 4 : 5, paddingVertical: badgePadV, maxWidth: '92%',
    },
    badgeText: {
      ...T.text.badge,
      fontSize: dense ? 13 : Math.min(T.text.badge.fontSize, 15),
      lineHeight: badgeLine,
      color: '#fff',
    },
    // Above the badge line, so a word badge («ΠΡΟΣΦΟΡΑ») keeps the full width.
    photoLogo: { position: 'absolute', right: badgeBottom, bottom: badgeBottom + badgeLine + badgePadV * 2 + 4 },
    text: { paddingHorizontal: pad, paddingTop: pad, paddingBottom: pad, gap: dense ? 1 : 2 },
    logoBox: {
      width: dense ? 22 : 26, height: dense ? 22 : 26, borderRadius: 5, backgroundColor: '#fff',
      borderWidth: 1, borderColor: C.line, padding: 1, alignItems: 'center', justifyContent: 'center',
    },
    logo: { width: '100%', height: '100%' },
    chain: { ...T.text.caption, ...small, fontFamily: Fonts.sans700 },
    title: { ...T.text.secondary, ...name, color: C.ink, minHeight: name.lineHeight * nameLines },
    // minHeight: a product with no size keeps the line, so prices line up.
    size: { ...T.text.caption, ...small, color: C.ink3Text, minHeight: small?.lineHeight ?? T.text.caption.lineHeight },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', columnGap: dense ? 4 : 6, flexWrap: 'wrap', marginTop: dense ? 1 : 2 },
    price: { ...T.text.price, fontSize: price, lineHeight: Math.round(price * 1.2), color: C.ink, letterSpacing: dense ? -0.3 : -0.4, fontVariant: ['tabular-nums'] },
    priceSale: { color: C.accentText },
    was: { ...T.text.caption, ...small, color: C.ink3Text, textDecorationLine: 'line-through' },
    add: {
      position: 'absolute', top: dense ? 4 : 6, right: dense ? 4 : 6, width: add, height: add, borderRadius: add / 2,
      backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.surface,
    },
    addDone: { backgroundColor: C.brand2 },
    hide: { position: 'absolute', top: 0, left: 0, width: dense ? 44 : HIT, height: dense ? 44 : HIT, alignItems: 'center', justifyContent: 'center' },
    hideDisc: {
      width: dense ? 22 : 26, height: dense ? 22 : 26, borderRadius: dense ? 11 : 13, backgroundColor: C.surface,
      borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center',
    },
  });
};
