// An offers aisle opened from Αναζήτηση, as a page ON TOP of the search: the
// phone's Back returns to the results. It used to switch to the Προσφορές tab,
// and Back could not find the search again (persona round 7: Κατερίνα, Κώστας).
// The same screen as the Προσφορές tab, with the aisle's name in the top bar.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMeta } from '@/lib/chains';
import DealsScreen from './(tabs)/deals';

export default function AisleScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const id = Array.isArray(category) ? category[0] : category;
  const title = useMeta().meta?.categories.find((c) => c.id === id)?.full ?? 'Προσφορές';
  return (
    <>
      <Stack.Screen options={{ title }} />
      <DealsScreen asPage />
    </>
  );
}
