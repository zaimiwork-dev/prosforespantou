// «Σε ποιο κατάστημα βγαίνει φθηνότερα» — the shopping list priced at each
// chain. Numbers and sentences come from the shared src/lib/list-basket.ts
// (the website's list says the same thing); the prices are the rows each
// item's comparison sheet shows (GET /api/v1/list-prices, read once per list
// by lib/list-prices useListPrices; compared in the list screen).
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { basketText, type BasketComparison } from '@shared/list-basket';
import { useChains } from '@/lib/chains';
import { formatPrice } from '@/lib/format';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// The card says the one thing (the lead) and the per-store rows wait behind a
// button: three rows under the list read as clutter and confused the owner
// («why does it say the list costs less at Σκλαβενίτης?», 2026-12-09).

// `comparison`: the list's offers only (compared in the list screen). Typed
// lines stay out of it, as in the total under it («Χωρίς …»); only the line at
// the top of the list prices them by their closest offer (owner 12-13).
export function ListBasketCard({ comparison, unpriced = 0 }: { comparison: BasketComparison; unpriced?: number }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const [all, setAll] = useState(false);

  const nameOf = (id: string) => chains.find((c) => c.id === id)?.name ?? id;
  const text = basketText(comparison, formatPrice, nameOf, unpriced);
  if (!text.lead) return null;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.title} accessibilityRole="header">Σε ποιο κατάστημα βγαίνει φθηνότερα</Text>
      <Text style={styles.lead}>{text.lead}</Text>
      {(all ? text.rows : []).map((r) => (
        <View key={r.chain} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: chains.find((c) => c.id === r.chain)?.color ?? C.ink2 }]} />
          <View style={styles.rowBody}>
            <Text style={styles.chain}>{nameOf(r.chain)}</Text>
            <Text style={styles.label}>{r.label}</Text>
            <Text style={r.tone === 'cheaper' ? styles.cheaper : styles.other}>{r.detail}</Text>
          </View>
        </View>
      ))}
      {!all && text.rows.length > 0 ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={styles.more}>
          <Text style={styles.moreText}>Δες ανά κατάστημα</Text>
        </Pressable>
      ) : null}
      <Text style={styles.note}>{text.note}</Text>
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    card: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, padding: Space[4], marginBottom: Space[4] },
    title: { ...T.text.bodyStrong, color: C.ink },
    lead: { ...T.text.body, color: C.ink, marginTop: Space[1], marginBottom: Space[2] },
    row: { flexDirection: 'row', gap: Space[3], paddingVertical: Space[2], borderTopWidth: 1, borderTopColor: C.line },
    dot: { width: 12, height: 12, borderRadius: 6, marginTop: 5 },
    rowBody: { flex: 1, minWidth: 0 },
    chain: { ...T.text.bodyStrong, color: C.ink },
    label: { ...T.text.body, color: C.ink2, fontVariant: ['tabular-nums'] },
    cheaper: { ...T.text.bodyStrong, color: C.brandText, fontVariant: ['tabular-nums'] },
    other: { ...T.text.body, color: C.ink2, fontVariant: ['tabular-nums'] },
    more: { minHeight: 48, justifyContent: 'center', borderTopWidth: 1, borderTopColor: C.line },
    moreText: { ...T.text.bodyStrong, fontFamily: Fonts.sans700, color: C.brandText },
    note: { ...T.text.caption, color: C.ink3Text, marginTop: Space[2] },
  });
