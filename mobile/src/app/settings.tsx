// Ρυθμίσεις — everything here lives on the device (no login): text size,
// theme, the shopper's stores and the usage-statistics choice. A grouped list
// like iOS / Material settings (owner 12-11).
import { useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as WebBrowser from 'expo-web-browser';
import { API_BASE } from '@/lib/api';
import { setConsentChoice } from '@/lib/analytics';
import { STATS_BENEFIT } from '@/lib/ask-card';
import { clearRecentlyViewed } from '@/lib/recently-viewed';
import { clearInterests } from '@/lib/interest';
import { clearHiddenForYou, clearRailCounts } from '@/lib/for-you';
import { updateSettings, useSettings } from '@/lib/settings';
import { showToast } from '@/components/ui/toast';
import { useChainList } from '@/components/filters/use-chain-list';
import { BellIcon, CompareIcon, DocIcon, FilterIcon, HistoryIcon, ShieldIcon, StoreIcon } from '@/components/home/icons';
import { RadioRow, SettingsRow, SettingsSection, SwitchRow } from '@/components/settings-rows';
import { Space, useType, type TypeScale } from '@/constants/theme';

// «Όλα» / «Lidl, ΑΒ» / «Lidl, ΑΒ +3».
function storesSummary(names: string[]): string {
  if (names.length === 0) return 'Όλα';
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

export default function SettingsScreen() {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const router = useRouter();
  const { textSize, myChains, onlyMine, consent, appearance } = useSettings();
  const { chains } = useChainList();
  const [notifOn, setNotifOn] = useState<boolean | null>(null);

  // Permission is read on mount and when the shopper returns from the phone's
  // settings; state is set in the async callback only.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const read = () =>
      Notifications.getPermissionsAsync().then((p) => setNotifOn(p.granted), () => setNotifOn(false));
    read();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') read();
    });
    return () => sub.remove();
  }, []);

  const names = myChains.map((id) => chains.find((c) => c.id === id)?.name).filter((n): n is string => !!n);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* Choice rows carry no icons: one glyph repeated on every row reads as a
          template (review 12-11). */}
      <SettingsSection title="Μέγεθος γραμμάτων" icons={false}>
        <RadioRow title="Κανονικά" selected={textSize === 'normal'} onPress={() => updateSettings({ textSize: 'normal' })} />
        <RadioRow title="Μεγάλα γράμματα" selected={textSize === 'large'} onPress={() => updateSettings({ textSize: 'large' })} />
      </SettingsSection>
      <View style={styles.preview}>
        <Text style={styles.previewLabel}>Έτσι θα βλέπεις τα προϊόντα:</Text>
        <Text style={styles.previewText}>Γάλα πλήρες 1L · 1,29 €</Text>
      </View>

      <SettingsSection title="Εμφάνιση" icons={false} footer="Η σκοτεινή εμφάνιση κουράζει λιγότερο τα μάτια το βράδυ.">
        <RadioRow title="Όπως το κινητό" selected={appearance === 'system'} onPress={() => updateSettings({ appearance: 'system' })} />
        <RadioRow title="Φωτεινή" selected={appearance === 'light'} onPress={() => updateSettings({ appearance: 'light' })} />
        <RadioRow title="Σκοτεινή" selected={appearance === 'dark'} onPress={() => updateSettings({ appearance: 'dark' })} />
      </SettingsSection>

      <SettingsSection
        title="Καταστήματα"
        footer={
          (myChains.length > 0 && onlyMine
            ? 'Στην αρχική υπάρχει και μία σειρά «Αξίζει και αλλού», με τις πολύ μεγάλες προσφορές των άλλων. '
            : '') + 'Στη σελίδα ενός προϊόντος βλέπεις πάντα τις τιμές όλων των καταστημάτων.'
        }>
        <SettingsRow icon={StoreIcon} title="Τα καταστήματά μου" value={storesSummary(names)} chevron onPress={() => router.push('/my-stores')} />
        {myChains.length > 0 ? <SwitchRow icon={FilterIcon} title="Μόνο τα καταστήματά μου" value={onlyMine} onValueChange={(v) => updateSettings({ onlyMine: v })} /> : null}
      </SettingsSection>

      {/* Watches only reach the phone if the system lets them: show the state
          and send the shopper to the phone's settings to change it. */}
      {Platform.OS !== 'web' ? (
        <SettingsSection footer="Για να μαθαίνεις όταν μπαίνει σε προσφορά κάτι που παρακολουθείς.">
          <SettingsRow
            icon={BellIcon}
            title="Ειδοποιήσεις"
            value={notifOn === null ? undefined : notifOn ? 'Ενεργές' : 'Κλειστές'}
            chevron
            onPress={() => void Linking.openSettings()}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection title="Απόρρητο" footer={STATS_BENEFIT}>
        <SwitchRow
          icon={CompareIcon}
          title="Στατιστικά χρήσης"
          value={consent === 'accepted'}
          onValueChange={(v) => setConsentChoice(v ? 'accepted' : 'rejected', 'settings')}
        />
      </SettingsSection>

      <SettingsSection>
        <SettingsRow icon={ShieldIcon} title="Πολιτική απορρήτου" chevron role="link" onPress={() => WebBrowser.openBrowserAsync(`${API_BASE}/aporrito`)} />
        <SettingsRow icon={DocIcon} title="Όροι χρήσης" chevron role="link" onPress={() => WebBrowser.openBrowserAsync(`${API_BASE}/oroi-chrisis`)} />
        <SettingsRow
          icon={HistoryIcon}
          title="Καθαρισμός ιστορικού προβολών"
          tone="brand"
          onPress={() => {
            void clearRecentlyViewed();
            // Also what the home learned from them (aisle order and «Για σένα»,
            // with the products hidden there by «×»).
            void clearInterests();
            void clearRailCounts();
            void clearHiddenForYou();
            showToast({ message: 'Σβήστηκαν όσα είδες και οι προτάσεις «Για σένα»' });
          }}
        />
      </SettingsSection>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Προσφορές Παντού</Text>
        <Text style={styles.footerText}>Έκδοση {Constants.expoConfig?.version ?? ''}</Text>
      </View>
    </ScrollView>
  );
}

const makeStyles = (T: TypeScale) => {
  const C = T.c;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], gap: Space[5], paddingBottom: Space[7] },
    // Sits right under the text-size group: pulled up against the section gap.
    preview: { marginTop: -Space[3], paddingHorizontal: Space[2], gap: Space[1] },
    previewLabel: { ...T.text.caption, color: C.ink3Text },
    previewText: { ...T.text.title, color: C.ink },
    footer: { alignItems: 'center', gap: Space[1] },
    footerText: { ...T.text.caption, color: C.ink3Text },
  });
};
