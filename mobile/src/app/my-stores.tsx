// «Τα καταστήματά μου» — pick the stores you shop at. Changes apply at once
// (no save button), as they did inside Ρυθμίσεις (owner 12-11: own screen).
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { updateSettings, useSettings } from '@/lib/settings';
import { AllChainsTile, ChainTile, TileGrid } from '@/components/chain-tile';
import { useChainList } from '@/components/filters/use-chain-list';
import { Radius, Space, useType, type TypeScale } from '@/constants/theme';

export default function MyStoresScreen() {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const { myChains } = useSettings();
  const { chains, failed, retry } = useChainList();

  const toggleChain = (id: string) =>
    updateSettings({ myChains: myChains.includes(id) ? myChains.filter((c) => c !== id) : [...myChains, id] });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.text}>Διάλεξε πού ψωνίζεις. Τις προσφορές τους θα τις βλέπεις πρώτες.</Text>
      <AllChainsTile selected={myChains.length === 0} onPress={() => updateSettings({ myChains: [] })} />
      {chains.length > 0 ? (
        <TileGrid>
          {chains.map((c) => (
            <ChainTile key={c.id} chain={c} selected={myChains.includes(c.id)} onPress={() => toggleChain(c.id)} />
          ))}
        </TileGrid>
      ) : failed ? (
        <View style={styles.errorBox}>
          <Text style={styles.text}>Δεν φορτώθηκαν τα καταστήματα.</Text>
          {retry ? (
            <Pressable onPress={retry} accessibilityRole="button" style={styles.retry}>
              <Text style={[T.text.button, { color: '#fff' }]}>Δοκίμασε ξανά</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={styles.muted}>Φόρτωση καταστημάτων…</Text>
      )}
    </ScrollView>
  );
}

const makeStyles = (T: TypeScale) => {
  const C = T.c;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], gap: Space[3], paddingBottom: Space[7] },
    text: { ...T.text.body, color: C.ink2 },
    muted: { ...T.text.caption, color: C.ink3Text },
    errorBox: { gap: Space[3], alignItems: 'flex-start' },
    retry: { minHeight: 52, paddingHorizontal: Space[6], borderRadius: Radius.pill, backgroundColor: C.brand, justifyContent: 'center' },
  });
};
