// «Για σένα» — the page behind the home rail's «Δες περισσότερα»: up to 40
// offers picked from what this phone's shopper likes and looks at (lib/for-you),
// as the same two-column card grid as «Τα βασικά της εβδομάδας».
import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useForYou } from '@/lib/for-you';
import { DealCardView } from '@/components/deal-card';
import { Space, useType, type Palette, type TypeScale } from '@/constants/theme';

export default function ForYouScreen() {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const { width } = useWindowDimensions();
  const { deals } = useForYou();
  const cardWidth = (width - Space[4] * 2 - Space[3]) / 2;

  return (
    <FlatList
      style={styles.screen}
      data={deals}
      keyExtractor={(d) => d.id}
      numColumns={2}
      renderItem={({ item, index }) => <DealCardView deal={item} width={cardWidth} position={index} source="for_you" />}
      columnWrapperStyle={styles.row}
      ListHeaderComponent={
        deals.length > 0 ? (
          <View style={styles.head}>
            <Text style={styles.lead}>Από όσα σε ενδιαφέρουν.</Text>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <View style={styles.state}>
          <Text style={styles.stateTitle}>Δεν υπάρχουν ακόμα προτάσεις</Text>
          <Text style={styles.stateText}>Μόλις δεις και προσθέσεις στη λίστα μερικά προϊόντα, θα εμφανιστούν εδώ.</Text>
        </View>
      }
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
  });
