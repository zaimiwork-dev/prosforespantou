// First run, two pages (owner 12-11: «make it less complicated»): what the app
// does, then where you shop (with one «Όλα τα καταστήματα» tap) plus a single
// off-by-default switch for the anonymous statistics. The interests page and
// the full-page statistics question are gone; the home learns from what the
// shopper opens (lib/interest). Large text on purpose (older audience),
// whatever the text-size setting. Finishing sets `onboarded`, which flips the
// root layout's guards and lands the shopper on the tabs.
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { setConsentChoice } from '@/lib/analytics';
import { updateSettings, useSettings } from '@/lib/settings';
import { AllChainsTile, ChainTile, TileGrid } from '@/components/chain-tile';
import { useChainList } from '@/components/filters/use-chain-list';
import { BellIcon, CompareIcon, TagIcon } from '@/components/home/icons';
import { Radius, Space, useTypeLarge, type TypeScale, type Palette } from '@/constants/theme';

const STEPS = 2;
const LAST = STEPS - 1;

export default function Onboarding() {
  // Always the large scale here, in the active palette.
  const BIG = useTypeLarge();
  const C = BIG.c;
  const styles = useMemo(() => makeStyles(BIG), [BIG]);
  const [step, setStep] = useState(0);
  // Off until they switch it on: consent must be an active yes (GDPR).
  const [stats, setStats] = useState(false);
  const { myChains, onlyMine } = useSettings();

  // The phone's Back button goes one step back, not out of the app (a tester
  // pressed it on the last step and landed on a blank screen, 2026-12-02).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      setStep(step - 1);
      return true;
    });
    return () => sub.remove();
  }, [step]);
  const { chains, failed, retry } = useChainList();

  const toggleChain = (id: string) =>
    updateSettings({ myChains: myChains.includes(id) ? myChains.filter((c) => c !== id) : [...myChains, id] });

  const finish = () => {
    setConsentChoice(stats ? 'accepted' : 'rejected', 'onboarding');
    updateSettings({ onboarded: true });
  };

  const perks = [
    { icon: TagIcon, text: 'Οι προσφορές της εβδομάδας, χωρίς να ψάχνεις φυλλάδια' },
    { icon: CompareIcon, text: 'Πού είναι φθηνότερο κάθε προϊόν' },
    { icon: BellIcon, text: 'Ειδοποίηση όταν μπει σε προσφορά κάτι που θέλεις' },
  ];

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.progress} accessible accessibilityLabel={`Βήμα ${step + 1} από ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, i) => (
            <View key={i} style={[styles.bar, i <= step && styles.barOn]} />
          ))}
        </View>

        {step === 0 ? (
          <View style={styles.block}>
            <Text style={styles.h1}>Όλες οι προσφορές,</Text>
            <Text style={[styles.h1, styles.h1Italic]}>σε ένα μέρος</Text>
            <Text style={styles.lead}>
              {chains.length > 0 ? `Από ${chains.length} σούπερ μάρκετ, ενημερωμένες κάθε μέρα.` : 'Από τα μεγάλα σούπερ μάρκετ, ενημερωμένες κάθε μέρα.'}
            </Text>
            <View style={styles.perks}>
              {perks.map(({ icon: Icon, text }) => (
                <View key={text} style={styles.perk}>
                  <View style={styles.perkIcon}>
                    <Icon size={30} color={C.brandText} />
                  </View>
                  <Text style={styles.perkText}>{text}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={styles.block}>
            <Text style={styles.h1}>Τα καταστήματά σου</Text>
            <Text style={styles.text}>Διάλεξε πού ψωνίζεις, για να βλέπεις πρώτα τις δικές τους προσφορές.</Text>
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
            ) : null}
            {/* Asked here, not only in Settings: two testers who shop at two
                stores never found «Μόνο τα καταστήματά μου» (round 2). */}
            {chains.length > 0 ? (
              myChains.length > 0 ? (
              <View style={styles.only}>
                <Text style={styles.text}>Τι να σου δείχνουμε;</Text>
                {[
                  { id: true, label: 'Μόνο τα καταστήματά μου' },
                  { id: false, label: 'Όλα τα καταστήματα, τα δικά μου πρώτα' },
                ].map((o) => (
                  <Pressable
                    key={String(o.id)}
                    style={[styles.option, onlyMine === o.id && styles.optionOn]}
                    onPress={() => updateSettings({ onlyMine: o.id })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: onlyMine === o.id }}>
                    <Text style={[styles.optionText, onlyMine === o.id && styles.optionTextOn]}>{o.label}</Text>
                  </Pressable>
                ))}
                {onlyMine ? (
                  <Text style={styles.muted}>Στην αρχική θα βλέπεις και μία σειρά «Αξίζει και αλλού», με τις πολύ μεγάλες προσφορές των άλλων.</Text>
                ) : null}
              </View>
              ) : null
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

            {/* The statistics choice, once, as one switch instead of a whole page
                (owner 12-11: «Μια ερώτηση ακόμα» felt like one page too many).
                Same facts as before; changeable in Ρυθμίσεις. */}
            <Pressable
              style={styles.stats}
              onPress={() => setStats(!stats)}
              accessibilityRole="switch"
              accessibilityState={{ checked: stats }}
              accessibilityLabel="Ανώνυμα στατιστικά. Μετράμε ανώνυμα ποιες προσφορές πατιούνται, χωρίς όνομα, email ή τοποθεσία.">
              <View style={{ flex: 1, gap: Space[1] }}>
                <Text style={styles.optionText}>Βοήθησέ μας να βελτιωθούμε</Text>
                <Text style={styles.small}>Μετράμε ανώνυμα ποιες προσφορές πατιούνται. Χωρίς όνομα, email ή τοποθεσία. Το αλλάζεις στις Ρυθμίσεις.</Text>
              </View>
              <Switch
                value={stats}
                onValueChange={setStats}
                trackColor={{ true: C.brand, false: C.line2 }}
                thumbColor="#fff"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={styles.primary}
          onPress={() => (step < LAST ? setStep(step + 1) : finish())}
          accessibilityRole="button">
          <Text style={styles.primaryText}>{step < LAST ? 'Επόμενο' : 'Ξεκίνα'}</Text>
        </Pressable>
        {step > 0 ? (
          <Pressable style={styles.linkBtn} onPress={() => setStep(step - 1)} accessibilityRole="button">
            <Text style={styles.linkText}>Πίσω</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[6], paddingTop: Space[6], flexGrow: 1 },
    progress: { flexDirection: 'row', gap: Space[2], marginBottom: Space[6] },
    bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.line },
    barOn: { backgroundColor: C.brand },
    block: { gap: Space[4] },
    h1: { ...T.text.hero, color: C.ink },
    h1Italic: { ...T.text.heroItalic, color: C.brandText, marginTop: -Space[3] },
    lead: { ...T.text.body, color: C.ink2 },
    perks: { gap: Space[4], marginTop: Space[3] },
    perk: { flexDirection: 'row', alignItems: 'center', gap: Space[4] },
    perkIcon: { width: 52, height: 52, borderRadius: Radius.md, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
    perkText: { ...T.text.bodyStrong, color: C.ink, flex: 1 },
    text: { ...T.text.body, color: C.ink },
    muted: { ...T.text.body, color: C.ink3Text },
    small: { ...T.text.caption, color: C.ink3Text },
    errorBox: { gap: Space[3], alignItems: 'flex-start' },
    only: { gap: Space[2], marginTop: Space[2] },
    option: { minHeight: 56, justifyContent: 'center', paddingHorizontal: Space[4], paddingVertical: Space[2], borderRadius: Radius.md, borderWidth: 2, borderColor: C.line2, backgroundColor: C.surface },
    optionOn: { borderColor: C.brand, backgroundColor: C.bgSoft },
    optionText: { ...T.text.bodyStrong, color: C.ink },
    optionTextOn: { color: C.brandText },
    stats: { flexDirection: 'row', alignItems: 'center', gap: Space[3], marginTop: Space[3], paddingTop: Space[4], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2, minHeight: 56 },
    footer: { padding: Space[6], paddingTop: Space[3], gap: Space[2] },
    primary: { backgroundColor: C.brand, borderRadius: Radius.pill, minHeight: 56, paddingHorizontal: Space[6], alignItems: 'center', justifyContent: 'center' },
    primaryText: { ...T.text.button, color: '#fff' },
    linkBtn: { minHeight: 52, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Space[2] },
    linkText: { ...T.text.bodyStrong, color: C.brandText },
  });
