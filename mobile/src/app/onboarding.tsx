// First run, one page (owner 12-11: «make it less complicated»; 2027-01-01: few words): where
// you shop. One tap on «Ξεκίνα» is «Όλα τα καταστήματα». What the app does, the pages
// themselves show; the anonymous statistics are asked on the home after three days
// (lib/ask-card), where the question is seen. Large text on purpose (older audience),
// whatever the text-size setting. Finishing sets `onboarded`, which flips the root layout's
// guards and lands the shopper on the tabs.
import { useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { updateSettings, useSettings } from '@/lib/settings';
import { AllChainsTile, ChainTile, TileGrid } from '@/components/chain-tile';
import { useChainList } from '@/components/filters/use-chain-list';
import { Fonts, Radius, Space, useTypeLarge, type TypeScale, type Palette } from '@/constants/theme';

const SHOWN = [
  { id: true, label: 'Μόνο αυτά' },
  { id: false, label: 'Όλα, αυτά πρώτα' },
];

export default function Onboarding() {
  // Always the large scale here, in the active palette.
  const BIG = useTypeLarge();
  const styles = useMemo(() => makeStyles(BIG), [BIG]);
  const { myChains, onlyMine } = useSettings();
  const { chains, failed, retry } = useChainList();

  const toggleChain = (id: string) =>
    updateSettings({ myChains: myChains.includes(id) ? myChains.filter((c) => c !== id) : [...myChains, id] });

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brand}>
          <Image source={require('../../assets/images/icon.png')} style={styles.brandIcon} accessibilityIgnoresInvertColors />
          <Text style={styles.brandText}>Προσφορές Παντού</Text>
        </View>
        <View style={styles.block}>
          <View style={styles.head}>
            <Text style={styles.h1} accessibilityRole="header">Πού ψωνίζεις;</Text>
            <Text style={styles.text}>Όλες οι προσφορές τους μαζί.</Text>
          </View>
          {chains.length > 0 ? (
            <>
              {/* One tap for «anywhere» (owner 12-11). */}
              <AllChainsTile selected={myChains.length === 0} onPress={() => updateSettings({ myChains: [] })} />
              {/* Three to a row: in two, the ninth store (and Μασούτης, a tester's own
                  store) sat below the fold on a 360 px phone (round 5). */}
              <TileGrid columns={3}>
                {chains.map((c) => (
                  <ChainTile key={c.id} chain={c} compact selected={myChains.includes(c.id)} onPress={() => toggleChain(c.id)} />
                ))}
              </TileGrid>
            </>
          ) : failed ? (
            <View style={styles.errorBox}>
              <Text style={styles.text}>Δεν φορτώθηκαν τα καταστήματα.</Text>
              {retry ? (
                <Pressable style={styles.primary} onPress={retry} accessibilityRole="button">
                  <Text style={styles.primaryText}>Δοκίμασε ξανά</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Text style={styles.muted}>Φόρτωση καταστημάτων…</Text>
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {/* Asked here, not only in Settings: two testers who shop at two stores never found
            «Μόνο τα καταστήματά μου» (round 2). Beside the button: under the stores it
            appeared below the screen and nobody saw it (2027-01-01). */}
        {myChains.length > 0 ? (
          <View style={styles.only} accessibilityRole="radiogroup">
            {SHOWN.map((o) => (
              <Pressable
                key={String(o.id)}
                style={[styles.option, onlyMine === o.id && styles.optionOn]}
                onPress={() => updateSettings({ onlyMine: o.id })}
                accessibilityRole="radio"
                accessibilityState={{ checked: onlyMine === o.id }}>
                <Text style={[styles.optionText, onlyMine === o.id && styles.optionTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Pressable style={styles.primary} onPress={() => updateSettings({ onboarded: true })} accessibilityRole="button">
          <Text style={styles.primaryText}>Ξεκίνα</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[6], paddingTop: Space[5], flexGrow: 1 },
    brand: { flexDirection: 'row', alignItems: 'center', gap: Space[2], marginBottom: Space[5] },
    brandIcon: { width: 32, height: 32, borderRadius: 8 },
    brandText: { ...T.text.bodyStrong, color: C.brandText },
    block: { gap: Space[4] },
    head: { gap: Space[1] },
    h1: { ...T.text.hero, color: C.ink },
    text: { ...T.text.body, color: C.ink2 },
    muted: { ...T.text.body, color: C.ink3Text },
    errorBox: { gap: Space[3], alignItems: 'flex-start' },
    footer: { padding: Space[6], paddingTop: Space[3], gap: Space[3] },
    only: { flexDirection: 'row', gap: Space[2] },
    option: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space[1], borderRadius: Radius.pill, borderWidth: 2, borderColor: C.line2, backgroundColor: C.surface },
    optionOn: { borderColor: C.brand, backgroundColor: C.bgSoft },
    optionText: { fontFamily: Fonts.sans700, fontSize: 16, lineHeight: 22, color: C.ink, textAlign: 'center' },
    optionTextOn: { color: C.brandText },
    primary: { backgroundColor: C.brand, borderRadius: Radius.pill, minHeight: 56, paddingHorizontal: Space[6], alignItems: 'center', justifyContent: 'center' },
    primaryText: { ...T.text.button, color: '#fff' },
  });
