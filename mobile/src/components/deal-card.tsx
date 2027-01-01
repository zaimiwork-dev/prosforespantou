// One offer — the app's version of the website card (src/components/
// DiscountCard.js), laid out per DESIGN.md «Offer card». Every display decision
// except expiry wording arrives precomputed in the DealCard (src/lib/api/
// deal-card.ts on the server); expiry is derived here with the website's own
// expiryInfo because it depends on today and a card can sit in a saved list.
//
// Works at 2-column grid width (~173 dp) and in rails: pass `width` for a rail,
// leave it out in a grid cell (the card fills its parent).
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChainLogo, ProductPhoto } from '@/components/product-photo';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { expiryInfo } from '@shared/expiry-label';
import type { DealCard as Deal } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette, readableOn } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { formatPiecePrice, formatPrice, formatUnitPrice } from '@/lib/format';
import { dietLabels } from '@/lib/diet';
import { fitFontSize } from '@/lib/fit-text';
import { cardName, sizeLine, titleOf } from '@/lib/tell-apart';
import { useSettings } from '@/lib/settings';
import { addToList, amountOf, changeQuantity, isByKilo, listedQuantity, listName, useIsListed } from '@/lib/shopping-list';
import { tap } from '@/lib/haptics';
import { noteRailTap } from '@/lib/for-you';
import { Tag } from '@/components/ui/tag';
import { showToast } from '@/components/ui/toast';
import { useToday } from '@/components/use-coming-back';
import { spokenCard, usualPriceOf } from '@/components/deal-card-model';

const ADD_SIZE = 48;

// One honest line, first match wins. Same facts as the website card's chips;
// nothing here is invented.
function tagFor(deal: Deal): { text: string; tone: 'good' | 'neutral' } | null {
  if (deal.isCheapest && deal.compareChains >= 2) {
    // Another store may have the same lowest price: «φθηνότερο από 3 άλλα» counted it as dearer.
    return { text: `Το φθηνότερο σε ${deal.compareChains} καταστήματα`, tone: 'good' };
  }
  // Another store asks the same or less: that first. The green «χαμηλότερη που είχε εδώ» stood
  // on a shampoo that was the dearest of five (persona test r11, Σταύρος; 1,785 cards, 2027-01-01).
  if (deal.compareChains >= 2) return { text: `Σε ${deal.compareChains} καταστήματα`, tone: 'neutral' };
  // Its own history at this store, not a comparison (see offer/[id] VERDICT_LABEL).
  if (deal.verdict === 'lowest') return { text: 'Η χαμηλότερη τιμή που είχε εδώ', tone: 'good' };
  if (deal.verdict === 'good') return { text: 'Κάτω από το συνηθισμένο', tone: 'good' };
  return null;
}

/** Tap = open the offer (or the screen's own action); «+» = add to the list with an undo toast.
 *  Shared by the full card and the small home card (deal-card-compact). */
export function useCardActions(
  deal: Deal,
  { position, source, onPress }: { position?: number; source?: 'for_you'; onPress?: (deal: Deal) => void } = {},
) {
  const { myChains } = useSettings();
  const added = useIsListed(deal.id);
  const add = () => {
    tap();
    const have = listedQuantity(deal.id);
    void addToList(deal);
    showToast({
      message: have ? `Στη λίστα: ${amountOf(have + 1, isByKilo({ name: listName(deal) }))}` : 'Προστέθηκε στη λίστα',
      actionLabel: 'Αναίρεση',
      onAction: () => void changeQuantity(deal.id, -1),
    });
  };
  const open = () => {
    track('deal_click', {
      discountId: deal.id,
      supermarket: deal.chain ?? undefined,
      position,
      context: myChains.length ? (deal.chain && myChains.includes(deal.chain) ? 'mine' : 'other') : undefined,
      page: source,
    });
    if (source === 'for_you') noteRailTap(deal.id);
    // Default: open the product page. A screen passes onPress only when a
    // tap should do something else (e.g. pick a card into the list).
    if (onPress) onPress(deal);
    else router.push({ pathname: '/offer/[id]', params: { id: deal.id } });
  };
  return { open, add, added };
}

