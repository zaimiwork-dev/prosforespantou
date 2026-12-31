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
import { isExpired, type ListItem } from '@/lib/shopping-list';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// The card says the one thing (the lead) and the per-store rows wait behind a
// button: three rows under the list read as clutter and confused the owner
// («why does it say the list costs less at Σκλαβενίτης?», 2026-12-09).

// `comparison`: the list's offers only (compared in the list screen). Typed
// lines stay out of it, as in the total under it («Χωρίς …»); only the line at
// the top of the list prices them by their closest offer (owner 12-13).
// `items`: the lines compared, so a store's row can name its products («Έχει τα
// 4 από τα 11» did not say which, tester 2026-12-22).
export function ListBasketCard({ comparison, items, unpriced = 0 }: { comparison: BasketComparison; items: ListItem[]; unpriced?: number }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const chains = useChains();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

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
            <Pressable
              onPress={() => setOpen((o) => (o === r.chain ? null : r.chain))}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === r.chain }}
              accessibilityLabel={`${open === r.chain ? 'Κλείσε τα προϊόντα' : 'Δες ποια προϊόντα'}: ${nameOf(r.chain)}`}
              style={styles.which}>
              <Text style={styles.moreText}>{open === r.chain ? 'Κλείσιμο' : 'Δες ποια'}</Text>
            </Pressable>
            {open === r.chain ? <StoreLines lines={comparison.chains.find((c) => c.chain === r.chain)?.lines ?? []} items={items} /> : null}
          </View>
        </View>
      ))}
      {!all && text.rows.length > 0 ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={styles.more}>
          <Text style={styles.moreText}>Δες ανά κατάστημα</Text>
        </Pressable>
      ) : null}
      <Text style={styles.note}>{text.note}{all ? ' Κατάστημα που δεν φαίνεται: δεν βρήκαμε εκεί άλλο προϊόν της λίστας σου.' : ''}</Text>
    </View>
  );
}

// The products behind one row: what each costs there (all its pieces), and what
// it costs on the list now when that is another price.
function StoreLines({ lines, items }: { lines: { id: string; price: number }[]; items: ListItem[] }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  // Named, not only counted: «τα 11 από τα 12» left a shopper to look for the feta (Μαρία, 2026-12-31).
  const missing = items.filter((i) => !isExpired(i) && !lines.some((l) => l.id === i.id));
  return (
    <View>
      {missing.length > 0 ? <Text style={styles.missing}>Δεν βρήκαμε εκεί: {missing.map((i) => i.name).join(', ')}</Text> : null}
      {lines.map((l) => {
        const item = items.find((i) => i.id === l.id);
        if (!item) return null;
        const there = l.price * item.quantity;
        const now = item.price * item.quantity;
        return (
          <View key={l.id} style={styles.line}>
            <Text style={styles.lineName}>{item.quantity > 1 ? `${item.quantity} × ` : ''}{item.name}</Text>
            <View style={styles.linePrices}>
              <Text style={styles.linePrice}>{formatPrice(there)}</Text>
              {Math.abs(there - now) > 0.004 ? <Text style={styles.lineNow}>τώρα {formatPrice(now)}</Text> : null}
            </View>
          </View>
        );
      })}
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
    which: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingRight: Space[4] },
    line: { flexDirection: 'row', alignItems: 'flex-start', gap: Space[3], paddingVertical: Space[2], borderTopWidth: 1, borderTopColor: C.line },
    missing: { ...T.text.secondary, color: C.ink2, paddingBottom: Space[2] },
    lineName: { ...T.text.secondary, color: C.ink, flex: 1, minWidth: 0 },
    linePrices: { alignItems: 'flex-end' },
    linePrice: { ...T.text.bodyStrong, color: C.ink, fontVariant: ['tabular-nums'] },
    lineNow: { ...T.text.secondary, color: C.ink2, fontVariant: ['tabular-nums'] },
    note: { ...T.text.caption, color: C.ink3Text, marginTop: Space[2] },
  });
