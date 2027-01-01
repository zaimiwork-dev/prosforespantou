// The second part of a sorted search: what was also found, under its own heading,
// because the prices start again there (owner 2026-12-16; search-model relatedFrom).
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DealCard } from '@/lib/api';
import { DealCardView } from '@/components/deal-card';
import { dealsApart } from '@/lib/tell-apart';
import { Space, useType } from '@/constants/theme';

export function RelatedDeals({ query, deals, from, cardWidth }: { query: string; deals: DealCard[]; from: number; cardWidth: number }) {
  const T = useType();
  const rows = useMemo(() => {
    const out: DealCard[][] = [];
    for (let i = 0; i < deals.length; i += 2) out.push(deals.slice(i, i + 2));
    return out;
  }, [deals]);
  const apart = useMemo(() => dealsApart(deals), [deals]);
  if (rows.length === 0) return null;
  return (
    <View style={styles.related}>
      <Text style={[T.text.title, { color: T.c.ink, fontFamily: T.text.bodyStrong.fontFamily }]} accessibilityRole="header">
        Σχετικά με «{query}»
      </Text>
      {rows.map((row, i) => (
        <View key={row[0].id} style={styles.row}>
          {row.map((d, j) => (
            <DealCardView key={d.id} deal={d} width={cardWidth} position={from + i * 2 + j} apart={apart.get(d.id)} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  related: { marginTop: Space[6], gap: Space[3] },
  row: { flexDirection: 'row', gap: Space[3] },
});
