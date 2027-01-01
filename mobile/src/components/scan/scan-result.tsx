// What a scanned barcode is: the product with its price at each store, cheapest
// first (the same rows as its page), «Στη λίστα» and «Σκάναρε άλλο». A tap on the
// product opens its page. Nearly always one product; when stores disagree about
// the number, each of them with its price, and the shopper sees which one it is.
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import type { PricePoint, ScannedItem } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { tap } from '@/lib/haptics';
import { besideName } from '@/lib/scan';
import { useSettings } from '@/lib/settings';
import { addNote, addShelfToList, addToList, removeFromList, useShoppingList } from '@/lib/shopping-list';
import { sameEverywhere, scopeComparison } from '@/components/offer/comparison-scope';
import { ProductPhoto } from '@/components/product-photo';
import { BarcodeIcon } from '@/components/scan/barcode-icon';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// The rest are one tap away, on the product's page.
const MAX_STORES = 4;

const open = (it: ScannedItem) => router.push({ pathname: '/item/[chain]/[code]', params: { chain: it.chain, code: it.code } });
const sizeLine = (it: ScannedItem) => besideName(it.name, it.brand, it.unitInfo);

export function ScanResult({ items, onNext }: { items: ScannedItem[]; onNext: () => void }) {
  return items.length === 1 ? <One it={items[0]} onNext={onNext} /> : <Several items={items} onNext={onNext} />;
}

function One({ it, onNext }: { it: ScannedItem; onNext: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const nameOf = (id: string) => chains.find((c) => c.id === id)?.name ?? id;
  // «Μόνο τα καταστήματά μου»: theirs and one cheaper elsewhere, as on the page.
  const { onlyMine, myChains } = useSettings();
  const { shown } = scopeComparison(it.prices, onlyMine ? myChains : null, false);
  const rows = shown.slice(0, MAX_STORES);
  const more = it.prices.length - rows.length;
  // Into the list goes a store they shop at, also when another one is cheaper.
  const theirs = onlyMine && myChains.length > 0 ? shown.find((r) => myChains.includes(r.chain)) : undefined;
  const forList = theirs ?? rows[0] ?? null;
  const size = sizeLine(it);

  return (
    <>
      <ScrollView style={s.scroll} bounces={false}>
        <Pressable
          onPress={() => open(it)}
          accessibilityRole="button"
          accessibilityLabel={[it.name, size, rows[0] ? `${formatPrice(rows[0].price)}, ${nameOf(rows[0].chain)}` : null].filter(Boolean).join(', ')}
          accessibilityHint="Ανοίγει το προϊόν"
          style={({ pressed }) => [s.product, pressed && s.pressed]}>
          <View style={s.photo}><ProductPhoto uri={it.imageUrl} style={s.image} emptyStyle={s.noImage} /></View>
          <View style={s.about}>
            <Text style={s.name} numberOfLines={3}>{it.name}</Text>
            {size ? <Text style={s.size} numberOfLines={1}>{size}</Text> : null}
          </View>
          <Text style={s.chevron} accessible={false}>›</Text>
        </Pressable>
        {rows.length === 0 ? (
          <Text style={s.empty}>Δεν έχουμε σημερινή τιμή για αυτό το προϊόν.</Text>
        ) : (
          <View style={s.rows}>
            {rows.map((row) => (
              <PriceRow
                key={row.chain}
                row={row}
                store={nameOf(row.chain)}
                color={chains.find((c) => c.id === row.chain)?.color}
                best={it.prices.length > 1 && !sameEverywhere(it.prices) && row.price - it.prices[0].price < 0.005}
              />
            ))}
          </View>
        )}
        <Pressable onPress={() => open(it)} accessibilityRole="button" style={({ pressed }) => [s.link, pressed && s.pressed]}>
          <Text style={s.linkText}>
            {more > 1 ? `Δες και τα άλλα ${more} καταστήματα` : more === 1 ? 'Δες και 1 ακόμα κατάστημα' : 'Δες το προϊόν'}
          </Text>
        </Pressable>
      </ScrollView>
      <View style={[s.buttons, T.body > 16 && s.stacked]}>
        <ToList it={it} price={forList} store={forList ? nameOf(forList.chain) : ''} />
        <NextButton onPress={onNext} />
      </View>
    </>
  );
}

function PriceRow({ row, store, color, best }: { row: PricePoint; store: string; color?: string; best: boolean }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    <View style={[s.row, best && s.rowBest]} accessible accessibilityLabel={`${store}, ${formatPrice(row.price)}${row.kind === 'offer' ? ', σε προσφορά' : ''}${best ? ', φθηνότερα' : ''}`}>
      <View style={[s.dot, { backgroundColor: color ?? T.c.ink3 }]} />
      <View style={s.store}>
        <Text style={s.storeName} numberOfLines={1}>{store}</Text>
        {best || row.kind === 'offer' ? (
          <Text style={s.tags}>
            {best ? <Text style={s.best}>Φθηνότερα</Text> : null}
            {best && row.kind === 'offer' ? ' · ' : null}
            {row.kind === 'offer' ? <Text style={s.offer}>Σε{'\u00A0'}προσφορά</Text> : null}
          </Text>
        ) : null}
      </View>
      <Text style={s.price}>{formatPrice(row.price)}</Text>
    </View>
  );
}

