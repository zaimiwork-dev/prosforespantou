// The heart = follow (owner 2026-12-03: «too many options to push» — the product
// page keeps only «Στη λίστα» and ♡). One tap saves the product to Αγαπημένα AND
// watches it: this item and the same product at every other store, alerting
// when it goes on offer or gets cheaper. Notification permission is asked on
// the first tap, never at start-up. A price of one's own («όταν φτάσει τα 2,50 €»)
// is set from Λίστα › Αγαπημένα (AlertSheet). Server rules: src/lib/watch-alerts.ts.
// Which stores (owner 2026-12-09): every store by default; the sheet offers
// «Μόνο στα καταστήματά μου» (ProductWatch.chains), reachable from the toast
// right after the heart («Επιλογές»).
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { enableNotifications, findWatch, refreshWatches, removeWatch, saveWatch, useWatches, type NotificationState } from '@/lib/alerts';
import type { WatchView } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import { useChains } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { tap } from '@/lib/haptics';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// offerId: on an offer's page. Without it (the item page, 2026-12-02) the watch
// is saved by the store item itself — chain + itemCode.
type Props = { offerId?: string; chain: string | null; itemCode: string | null; name: string };

// «2,50» and «2.50» both mean 2,50 €.
export const parsePrice = (s: string): number | null => {
  const n = Number(s.trim().replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n * 100) / 100 : null;
};

const FOLLOWED: Record<NotificationState, string> = {
  // «Is it free? Do I need an account?» (Κώστας, 67, round 4).
  on: 'Στα Αγαπημένα. Θα σε ειδοποιήσουμε όταν μπει σε προσφορά ή πέσει η τιμή, σε όλα τα καταστήματα. Δωρεάν, χωρίς λογαριασμό.',
  denied: 'Στα Αγαπημένα. Οι ειδοποιήσεις είναι κλειστές στις ρυθμίσεις του κινητού.',
  unavailable: 'Στα Αγαπημένα, στη Λίστα. Δωρεάν, χωρίς λογαριασμό.',
};

export const HEART_PATH = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z';

/** Unfollow, with «Αναίρεση» bringing the same alert back. */
export async function unfollow(w: WatchView): Promise<void> {
  await removeWatch(w.id);
  showToast({
    message: 'Βγήκε από τα Αγαπημένα.',
    actionLabel: 'Αναίρεση',
    onAction: () => void saveWatch({ chain: w.chain, code: w.code, onOffer: w.onOffer, onDrop: w.onDrop, targetPrice: w.targetPrice, chains: w.chains ?? [] }).catch(() => {}),
  });
}

