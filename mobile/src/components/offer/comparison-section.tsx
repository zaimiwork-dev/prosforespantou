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
import { useSettings } from '@/lib/settings';
import { scopeComparison } from './comparison-scope';
import { prettySize, splitNameAndSize } from '@shared/pack-info';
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
};

export function ComparisonSection({ current, comparison }: { current: DealCard; comparison: ComparisonRow[] }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const { onlyMine, myChains } = useSettings();
  const [showAll, setShowAll] = useState(false);
  const allRows: Row[] = ([
    { key: current.id, chain: current.chain, price: current.price, unit: current.unit, kind: 'current' as const, size: current.size, title: current.title || current.name },
    ...comparison.map((r, i): Row =>
      r.type === 'offer'
        ? { key: r.deal.id, chain: r.deal.chain, price: r.deal.price, unit: r.deal.unit, kind: 'offer', size: r.deal.size, title: r.deal.title || r.deal.name }
        : {
            key: `shelf-${r.chain}-${i}`,
            chain: r.chain,
            price: r.price,
            unit: null,
            kind: 'shelf',
            checkedAt: r.checkedAt || r.recordedAt,
            size: prettySize(splitNameAndSize(r.name).size),
            title: r.name ? splitNameAndSize(r.name).title : null,
            code: r.code ?? null,
          },
    ),
  ] as Row[]).sort((a, b) => a.price - b.price);
  const { shown: rows, hidden } = scopeComparison(allRows, onlyMine ? myChains : null, showAll);
  const cheapest = rows[0];
  const lead = rows[0].kind === 'current' && rows.length > 1 ? rows[1].price - rows[0].price : 0;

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
    <View style={styles.list}>
      {lead >= 0.01 ? <Text style={styles.leadLine}>Φθηνότερο εδώ κατά {formatPrice(lead)}</Text> : null}
      {rows.map((row) => {
        const chain = chains.find((c) => c.id === row.chain);
        const name = chain?.name ?? row.chain ?? '';
        // Ties share the tag: 8,32 € at two chains are both the cheapest, and
        // naming only one would send the shopper to it for no reason.
        const best = row.price - cheapest.price < 0.005;
        const diff = row.price - cheapest.price;
        // The store's product name runs the row's full width under the store
        // and price (beside the price it wrapped to 9 lines in large text).
        const body = (
          <>
            <View style={styles.top}>
              <View style={[styles.dot, { backgroundColor: chain?.color ?? C.ink3 }]} />
              <View style={styles.mid}>
                <Text style={styles.chain}>{name}</Text>
                {!row.title && row.size ? <Text style={styles.note}>{row.size}</Text> : null}
                {best ? <Text style={styles.best}>Φθηνότερα</Text> : null}
                {row.kind === 'current' ? <Text style={styles.current}>Αυτή η προσφορά</Text> : null}
                {row.kind === 'shelf' ? (
                  <Text style={styles.note}>
                    Κανονική τιμή{row.checkedAt ? ` · ελέγχθηκε ${formatShortDate(row.checkedAt)}` : ''}
                  </Text>
                ) : null}
              </View>
              <View style={styles.right}>
                <Text style={styles.price}>{formatPrice(row.price)}</Text>
                {row.unit ? <Text style={styles.sub}>{formatUnitPrice(row.unit)}</Text> : null}
                {!best && diff > 0.004 ? <Text style={styles.diff}>+{formatPrice(diff)}</Text> : null}
              </View>
            </View>
            {row.title ? (
              <Text style={styles.itemName}>
                {row.title}
                {row.size ? ` · ${row.size}` : ''}
              </Text>
            ) : null}
          </>
        );
        const rowStyle = [styles.row, best && styles.rowBest];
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
            accessibilityLabel={`${name}${row.title ? `, ${row.title}` : ''}${row.size ? ` ${row.size}` : ''}, ${formatPrice(row.price)}`}
            style={({ pressed }) => [rowStyle, pressed && styles.pressed]}>
            {body}
          </Pressable>
        ) : (
          <View key={row.key} style={rowStyle}>
            {body}
          </View>
        );
      })}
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
    similar: {
      marginTop: Space[3],
      minHeight: 52,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: Radius.pill,
      borderWidth: 2,
      borderColor: C.brandText,
      backgroundColor: C.surface,
    },
    similarText: { ...T.text.button, color: C.brandText },
    leadLine: { ...T.text.bodyStrong, color: C.good, marginBottom: Space[2] },
    list: { gap: Space[1] },
    row: {
      minHeight: 64,
      gap: Space[1],
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: 'transparent',
      paddingHorizontal: Space[3],
      paddingVertical: Space[3],
    },
    // Raised: white, hairline border and a soft shadow (elevation on Android).
    rowBest: {
      backgroundColor: C.surface,
      borderColor: C.line,
      shadowColor: '#1C2A22',
      shadowOpacity: 0.12,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    pressed: { opacity: 0.85 },
    top: { flexDirection: 'row', alignItems: 'center', gap: Space[3] },
    dot: { width: 12, height: 12, borderRadius: 6 },
    mid: { flex: 1, gap: 2 },
    chain: { ...T.text.title, fontFamily: Fonts.sans700, color: C.ink },
    // Lined up with the store name (dot 12 + gap).
    itemName: { ...T.text.secondary, color: C.ink2, marginLeft: 12 + Space[3] },
    sub: { ...T.text.secondary, color: C.ink3Text, textAlign: 'right' },
    note: { ...T.text.secondary, color: C.ink3Text },
    current: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.brandText },
    best: { ...T.text.badge, color: C.good },
    right: { alignItems: 'flex-end', flexShrink: 0 },
    price: { ...T.text.price, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    diff: { ...T.text.caption, fontFamily: Fonts.sans700, color: C.accentText },
  });
