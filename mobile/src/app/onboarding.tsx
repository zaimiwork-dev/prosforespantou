// First-run onboarding: what the app does, pick stores (optional), what
// interests you (optional — owner 12-04, after a 22-year-old tester called the
// first home «μπαμπάς app»), and the usage-statistics choice. Large text on purpose (older audience), whatever
// the text-size setting. Finishing sets `onboarded`, which flips the root
// layout's guards and lands the shopper on the tabs.
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { setConsentChoice } from '@/lib/analytics';
import { updateSettings, useSettings } from '@/lib/settings';
import { ChainTile, TileGrid } from '@/components/chain-tile';
import { useChainList } from '@/components/filters/use-chain-list';
import { Chip } from '@/components/chip';
import { useMeta } from '@/lib/chains';
import { noteInterest } from '@/lib/interest';
import { Radius, Space, useTypeLarge, type TypeScale, type Palette } from '@/constants/theme';

const STEPS = 4;
const CONSENT = 3;

export default function Onboarding() {
  // Always the large scale here, in the active palette.
  const BIG = useTypeLarge();
  const styles = useMemo(() => makeStyles(BIG), [BIG]);
  const [step, setStep] = useState(0);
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
  const categories = useMeta().meta?.categories ?? [];
  const [picked, setPicked] = useState<string[]>([]);
  const togglePick = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  // The aisles they tapped count like favourites (lib/interest), so the home
  // opens on their rows; what they browse afterwards takes over.
  const savePicks = () => {
    for (const id of picked) noteInterest('favourite', { category: id });
  };

  const toggleChain = (id: string) =>
    updateSettings({ myChains: myChains.includes(id) ? myChains.filter((c) => c !== id) : [...myChains, id] });

  const choose = (value: 'accepted' | 'rejected') => {
    setConsentChoice(value, 'onboarding');
    updateSettings({ onboarded: true });
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.step}>Βήμα {step + 1} από {STEPS}</Text>

        {step === 0 ? (
          <View style={styles.block}>
            <Text style={styles.h1}>Όλες οι προσφορές,</Text>
            <Text style={[styles.h1, styles.h1Italic]}>σε ένα μέρος</Text>
            <Text style={styles.text}>Βλέπεις τις προσφορές όλων των σούπερ μάρκετ σε ένα μέρος.</Text>
            <Text style={styles.text}>Βρίσκεις πού κάθε προϊόν είναι φθηνότερο, χωρίς να ψάχνεις φυλλάδια.</Text>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={styles.block}>
            <Text style={styles.h1}>Τα καταστήματά σου</Text>
            {/* The count says there is more below the fold: with two tiles a row the
                ninth store sat alone off-screen and a tester never saw it (2026-12-02). */}
            <Text style={styles.text}>Διάλεξε πού ψωνίζεις, για να βλέπεις πρώτα τις δικές τους προσφορές. Μπορείς να το προσπεράσεις.</Text>
            {/* Three to a row: in two, the ninth store (and Μασούτης, a tester's own
                store) sat below the fold on a 360 px phone (round 5). */}
            {chains.length > 0 ? (
              <TileGrid columns={3}>
                {chains.map((c) => (
                  <ChainTile key={c.id} chain={c} compact selected={myChains.includes(c.id)} onPress={() => toggleChain(c.id)} />
                ))}
              </TileGrid>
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
          </View>
        ) : null}

        {step === 2 ? (
          <View style={styles.block}>
            <Text style={styles.h1}>Τι σε ενδιαφέρει;</Text>
            <Text style={styles.text}>Διάλεξε όσα θέλεις, για να βλέπεις πρώτα αυτά. Μπορείς να το προσπεράσεις.</Text>
            <View style={styles.picks}>
              {categories.filter((c) => c.id !== 'Άλλο').map((c) => (
                <Chip key={c.id} label={c.full} selected={picked.includes(c.id)} onPress={() => togglePick(c.id)} />
              ))}
            </View>
          </View>
        ) : null}

        {step === CONSENT ? (
          <View style={styles.block}>
            {/* Short and plain (persona test 2026-12-02: the long version read as
                «scary» to the older testers). Same facts, same equal-weight choice. */}
            <Text style={styles.h1}>Μια ερώτηση ακόμα</Text>
            <Text style={styles.text}>
              Να μετράμε ανώνυμα ποιες προσφορές πατιούνται, για να βελτιώνουμε την εφαρμογή; Χωρίς όνομα, email ή τοποθεσία.
            </Text>
            <Text style={styles.text}>Αν πεις όχι, η εφαρμογή δουλεύει ακριβώς το ίδιο. Το αλλάζεις όποτε θέλεις στις Ρυθμίσεις.</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {step < CONSENT ? (
          <>
            <Pressable
              style={styles.primary}
              onPress={() => {
                if (step === 2) savePicks();
                setStep(step + 1);
              }}
              accessibilityRole="button">
              <Text style={styles.primaryText}>Επόμενο</Text>
            </Pressable>
            <View style={styles.links}>
              {step > 0 ? (
                <Pressable style={styles.linkBtn} onPress={() => setStep(step - 1)} accessibilityRole="button">
                  <Text style={styles.linkText}>Πίσω</Text>
                </Pressable>
              ) : null}
              {/* The statistics choice is never skipped, only the stores. */}
              <Pressable style={styles.linkBtn} onPress={() => setStep(CONSENT)} accessibilityRole="button">
                <Text style={styles.linkText}>Παράλειψη</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <View style={styles.choices}>
              {/* «Ναι» on the right, where the forward action sits (owner 2026-12-03). */}
              <Pressable style={styles.choice} onPress={() => choose('rejected')} accessibilityRole="button">
                <Text style={styles.choiceText}>Όχι</Text>
              </Pressable>
              <Pressable style={styles.choice} onPress={() => choose('accepted')} accessibilityRole="button">
                <Text style={styles.choiceText}>Ναι</Text>
              </Pressable>
            </View>
            <Pressable style={styles.linkBtn} onPress={() => setStep(2)} accessibilityRole="button">
              <Text style={styles.linkText}>Πίσω</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[6], paddingTop: Space[7], flexGrow: 1 },
    step: { ...T.text.caption, color: C.ink3Text, marginBottom: Space[5] },
    block: { gap: Space[4] },
    picks: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[2] },
    h1: { ...T.text.hero, color: C.ink },
    h1Italic: { ...T.text.heroItalic, color: C.brandText, marginTop: -Space[3] },
    text: { ...T.text.body, color: C.ink },
    muted: { ...T.text.body, color: C.ink3Text },
    errorBox: { gap: Space[3], alignItems: 'flex-start' },
    only: { gap: Space[2], marginTop: Space[2] },
    option: { minHeight: 56, justifyContent: 'center', paddingHorizontal: Space[4], paddingVertical: Space[2], borderRadius: Radius.md, borderWidth: 2, borderColor: C.line2, backgroundColor: C.surface },
    optionOn: { borderColor: C.brand, backgroundColor: C.bgSoft },
    optionText: { ...T.text.bodyStrong, color: C.ink },
    optionTextOn: { color: C.brandText },
    footer: { padding: Space[6], paddingTop: Space[3], gap: Space[3] },
    primary: { backgroundColor: C.brand, borderRadius: Radius.pill, minHeight: 56, paddingHorizontal: Space[6], alignItems: 'center', justifyContent: 'center' },
    primaryText: { ...T.text.button, color: '#fff' },
    links: { flexDirection: 'row', justifyContent: 'space-between' },
    linkBtn: { minHeight: 52, justifyContent: 'center', paddingHorizontal: Space[2] },
    linkText: { ...T.text.bodyStrong, color: C.brandText },
    // Equal weight on purpose: refusing must be as easy as accepting.
    choices: { flexDirection: 'row', gap: Space[3] },
    choice: { flex: 1, minHeight: 56, borderRadius: Radius.pill, borderWidth: 2, borderColor: C.brandText, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
    choiceText: { ...T.text.button, color: C.brandText },
  });