/** The badge on the photo: «−N%» when a real old price exists, else the chain's sticker, else «ΠΡΟΣΦΟΡΑ» — our own word, so never on a price the item always has there. */
export function badgeOf(deal: Deal): string | null {
  return deal.percent
    ? `−${deal.percent}%`
    : !deal.originalPrice && !deal.atUsual ? (deal.sticker ?? 'ΠΡΟΣΦΟΡΑ').toLocaleUpperCase('el') : null;
}

export function DealCardView({
  deal,
  width,
  onPress,
  position,
  source,
  apart,
}: {
  deal: Deal;
  width?: number;
  // Where its name parts from a neighbour's that begins the same (lib/tell-apart).
  apart?: readonly number[];
  onPress?: (deal: Deal) => void;
  // Slot in the list, sent with the click statistic when the screen knows it.
  position?: number;
  // The «Για σένα» rail or page: the tap is counted as `page: 'for_you'` and
  // remembered on the phone, so an offer never opened is not shown for ever.
  source?: 'for_you';
}) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const chain = chains.find((c) => c.id === deal.chain);
  const { open, add, added } = useCardActions(deal, { position, source, onPress });
  // Room for the badge along the bottom of the photo (measured; see styles.strip).
  const [stripWidth, setStripWidth] = useState(0);
  // The day itself is an input: a card kept open overnight still said «Λήγει αύριο».
  const today = useToday();
  const exp = useMemo(
    () =>
      expiryInfo({
        validFrom: deal.validFrom,
        validUntil: deal.validUntil,
        updatedAt: deal.updatedAt,
        datesFromSource: deal.datesFromSource,
      }, today),
    [deal.validFrom, deal.validUntil, deal.updatedAt, deal.datesFromSource, today],
  );

  // Always the full chain name: the 2-letter `short` codes (ΣΚ, MM) mean
  // nothing to this audience. When badge + name don't fit on one line the
  // strip wraps and the name drops below the badge (styles.strip).
  const chainName = chain?.name ?? deal.chain ?? '';
  // The site's rule: «−N%» when a real old price exists, else the chain's own
  // sticker text («SUPER ΤΙΜΗ», «1+1»), else «ΠΡΟΣΦΟΡΑ» (was «ΜΟΝΟ»: testers in
  // rounds 2 and 3 did not know what it meant).
  const badge = badgeOf(deal);
  const struck = deal.originalPrice != null;
  const usual = usualPriceOf(deal);
  // At most one chip: an urgent expiry beats the staple label.
  const eyebrow =
    exp.chip && exp.urgent
      ? { text: exp.chip, urgent: true }
      : deal.essential?.label
        ? { text: deal.essential.label, urgent: false }
        : null;

  // The badge's words each stay on one line, the font shrinking to fit — never
  // «ΠΡΟΣΦ…» / «SUPER …» / «7 + 2 ΔΩ…» (round 6; adjustsFontSizeToFit is
  // native-only). Longer texts («ΜΕ 6€-67 ΑΠΟ…») wrap to a second line.
  const badgeSize = badge ? fitFontSize(badge, stripWidth - 12, T.text.badge.fontSize, 'black') : T.text.badge.fontSize;
  const badgeFit = badgeSize === T.text.badge.fontSize ? null
    : { fontSize: badgeSize, lineHeight: Math.round((T.text.badge.lineHeight * badgeSize) / T.text.badge.fontSize) };
  // The store's name the same way: «Σκλαβενίτης» broke into «Σκλαβενίτ / ς»
  // in two columns with large text (12-16). Room = card − padding − logo − gap.
  const chainSize = width ? fitFontSize(chainName, width - 2 * Space[3] - 30 - 8, T.text.bodyStrong.fontSize, 'bold') : T.text.bodyStrong.fontSize;
  const chainFit = chainSize === T.text.bodyStrong.fontSize ? null
    : { fontSize: chainSize, lineHeight: Math.round((T.text.bodyStrong.lineHeight * chainSize) / T.text.bodyStrong.fontSize) };
  const tag = tagFor(deal);
  const diet = dietLabels(deal.name);
  const size = sizeLine(deal.name, deal.size);
  // The name and the small price lines the same way (round 8, Ρούλα, large
  // text: «Απορρυπαντικ / ό», «0,18 €/μεζού…»): the letters shrink a little,
  // only when a word (or the line) would not fit — the card itself is unchanged.
  const room = width ? width - 2 * Space[3] : 0;
  const titleBase = Math.min(T.text.title.fontSize, 19);
  const { text: titleText, size: titleSize } = cardName(titleOf(deal), apart, { width: room, base: titleBase, min: titleBase * 0.8, lines: 3 });
  const titleFit = titleSize === titleBase ? null
    : { fontSize: titleSize, lineHeight: Math.round((Math.min(T.text.title.lineHeight, 24) * titleSize) / titleBase) };
  const lineFit = (text: string) => {
    const base = T.text.secondary.fontSize;
    const size = room ? fitFontSize(text, room, base, 'regular', 0.8, 1) : base;
    return size === base ? null : { fontSize: size, lineHeight: Math.round((T.text.secondary.lineHeight * size) / base) };
  };
  const pieceText = deal.piece ? formatPiecePrice(deal.piece) : '';
  const unitText = deal.unit ? formatUnitPrice(deal.unit) : '';

  return (
    <View style={[styles.card, width ? { width } : null]}>
      {/* The card is several tap areas calling open(), with the «+» as a
          sibling between them: a button nested in a button is invalid on web
          and would also open the product page on native. Only the first area
          is announced to screen readers; the others repeat it. */}
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={spokenCard(deal, chainName, [
          usual !== null ? `κανονικά ${formatPrice(usual)}` : null, pieceText, unitText, eyebrow?.text, tag?.text, ...diet,
        ])}
        style={({ pressed }) => pressed && styles.pressed}>
        <View style={styles.imageWrap}>
          <ProductPhoto uri={deal.imageUrl} style={styles.image} emptyStyle={styles.noImage} />
          <View style={styles.strip} pointerEvents="none" onLayout={(e) => setStripWidth(e.nativeEvent.layout.width)}>
            {badge ? (
              <View style={styles.badge}>
                <Text style={[styles.badgeText, badgeFit]} numberOfLines={2}>{badge}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.text}>
          {/* The chain gets its own line under the photo: on the photo it
              covered the product, and a pill beside the badge had to be cut. */}
          <View style={styles.chainRow}>
            {/* Logo + bold name: «which supermarket is it?» was not clear
                enough from a dot and small text (owner 2026-12-10). */}
            {chain?.logoUrl ? (
              <View style={styles.chainLogoBox}>
                <ChainLogo uri={chain.logoUrl} style={styles.chainLogo} />
              </View>
            ) : (
              <View style={[styles.chainDot, { backgroundColor: chain?.color ?? C.ink3 }]} />
            )}
            {/* Two lines: large text cut it to «ΑΒ Βασιλόπο…» (round 4). */}
            <Text style={[styles.chainText, chainFit, { color: readableOn(chain?.color, C.surface, C.ink2) }]} numberOfLines={2}>
              {chainName}
            </Text>
          </View>
          {eyebrow ? (
            <Text style={[styles.eyebrow, eyebrow.urgent && styles.eyebrowUrgent]} numberOfLines={2}>
              {eyebrow.text}
            </Text>
          ) : null}
          {/* Two lines reserved so prices line up across a grid row. */}
          {/* Three lines: at two, «ΝΟΥΝΟΥ Γάλα … 1,5%» and «… 3,6%» lost the
              part that differs and looked like duplicates (persona test r3). */}
          <Text style={[styles.title, titleFit]} numberOfLines={3}>
            {titleText}
          </Text>
          {size ? (
            <Text style={styles.secondary} numberOfLines={1}>
              {size}
            </Text>
          ) : null}
          {/* From the FULL name, so a cut title never hides it (lib/diet). */}
          {diet.length > 0 ? (
            <Text style={styles.diet} numberOfLines={2}>
              {diet.join(' · ')}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <Pressable onPress={open} accessible={false} style={styles.priceCol}>
        <Text style={[styles.price, struck && styles.priceSale]} numberOfLines={1}>
          {formatPrice(deal.price)}
        </Text>
        {struck ? <Text style={[styles.secondary, styles.was]}>{formatPrice(deal.originalPrice!)}</Text> : null}
      </Pressable>

      {tag ? (
        <Pressable onPress={open} accessible={false} style={styles.tagRow}>
          <Tag text={tag.text} tone={tag.tone} />
        </Pressable>
      ) : null}

      {/* «+» on the photo's TOP-right corner (Instacart). Beside the price it
          did not fit «11,60 €»; at the bottom-right it sat just above the name,
          where a tap meant to open the offer lands — a tester added a baby
          lotion by mistake (persona test r2). A sibling of the card's
          Pressable, so a tap never opens the offer. */}
      <Pressable
        onPress={add}
        accessibilityRole="button"
        accessibilityLabel={`Προσθήκη στη λίστα: ${titleText}`}
        accessibilityState={{ selected: added }}
        style={({ pressed }) => [styles.add, added && styles.addDone, pressed && styles.pressed]}>
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <Path d={added ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'} />
        </Svg>
      </Pressable>

      {usual !== null || deal.unit ? (
        <Pressable onPress={open} accessible={false} style={styles.notes}>
          {usual !== null ? <Text style={styles.secondary}>κανονικά {formatPrice(usual)}</Text> : null}
          {/* A pack: the store's price stays the big number, one piece in small
              letters (owner 2026-12-03). `piece` is absent on an older server. */}
          {/* Two lines at most: a line too long even when smaller wraps, never «…». */}
          {deal.piece ? (
            <Text style={[styles.secondary, lineFit(pieceText)]} numberOfLines={2}>
              {pieceText}
            </Text>
          ) : null}
          {deal.unit ? (
            <Text style={[styles.secondary, lineFit(unitText)]} numberOfLines={2}>
              {unitText}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    card: {
      backgroundColor: C.surface,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: C.line,
      overflow: 'hidden',
      paddingBottom: Space[3],
    },
    pressed: { opacity: 0.85 },
    imageWrap: { backgroundColor: C.imageBg, padding: Space[3] },
    image: { width: '100%', aspectRatio: 1 },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.md },
    // Along the BOTTOM of the photo (round 6): beside the «+» at the top a two-
    // column card left ~100 px, and «ΠΡΟΣΦΟΡΑ» / «SUPER ΤΙΜΗ» were cut.
    strip: {
      position: 'absolute',
      bottom: Space[2],
      left: Space[2],
      right: Space[2],
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      gap: 6,
    },
    // Shrinks and wraps: «−0,90€ ΜΕ 30 ΠΟΝΤΟΥΣ» ran past the card's edge (2026-12-02).
    badge: { flexShrink: 1, maxWidth: '100%', backgroundColor: C.accent, borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 3 },
    badgeText: { ...T.text.badge, color: '#fff' },
    chainRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    chainDot: { width: 12, height: 12, borderRadius: 6 },
    // White tile so dark logos stay visible in dark mode.
    chainLogoBox: { width: 30, height: 30, borderRadius: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, padding: 2, alignItems: 'center', justifyContent: 'center' },
    chainLogo: { width: '100%', height: '100%' },
    chainText: { ...T.text.bodyStrong, flexShrink: 1 },
    text: { paddingHorizontal: Space[3], paddingTop: Space[2], gap: 2 },
    eyebrow: { ...T.text.caption, color: C.brandText },
    eyebrowUrgent: { color: C.accentText },
    // Capped in large mode: at the full 1.3x long Greek words broke mid-word in
    // a two-column card («ΠΑΠΑΔΟΠΟΥΛ-ΟΥ», round 5). The rest of the card scales.
    title: { ...T.text.title, fontSize: Math.min(T.text.title.fontSize, 19), lineHeight: Math.min(T.text.title.lineHeight, 24), color: C.ink, minHeight: Math.min(T.text.title.lineHeight, 24) * 2 },
    diet: { ...T.text.secondary, color: C.good, fontFamily: Fonts.sans700 },
    secondary: { ...T.text.secondary, color: C.ink3Text },
    priceCol: { paddingHorizontal: Space[3], marginTop: 4 },
    price: { ...T.text.price, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    priceSale: { color: C.accentText },
    was: { textDecorationLine: 'line-through' },
    add: {
      position: 'absolute',
      top: Space[2],
      right: Space[2],
      width: ADD_SIZE,
      height: ADD_SIZE,
      borderRadius: ADD_SIZE / 2,
      backgroundColor: C.brand,
      alignItems: 'center',
      justifyContent: 'center',
      // A white ring keeps it readable on any product photo.
      borderWidth: 2,
      borderColor: C.surface,
    },
    addDone: { backgroundColor: C.brand2 },
    tagRow: { paddingHorizontal: Space[2], marginTop: Space[1] },
    notes: { paddingHorizontal: Space[3], gap: 2 },
  });
