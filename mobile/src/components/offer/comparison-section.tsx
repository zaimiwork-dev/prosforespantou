// «Σε άλλα καταστήματα» — the cross-chain price spread, cheapest first, with
// the offer being viewed included so the shopper sees the whole picture.
// Laid out like Trolley's comparison: plain rows on the page, the cheapest one
// raised as a white card. Every row names the store's OWN product (persona test
// r8, Ελένη: «store, size, price only» — she could not tell the lactose-free
// milk from the ordinary one). Offer rows open that chain's offer page; shelf
// rows («Κανονική τιμή», a price seen on the chain's shelf, not an offer) open
// the store's item page when the server sends its item code.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { formatShortDate } from '@shared/expiry-label';
import type { ComparisonRow, DealCard } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { formatPrice, formatUnitPrice } from '@/lib/format';
import { ChainLogo } from '@/components/product-photo';
import { useSettings } from '@/lib/settings';
import { behind, byBest, cheapestWord, claimsOf, SAME_PRICE, sameEverywhere, sameMeasure, scopeComparison } from './comparison-scope';
import { eachWithGift, offerUnitPrice } from '@shared/offer-unit';
import { packAtEnd, prettySize } from '@shared/pack-info';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';

type Row = {
  key: string;
  chain: string | null;
  price: number;
  unit: DealCard['unit'];
  kind: 'current' | 'offer' | 'shelf';
  checkedAt?: string;
  // The store's own product name (without the size, shown on its own line).
  title: string | null;
  // Shelf rows: the store's item code → /item/[chain]/[code].
  code?: string | null;
  // Each store's pack size, so the shopper sees the rows buy the same thing
  // (persona test r3). null when the name states none.
  size: string | null;
  // «Με 2+1 δώρο: 0,52 € το ένα», «Με Lidl Plus: 5,43 €»: the price beside is
  // for one, for everyone; these say how it gets lower.
  extras: string[];
  lowest?: number;
  how?: 'gift' | 'member';
};

const extrasOf = (deal: DealCard | null, member?: { price: number; words: string }): Pick<Row, 'extras' | 'lowest' | 'how'> => {
  const gift = deal ? eachWithGift(deal.name, deal.sticker, deal.price) : null;
  const lowest = Math.min(gift?.each ?? Infinity, member?.price ?? Infinity);
  return {
    extras: [
      ...(gift ? [`Με ${gift.pay}+${gift.take - gift.pay} δώρο: ${formatPrice(gift.each)} το ένα`] : []),
      ...(member ? [`${member.words}: ${formatPrice(member.price)}`] : []),
    ],
    ...(Number.isFinite(lowest) ? { lowest, how: gift && gift.each <= lowest ? ('gift' as const) : ('member' as const) } : {}),
  };
};