export function FollowHeart({ offerId, chain, itemCode, name, onFollow }: Props & { onFollow?: () => void }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { watches, loaded } = useWatches();
  // The state shown while the server answers (null = show the saved state).
  const [pending, setPending] = useState<boolean | null>(null);
  // «Τιμή-στόχος» from the toast: the target-price sheet was reachable only
  // from Λίστα › Αγαπημένα (persona round 4).
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (!loaded) void refreshWatches().catch(() => {});
  }, [loaded]);
  const watch = findWatch(watches, chain, itemCode);
  const on = pending ?? Boolean(watch);

  const press = async () => {
    if (pending !== null) return;
    tap();
    if (watch) {
      setPending(false);
      await unfollow(watch).catch(() => showToast({ message: 'Δεν έγινε. Δοκίμασε ξανά.' }));
      setPending(null);
      return;
    }
    setPending(true);
    try {
      const target = offerId ? { offerId } : { chain: chain ?? undefined, code: itemCode ?? undefined };
      await saveWatch({ ...target, onOffer: true, onDrop: true, targetPrice: null, chains: [] });
      onFollow?.();
      const state = await enableNotifications();
      // «Επιλογές»: only my stores, or a price of my own (the sheet).
      showToast({ message: FOLLOWED[state], durationMs: 10000, actionLabel: 'Επιλογές', onAction: () => setSheet(true) });
    } catch {
      showToast({ message: 'Δεν αποθηκεύτηκε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.' });
    } finally {
      setPending(null);
    }
  };

  return (
    <>
    {sheet ? (
      <AlertSheet offerId={offerId} chain={chain ?? null} itemCode={itemCode ?? null} name={name} watch={watch} onClose={() => setSheet(false)} />
    ) : null}
    <Pressable
      style={[styles.heart, on && styles.heartOn]}
      onPress={press}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Στα αγαπημένα: ${name}. Πάτησε για αφαίρεση` : `Πρόσθεσε στα αγαπημένα και ειδοποίησέ με: ${name}`}>
      <Svg width={26} height={26} viewBox="0 0 24 24" fill={on ? C.accent : 'none'} stroke={on ? C.accent : C.ink2} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d={HEART_PATH} />
      </Svg>
    </Pressable>
    </>
  );
}

// «Πότε να σε ειδοποιούμε» for a followed product (Λίστα › Αγαπημένα).
export function AlertSheet({ offerId, chain, itemCode, name, watch, onClose }: {
  offerId?: string;
  chain: string | null;
  itemCode: string | null;
  name: string;
  watch: ReturnType<typeof findWatch>;
  onClose: () => void;
}) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { myChains } = useSettings();
  const chains = useChains();
  const myNames = myChains.map((id) => chains.find((c) => c.id === id)?.name ?? id).join(', ');
  // Every store unless this watch was set to the shopper's own stores.
  const [mineOnly, setMineOnly] = useState((watch?.chains?.length ?? 0) > 0 && myChains.length > 0);
  const [onOffer, setOnOffer] = useState(watch?.onOffer ?? true);
  const [onDrop, setOnDrop] = useState(watch?.onDrop ?? true);
  const [useTarget, setUseTarget] = useState(watch?.targetPrice != null);
  const [target, setTarget] = useState(watch?.targetPrice != null ? String(watch.targetPrice).replace('.', ',') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetPrice = useTarget ? parsePrice(target) : null;
  const nothing = !onOffer && !onDrop && !useTarget;

  const save = async () => {
    if (useTarget && targetPrice == null) {
      setError('Γράψε μια τιμή, π.χ. 2,50.');
      return;
    }
    if (nothing) {
      setError('Διάλεξε τουλάχιστον ένα.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const target = offerId ? { offerId } : { chain: chain ?? undefined, code: itemCode ?? undefined };
      await saveWatch({ ...target, onOffer, onDrop, targetPrice, chains: mineOnly ? myChains : [] });
      const state = await enableNotifications();
      onClose();
      showToast({ message: state === 'on' ? 'Αποθηκεύτηκε.' : FOLLOWED[state], durationMs: 5000 });
    } catch {
      setError('Δεν αποθηκεύτηκε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!watch) return;
    setBusy(true);
    try {
      await unfollow(watch);
      onClose();
    } catch {
      setError('Δεν έγινε. Δοκίμασε ξανά.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Κλείσιμο" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">Πότε να σε ειδοποιούμε</Text>
          <Text style={styles.name} numberOfLines={2}>{name}</Text>
          <Option label="Όταν μπει σε προσφορά" sub={mineOnly ? 'σε ένα από τα καταστήματά σου' : 'σε οποιοδήποτε κατάστημα'} on={onOffer} onPress={() => setOnOffer((v) => !v)} />
          <Option label="Όταν πέσει η τιμή" sub={watch?.startPrice != null ? `κάτω από ${formatPrice(watch.startPrice)}` : 'κάτω από τη σημερινή χαμηλότερη'} on={onDrop} onPress={() => setOnDrop((v) => !v)} />
          <Option label="Όταν φτάσει την τιμή μου" on={useTarget} onPress={() => setUseTarget((v) => !v)} />
          {useTarget ? (
            <View style={styles.targetRow}>
              <TextInput
                value={target}
                // Digits and one decimal mark only (a tester typed letters, 2026-12-02).
                onChangeText={(v) => setTarget(v.replace(/[^0-9.,]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="π.χ. 2,50"
                placeholderTextColor={C.ink3Text}
                style={styles.input}
                accessibilityLabel="Η τιμή σου σε ευρώ"
                autoFocus={!watch}
              />
              <Text style={styles.euro}>€</Text>
            </View>
          ) : null}

          <Text style={styles.section} accessibilityRole="header">Σε ποια καταστήματα</Text>
          <Choice label="Σε όλα τα καταστήματα" on={!mineOnly} onPress={() => setMineOnly(false)} />
          <Choice
            label="Μόνο στα καταστήματά μου"
            sub={myChains.length > 0 ? myNames : 'Διάλεξε πρώτα τα καταστήματά σου στις Ρυθμίσεις'}
            on={mineOnly}
            disabled={myChains.length === 0}
            onPress={() => setMineOnly(true)}
          />

          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

          <Pressable style={[styles.primary, busy && { opacity: 0.6 }]} onPress={save} disabled={busy} accessibilityRole="button">
            <Text style={styles.primaryText}>Αποθήκευση</Text>
          </Pressable>
          {watch ? (
            <Pressable style={styles.stop} onPress={stop} disabled={busy} accessibilityRole="button">
              <Text style={styles.stopText}>Αφαίρεση από τα Αγαπημένα</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.stop} onPress={onClose} accessibilityRole="button">
            <Text style={styles.cancelText}>Άκυρο</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// One of two (a radio): which stores the alert is for.
function Choice({ label, sub, on, disabled, onPress }: { label: string; sub?: string; on: boolean; disabled?: boolean; onPress: () => void }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable
      style={[styles.option, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={sub ? `${label}, ${sub}` : label}>
      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionLabel}>{label}</Text>
        {sub ? <Text style={styles.optionSub}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

function Option({ label, sub, on, onPress }: { label: string; sub?: string; on: boolean; onPress: () => void }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <Pressable style={styles.option} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={sub ? `${label}, ${sub}` : label}>
      <View style={[styles.box, on && styles.boxOn]}>
        {on ? (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5l4.5 4.5L19 7.5" />
          </Svg>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionLabel}>{label}</Text>
        {sub ? <Text style={styles.optionSub}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    heart: {
      width: 56, height: 56, alignItems: 'center', justifyContent: 'center',
      borderRadius: 28, borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface,
    },
    heartOn: { borderColor: C.accent, backgroundColor: C.discountBg },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      backgroundColor: C.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
      padding: Space[5], paddingBottom: Space[6],
    },
    title: { ...T.text.h2, color: C.ink },
    name: { ...T.text.bodyStrong, color: C.ink, marginTop: Space[1], marginBottom: Space[3] },
    option: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 56, paddingVertical: Space[2] },
    box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface },
    boxOn: { backgroundColor: C.brand, borderColor: C.brand },
    radio: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface },
    radioOn: { borderColor: C.brand },
    radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.brand },
    section: { ...T.text.bodyStrong, color: C.ink, marginTop: Space[4], marginBottom: Space[1] },
    optionLabel: { ...T.text.bodyStrong, color: C.ink },
    optionSub: { ...T.text.secondary, color: C.ink3Text },
    targetRow: { flexDirection: 'row', alignItems: 'center', gap: Space[2], marginLeft: 28 + Space[3], marginBottom: Space[2] },
    input: {
      ...T.text.bodyStrong, color: C.ink, minHeight: 52, minWidth: 140, paddingHorizontal: Space[3],
      borderWidth: 2, borderColor: C.line2, borderRadius: Radius.md, backgroundColor: C.bg,
    },
    euro: { ...T.text.bodyStrong, color: C.ink },
    error: { ...T.text.body, color: C.accentText, marginTop: Space[2] },
    primary: { marginTop: Space[4], minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, backgroundColor: C.brand },
    primaryText: { ...T.text.button, color: '#fff' },
    stop: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: Space[1] },
    stopText: { ...T.text.bodyStrong, color: C.accentText, fontFamily: Fonts.sans700 },
    cancelText: { ...T.text.bodyStrong, color: C.ink2 },
  });
