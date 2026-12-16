// The way into «Όλα τα προϊόντα» (owner 2026-12-11: visible access to the
// whole catalogue, well categorised like gov.gr «Πόσο Κάνει»). One wide row,
// on Αρχική and on Προσφορές.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path, Rect } from 'react-native-svg';
import { CategoryIcon } from '@/components/home/icons';
import { useChains } from '@/lib/chains';
import { Space, useType } from '@/constants/theme';

// Browse group id (server lib/browse-tree.ts) → the aisle drawing that fits.
const GROUP_ICON: Record<string, string> = {
  fresh: 'Φρούτα & Λαχανικά',
  meat: 'Κρέας & Ψάρι',
  dairy: 'Γαλακτοκομικά & Είδη Ψυγείου',
  cheese: 'Τυριά & Αλλαντικά',
  bakery: 'Αρτοποιία',
  cooking: 'Είδη Παντοπωλείου',
  pasta: 'Είδη Παντοπωλείου',
  canned: 'Κονσέρβες',
  frozen: 'Κατεψυγμένα',
  snacks: 'Σνακ & Γλυκά',
  drinks: 'Κάβα',
  care: 'Προσωπική Φροντίδα',
  home: 'Είδη Καθαρισμού & Σπιτιού',
  baby: 'Βρεφικά Είδη',
  pets: 'Είδη Κατοικιδίων',
};

export function GroupIcon({ id, size = 26, color }: { id: string; size?: number; color: string }) {
  return <CategoryIcon id={GROUP_ICON[id] ?? 'Άλλο'} size={size} color={color} />;
}

export function GridIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round">
      <Rect x={3.5} y={3.5} width={7} height={7} rx={1.5} />
      <Rect x={13.5} y={3.5} width={7} height={7} rx={1.5} />
      <Rect x={3.5} y={13.5} width={7} height={7} rx={1.5} />
      <Rect x={13.5} y={13.5} width={7} height={7} rx={1.5} />
    </Svg>
  );
}

export function ListIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3.5} y={4.5} width={4} height={4} rx={1} />
      <Rect x={3.5} y={15.5} width={4} height={4} rx={1} />
      <Path d="M11 6.5h9.5M11 17.5h9.5" />
    </Svg>
  );
}

export function Chevron({ color, size = 20 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 6l6 6-6 6" />
    </Svg>
  );
}

// The names of store ids, for «σε: Lidl» lines.
export function useStoreNames(ids: string[] | null | undefined): string {
  const chains = useChains();
  return (ids ?? []).map((id) => chains.find((c) => c.id === id)?.name ?? id).join(', ');
}

// stores: opened from one store's offers (Αρχική → Lidl), the catalogue stays
// that store's (owner 2026-12-16: it went back to every store's products).
export function BrowseEntry({ stores }: { stores?: string[] } = {}) {
  const T = useType();
  const C = T.c;
  const names = useStoreNames(stores);
  const sub = names ? `Κάθε προϊόν σε: ${names}` : 'Κάθε προϊόν, ανά κατηγορία';
  return (
    <Pressable
      onPress={() => router.push(stores && stores.length > 0 ? { pathname: '/browse', params: { stores: stores.join(',') } } : '/browse')}
      accessibilityRole="button"
      accessibilityLabel={`Όλα τα προϊόντα: ${sub}, σε προσφορά ή όχι`}
      style={({ pressed }) => [styles.row, { backgroundColor: C.surface, borderColor: C.line2 }, pressed && { opacity: 0.85 }]}>
      <View style={[styles.icon, { backgroundColor: C.bgSoft }]}>
        <GridIcon color={C.brandText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[T.text.bodyStrong, { color: C.ink }]}>Όλα τα προϊόντα</Text>
        <Text style={[T.text.secondary, { color: C.ink2 }]}>{sub}</Text>
      </View>
      <Chevron color={C.ink2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[3],
    paddingVertical: Space[3],
    paddingHorizontal: Space[4],
    borderRadius: 16,
    borderWidth: 1,
  },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