// The line carries the cheapest price shown; with «Μόνο τα καταστήματά μου», theirs.
function ToList({ it, price, store }: { it: ScannedItem; price: PricePoint | null; store: string }) {
  const T = useType();
  const C = T.c;
  const s = useMemo(() => makeStyles(T), [T]);
  const { items } = useShoppingList();
  const code = price ? price.code ?? (price.chain === it.chain ? it.code : null) : null;
  const id = price?.kind === 'offer' && price.offerId ? price.offerId : price && code ? `shelf:${price.chain}:${code}` : null;
  const line = items.find((i) => (id !== null && i.id === id) || (it.productId !== null && i.productId === it.productId));

  const press = () => {
    tap();
    if (line) {
      showToast({ message: 'Είναι ήδη στη λίστα.', actionLabel: 'Αφαίρεση', onAction: () => void removeFromList(line.id) });
      return;
    }
    if (price?.kind === 'offer' && price.offerId) {
      void addToList({
        id: price.offerId, productId: it.productId, name: it.name, title: it.name, chain: price.chain, price: price.price, imageUrl: it.imageUrl,
        validUntil: new Date(Date.now() + 7 * 86400000).toISOString(), datesFromSource: false,
      });
    } else if (price && code) {
      void addShelfToList({ chain: price.chain, code, name: it.name, price: price.price, imageUrl: it.imageUrl, productId: it.productId });
    } else {
      void addNote(it.name);
    }
    // No «στο …»: Greek store names take different articles.
    showToast({ message: price && id ? `Προστέθηκε στη λίστα: ${store}, ${formatPrice(price.price)}` : 'Προστέθηκε στη λίστα' });
  };

  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={line ? 'Είναι ήδη στη λίστα' : 'Πρόσθεσε στη λίστα'}
      style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.brandText} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
        <Path d={line ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'} />
      </Svg>
      <Text style={s.secondaryText} numberOfLines={1}>Στη λίστα</Text>
    </Pressable>
  );
}

export function NextButton({ onPress }: { onPress: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.button, s.primary, pressed && s.pressed]}>
      <BarcodeIcon size={22} color="#fff" />
      <Text style={s.primaryText} numberOfLines={1}>Σκάναρε άλλο</Text>
    </Pressable>
  );
}

function Several({ items, onNext }: { items: ScannedItem[]; onNext: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  return (
    <>
      <ScrollView style={s.scroll} bounces={false}>
        <Text style={s.title}>Με αυτό το barcode βρήκαμε {items.length} προϊόντα</Text>
        {items.map((it) => {
          const best = it.prices[0];
          const size = sizeLine(it);
          return (
            <Pressable key={`${it.chain}#${it.code}`} onPress={() => open(it)} accessibilityRole="button" style={({ pressed }) => [s.product, s.productOf, pressed && s.pressed]}>
              <View style={s.photo}><ProductPhoto uri={it.imageUrl} style={s.image} emptyStyle={s.noImage} /></View>
              <View style={s.about}>
                <Text style={s.name} numberOfLines={3}>{it.name}</Text>
                {size ? <Text style={s.size} numberOfLines={1}>{size}</Text> : null}
                {best ? <Text style={s.storeName}>{formatPrice(best.price)} · {chains.find((c) => c.id === best.chain)?.name ?? best.chain}</Text> : null}
              </View>
              <Text style={s.chevron} accessible={false}>›</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={s.buttons}><NextButton onPress={onNext} /></View>
    </>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1 },
    title: { ...T.text.bodyStrong, fontSize: T.text.title.fontSize, color: C.ink, marginBottom: Space[2] },
    product: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 88 },
    productOf: { paddingVertical: Space[2], borderTopWidth: 1, borderTopColor: C.line },
    pressed: { opacity: 0.85 },
    photo: { width: 88, height: 88, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.imageBg, padding: 4 },
    image: { width: '100%', height: '100%' },
    noImage: { backgroundColor: C.bgSoft, borderRadius: Radius.sm },
    about: { flex: 1, gap: 2 },
    name: { ...T.text.title, fontFamily: Fonts.sans600, color: C.ink },
    size: { ...T.text.secondary, color: C.ink3Text },
    chevron: { ...T.text.h2, color: C.ink3Text },
    empty: { ...T.text.body, color: C.ink2, marginTop: Space[3] },
    rows: { marginTop: Space[3], gap: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 52, paddingHorizontal: Space[3], paddingVertical: Space[1], borderRadius: Radius.md },
    rowBest: { backgroundColor: C.goodBg },
    dot: { width: 12, height: 12, borderRadius: 6 },
    store: { flex: 1 },
    storeName: { ...T.text.bodyStrong, color: C.ink },
    tags: { ...T.text.caption, color: C.ink3Text },
    best: { fontFamily: Fonts.sans700, color: C.good },
    offer: { fontFamily: Fonts.sans700, color: C.accentText },
    price: { ...T.text.price, fontSize: Math.round(T.text.price.fontSize * 0.85), color: C.ink, fontVariant: ['tabular-nums'] },
    link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[3] },
    linkText: { ...T.text.bodyStrong, color: C.brandText },
    buttons: { flexDirection: 'row', gap: Space[2], marginTop: Space[2] },
    // Large letters: «Σκάναρε άλλο» needs the whole width.
    stacked: { flexDirection: 'column-reverse' },
    button: { flexGrow: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space[2], borderRadius: Radius.pill, borderWidth: 2, paddingHorizontal: Space[3] },
    primary: { backgroundColor: C.brand, borderColor: C.brand },
    primaryText: { ...T.text.button, color: '#fff' },
    secondary: { backgroundColor: C.surface, borderColor: C.brandText },
    secondaryText: { ...T.text.button, color: C.brandText },
  });
