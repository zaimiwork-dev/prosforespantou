// «Τα βασικά της εβδομάδας» — the page behind the home rail's «Δες περισσότερα»:
// one best-value offer for every household basic (milk, bread, eggs, feta, …),
// most bought first, as the same two-column card grid as Προσφορές. With «Μόνο
// τα καταστήματά μου» on, the offers come from those stores only (server).
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useSettings } from '@/lib/settings';
import { DealCardView } from '@/components/deal-card';
import { dealsApart } from '@/lib/tell-apart';
import { StaleBanner } from '@/components/ui/stale-banner';
import { Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export default function EssentialsScreen() {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { width } = useWindowDimensions();
  const { myChains, onlyMine } = useSettings();
  const only = onlyMine && myChains.length > 0;
  const state = useApi(`essentials:${only ? myChains.join(',') : 'all'}`, (signal) => api.essentials({ chains: myChains, only }, signal));
  const deals = useMemo(() => state.data?.deals ?? [], [state.data]);
  const apart = useMemo(() => dealsApart(deals), [deals]);
  const cardWidth = (width - Space[4] * 2 - Space[3]) / 2;

  let empty: React.ReactNode = null;
  if (state.loading) {
    empty = (
      <View style={styles.state}>
        <ActivityIndicator size="large" color={C.brandText} />
      </View>
    );
  } else if (state.error) {
    empty = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>Δεν φορτώθηκαν οι προσφορές</Text>
        <Text style={styles.stateText}>Έλεγξε τη σύνδεσή σου στο ίντερνετ.</Text>
        <Pressable style={styles.button} onPress={state.refresh} accessibilityRole="button">
          <Text style={styles.buttonText}>Δοκίμασε ξανά</Text>
        </Pressable>
      </View>
    );
  } else {
    empty = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>Δεν υπάρχουν προσφορές για τα βασικά αυτή την εβδομάδα</Text>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.screen}
      data={deals}
      keyExtractor={(d) => d.id}
      numColumns={2}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={7}
      renderItem={({ item, index }) => <DealCardView deal={item} width={cardWidth} position={index} apart={apart.get(item.id)} />}
      columnWrapperStyle={styles.row}
      ListHeaderComponent={
        deals.length > 0 || state.stale ? (
          <View style={styles.head}>
            {state.stale ? <StaleBanner updatedAt={state.updatedAt} onRetry={state.refresh} /> : null}
            {deals.length > 0 ? (
              <Text style={styles.lead}>
                Μία προσφορά για κάθε είδος που αγοράζεις συχνά{only ? ', από τα καταστήματά σου' : ''}. Συγκρίνουμε ανά κιλό ή λίτρο.
              </Text>
            ) : null}
          </View>
        ) : undefined
      }
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={C.brandText} colors={[C.brandText]} />}
      contentContainerStyle={styles.content}
    />
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { paddingBottom: Space[7] },
    head: { paddingHorizontal: Space[4], paddingTop: Space[4], paddingBottom: Space[3] },
    lead: { ...T.text.body, color: C.ink2 },
    row: { paddingHorizontal: Space[4], gap: Space[3], marginBottom: Space[3] },
    state: { alignItems: 'center', justifyContent: 'center', padding: Space[6], paddingTop: Space[7] },
    stateTitle: { ...T.text.bodyStrong, color: C.ink, textAlign: 'center' },
    stateText: { ...T.text.body, color: C.ink2, marginTop: Space[2], textAlign: 'center' },
    button: { marginTop: Space[5], backgroundColor: C.brand, borderRadius: Radius.pill, paddingHorizontal: Space[6], minHeight: 52, justifyContent: 'center' },
    buttonText: { ...T.text.button, color: '#fff' },
  });