export function ComparisonSection({ current, comparison, ended }: { current: DealCard; comparison: ComparisonRow[]; ended: boolean }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const { onlyMine, myChains } = useSettings();
  const [showAll, setShowAll] = useState(false);
  const allRows: Row[] = sameMeasure(([
    { key: current.id, chain: current.chain, price: current.price, unit: current.unit, kind: 'current' as const, size: current.size, title: current.title || current.name, ...extrasOf(current) },
    ...comparison.map((r, i): Row =>
      r.type === 'offer'
        ? { key: r.deal.id, chain: r.deal.chain, price: r.deal.price, unit: r.deal.unit, kind: 'offer', size: r.deal.size, title: r.deal.title || r.deal.name, ...extrasOf(r.deal, r.member) }
        : {
            key: `shelf-${r.chain}-${i}`,
            chain: r.chain,
            price: r.price,
            // The same rule as the offers' rows: without it only they had «€/κιλό» (persona test r9).
            unit: r.name ? offerUnitPrice({ name: r.name, price: r.price }) : null,
            kind: 'shelf',
            checkedAt: r.checkedAt || r.recordedAt,
            size: prettySize(packAtEnd(r.name).size),
            title: r.name ? packAtEnd(r.name).title : null,
            code: r.code ?? null,
            ...extrasOf(null, r.member),
          },
    ),
  ] as Row[]).sort(byBest));
  const { shown: rows, hidden } = scopeComparison(allRows, onlyMine ? myChains : null, showAll, ended);
  // Claims are about every store, the hidden ones too: «Φθηνότερο εδώ κατά 0,11 €»
  // became 0,01 € when a store the shopper had left out came in (persona test r10).
  const { lead } = claimsOf(allRows, ended);
  const same = !ended && sameEverywhere(allRows);
  // «3,75 €/κιλό» on every row says the same thing seven times when the packs are equal.
  const samePack = allRows.every((r) => r.size !== null && r.size === allRows[0].size);

  if (comparison.length === 0) {
    return (
      <View>
        <Text style={styles.empty}>Δεν βρήκαμε το ίδιο προϊόν σε άλλο κατάστημα ακόμα</Text>
        <Pressable
          style={styles.similar}
          onPress={() => router.navigate({ pathname: '/search', params: { q: current.title || current.name, t: String(Date.now()) } })}
          accessibilityRole="button"
          accessibilityLabel="Ψάξε παρόμοια προϊόντα">
          <Text style={styles.similarText}>Ψάξε παρόμοια</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      {same ? <Text style={styles.leadLine}>{SAME_PRICE}</Text> : null}
      {lead >= 0.01 ? <Text style={styles.leadLine}>Φθηνότερο εδώ κατά {formatPrice(lead)}</Text> : null}
      <View style={styles.list}>
      {rows.map((row, i) => {
        const chain = chains.find((c) => c.id === row.chain);
        const name = chain?.name ?? row.chain ?? '';
        // Ties share the tag: 8,32 € at two chains are both the cheapest, and
        // naming only one would send the shopper to it for no reason.
        const best = same ? null : cheapestWord(row, allRows, ended);
        const diff = behind(row, rows, ended);
        // The store's product name runs the row's full width under the store
        // and price (beside the price it wrapped to 9 lines in large text).
        const body = (
          <>
            <View style={styles.top}>
              {chain?.logoUrl ? <ChainLogo uri={chain.logoUrl} style={styles.logo} /> : <View style={styles.logo} />}
              <View style={styles.mid}>
                <Text style={styles.chain}>{name}</Text>
                {!row.title && row.size ? <Text style={styles.note}>{row.size}</Text> : null}
                {best && !(row.kind === 'current' && lead >= 0.01) ? <Text style={styles.best}>{best}</Text> : null}
                {row.kind === 'current' ? <Text style={styles.current}>Αυτή η προσφορά</Text> : null}
                {row.kind === 'shelf' ? (
                  <Text style={styles.note}>
                    Κανονική τιμή{row.checkedAt ? ` · ${formatShortDate(row.checkedAt)}` : ''}
                  </Text>
                ) : null}
                {row.extras.map((text) => <Text key={text} style={styles.extra}>{text}</Text>)}
              </View>
              <View style={styles.right}>
                <Text style={styles.price}>{formatPrice(row.price)}</Text>
                {row.unit && !samePack ? <Text style={styles.sub}>{formatUnitPrice(row.unit)}</Text> : null}
                {!best && diff > 0.004 ? <Text style={styles.diff}>+{formatPrice(diff)}</Text> : null}
              </View>
            </View>
            {/* This offer's own name is the title of the page; a size only when the packs differ. */}
            {row.title && row.kind !== 'current' ? (
              <Text style={styles.itemName}>
                {row.title}
                {row.size && !samePack ? ` · ${row.size}` : ''}
              </Text>
            ) : null}
          </>
        );
        const rowStyle = [styles.row, i > 0 && styles.rowLine];
        const open =
          row.kind === 'offer'
            ? () => router.push({ pathname: '/offer/[id]', params: { id: row.key } })
            : row.kind === 'shelf' && row.chain && row.code
              ? () => router.push({ pathname: '/item/[chain]/[code]', params: { chain: row.chain as string, code: row.code as string } })
              : null;
        return open ? (
          <Pressable
            key={row.key}
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel={`${name}${row.title ? `, ${row.title}` : ''}${row.size ? ` ${row.size}` : ''}, ${formatPrice(row.price)}${row.extras.map((t) => `, ${t}`).join('')}`}
            style={({ pressed }) => [rowStyle, pressed && styles.pressed]}>
            {body}
          </Pressable>
        ) : (
          <View key={row.key} style={rowStyle}>
            {body}
          </View>
        );
      })}
      </View>
      {hidden > 0 ? (
        <Pressable
          style={styles.similar}
          onPress={() => setShowAll(true)}
          accessibilityRole="button">
          <Text style={styles.similarText}>
            {hidden === 1 ? 'Δες και 1 ακόμα κατάστημα' : `Δες και τα άλλα ${hidden} καταστήματα`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    empty: { ...T.text.body, color: C.ink2 },
    // Room at the sides: with large letters the words touched the border (persona test r9).
    similar: {
      marginTop: Space[3],
      minHeight: 52,
      paddingHorizontal: Space[4],
      paddingVertical: Space[2],
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: Radius.pill,
      borderWidth: 2,
      borderColor: C.brandText,
      backgroundColor: C.surface,
    },
    similarText: { ...T.text.button, textAlign: 'center', color: C.brandText },
    leadLine: { ...T.text.bodyStrong, color: C.good, marginBottom: Space[2] },
    list: { backgroundColor: C.surface, borderRadius: Radius.lg, paddingHorizontal: Space[3] },
    row: {
      minHeight: 56,
      paddingVertical: Space[2] + 2,
    },
    rowLine: { borderTopWidth: 1, borderTopColor: C.line },
    pressed: { opacity: 0.85 },
    top: { flexDirection: 'row', alignItems: 'center', gap: Space[3] },
    logo: { width: 28, height: 28, borderRadius: 4, backgroundColor: '#fff' },
    mid: { flex: 1, gap: 2 },
    chain: { ...T.text.title, fontFamily: Fonts.sans700, color: C.ink },
    // Lined up with the store name (logo 28 + gap).
    itemName: { ...T.text.caption, color: C.ink3Text, marginLeft: 28 + Space[3] },
    sub: { ...T.text.secondary, color: C.ink3Text, textAlign: 'right' },
    note: { ...T.text.secondary, color: C.ink3Text },
    extra: { ...T.text.secondary, color: C.ink2 },
    current: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.brandText },
    best: { ...T.text.badge, color: C.good },
    right: { alignItems: 'flex-end', flexShrink: 0 },
    price: { ...T.text.price, fontSize: Math.round(T.text.price.fontSize * 0.85), color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    diff: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.accentText },
  });
