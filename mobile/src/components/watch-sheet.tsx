// The heart = follow (owner 2026-12-03: «too many options to push» — the product
// page keeps only «Στη λίστα» and ♡). One tap saves the product to Αγαπημένα AND
// watches it: this item and the same product at every other store, alerting
// when it goes on offer or gets cheaper. Notification permission is asked on
// the first tap, never at start-up. Server rules: src/lib/watch-alerts.ts.
// Owner 2026-12-09: no choice of triggers (offer / drop / own price were «kinda
// the same»): every alert is «offer or cheaper». The one choice left is WHICH
// stores: every store (default) or «Μόνο στα καταστήματά μου» (ProductWatch
// .chains) — the sheet, from the heart's toast and from Λίστα › Αγαπημένα.
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { enableNotifications, findWatch, refreshWatches, removeWatch, saveWatch, useWatches, type NotificationState } from '@/lib/alerts';
import type { WatchView } from '@/lib/api';
import { useChains } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { tap } from '@/lib/haptics';
import { noteTaste } from '@/lib/taste';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// offerId: on an offer's page. Without it (the item page, 2026-12-02) the watch
// is saved by the store item itself — chain + itemCode.
type Props = { offerId?: string; chain: string | null; itemCode: string | null; name: string };
// What the heart teaches the «Για σένα» rail (lib/taste); both optional.
type Taste = { productId?: string | null; category?: string | null };
// On a small product card («Όλα τα προϊόντα», 2026-12-16): a small disc in a
// 44/48 dp touch area, and the same product at its other stores counts as
// followed (a watch covers every store, whichever item it was saved by).
type Compact = { compact?: 'card' | 'dense'; also?: { chain: string; code: string | null }[] };

const FOLLOWED: Record<NotificationState, string> = {
  // «Is it free? Do I need an account?» (Κώστας, 67, round 4).
  on: 'Στα Αγαπημένα. Θα σε ειδοποιήσουμε όταν μπει σε προσφορά ή πέσει η τιμή, σε όλα τα καταστήματα. Δωρεάν, χωρίς λογαριασμό.',
  denied: 'Στα Αγαπημένα. Οι ειδοποιήσεις είναι κλειστές στις ρυθμίσεις του κινητού.',
  // «Στα Αγαπημένα, στη Λίστα» read as cryptic (Κατερίνα, round 7).
  unavailable: 'Μπήκε στα Αγαπημένα. Θα το βρεις στην καρτέλα Λίστα. Δωρεάν, χωρίς λογαριασμό.',
};

export const HEART_PATH = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z';

/** Unfollow, with «Αναίρεση» bringing the same alert back. */
export async function unfollow(w: WatchView): Promise<void> {
  await removeWatch(w.id);
  showToast({
    message: 'Βγήκε από τα Αγαπημένα.',
    actionLabel: 'Αναίρεση',
    onAction: () => void saveWatch({ chain: w.chain, code: w.code, onOffer: true, onDrop: true, targetPrice: null, chains: w.chains ?? [] }).catch(() => {}),
  });
}

export function FollowHeart({ offerId, chain, itemCode, name, onFollow, productId, category, compact, also }: Props & Taste & Compact & { onFollow?: () => void }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const { watches, loaded } = useWatches();
  // The state shown while the server answers (null = show the saved state).
  const [pending, setPending] = useState<boolean | null>(null);
  // «Επιλογές» from the toast: which stores (only when the shopper has chosen theirs).
  const [sheet, setSheet] = useState(false);
  const { myChains } = useSettings();
  useEffect(() => {
    if (!loaded) void refreshWatches().catch(() => {});
  }, [loaded]);
  const watch = findWatch(watches, chain, itemCode)
    ?? (also ?? []).map((x) => findWatch(watches, x.chain, x.code)).find(Boolean) ?? null;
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
      // The heart is also the alert («Πρόσθεσε στα αγαπημένα και ειδοποίησέ με»): one act, one +4.
      noteTaste('heart', { offerId, productId, ref: offerId ? null : `shelf:${chain}:${itemCode}`, title: name, category, chain });
      const state = await enableNotifications();
      // «Επιλογές»: every store or only mine — nothing to choose without stores of one's own.
      showToast(myChains.length > 0
        ? { message: FOLLOWED[state], durationMs: 7000, actionLabel: 'Επιλογές', onAction: () => setSheet(true) }
        : { message: FOLLOWED[state], durationMs: 6000 });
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
      style={({ pressed }) => (compact
        ? [compact === 'dense' ? styles.hitDense : styles.hit, pressed && styles.pressed]
        : [styles.heart, on && styles.heartOn])}
      onPress={press}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Στα αγαπημένα: ${name}. Πάτησε για αφαίρεση` : `Πρόσθεσε στα αγαπημένα και ειδοποίησέ με: ${name}`}>
      {compact ? (
        <View style={[styles.disc, compact === 'dense' && styles.discDense, on && styles.heartOn]}>
          <Svg width={compact === 'dense' ? 16 : 19} height={compact === 'dense' ? 16 : 19} viewBox="0 0 24 24" fill={on ? C.accent : 'none'} stroke={on ? C.accent : C.ink2} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d={HEART_PATH} />
          </Svg>
        </View>
      ) : (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill={on ? C.accent : 'none'} stroke={on ? C.accent : C.ink2} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d={HEART_PATH} />
        </Svg>
      )}
    </Pressable>
    </>
  );
}

// «Ειδοποιήσεις» for a followed product: which stores (heart toast, Λίστα › Αγαπημένα).
export function AlertSheet({ offerId, chain, itemCode, name, watch, onClose }: {
  offerId?: string;
  chain: string | null;
  itemCode: string | null;
  name: string;
  watch: ReturnType<typeof findWatch>;
  onClose: () => void;
}) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const { myChains } = useSettings();
  const chains = useChains();
  const myNames = myChains.map((id) => chains.find((c) => c.id === id)?.name ?? id).join(', ');
  // Every store unless this watch was set to the shopper's own stores.
  const [mineOnly, setMineOnly] = useState((watch?.chains?.length ?? 0) > 0 && myChains.length > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const target = offerId ? { offerId } : { chain: chain ?? undefined, code: itemCode ?? undefined };
      await saveWatch({ ...target, onOffer: true, onDrop: true, targetPrice: null, chains: mineOnly ? myChains : [] });
      const state = await enableNotifications();
      onClose();
      // Say what was saved, not the heart's «Μπήκε στα Αγαπημένα» again
      // (Ελένη, Κώστας, round 7).
      const where = mineOnly ? `μόνο στα καταστήματά σου (${myNames})` : 'σε όλα τα καταστήματα';
      showToast({
        message: state === 'denied'
          ? `Αποθηκεύτηκε: ${where}. Οι ειδοποιήσεις είναι κλειστές στις ρυθμίσεις του κινητού.`
          : `Αποθηκεύτηκε: θα σε ειδοποιήσουμε ${where}.`,
        durationMs: 4000,
      });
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
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Κλείσιμο" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">Ειδοποιήσεις</Text>
          <Text style={styles.name} numberOfLines={2}>{name}</Text>
          <Text style={styles.lead}>Σε ειδοποιούμε όταν μπει σε προσφορά ή πέσει η τιμή.</Text>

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
      </View>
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

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    heart: {
      width: 56, height: 56, alignItems: 'center', justifyContent: 'center',
      borderRadius: 28, borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface,
    },
    heartOn: { borderColor: C.accent, backgroundColor: C.discountBg },
    hit: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    hitDense: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    pressed: { opacity: 0.8 },
    disc: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
    discDense: { width: 28, height: 28, borderRadius: 14 },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      backgroundColor: C.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg,
      padding: Space[5], paddingBottom: Space[6],
    },
    title: { ...T.text.h2, color: C.ink },
    name: { ...T.text.bodyStrong, color: C.ink, marginTop: Space[1] },
    lead: { ...T.text.secondary, color: C.ink2, marginTop: Space[2] },
    option: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 56, paddingVertical: Space[2] },
    radio: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface },
    radioOn: { borderColor: C.brand },
    radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.brand },
    section: { ...T.text.bodyStrong, color: C.ink, marginTop: Space[4], marginBottom: Space[1] },
    optionLabel: { ...T.text.bodyStrong, color: C.ink },
    optionSub: { ...T.text.secondary, color: C.ink3Text },
    error: { ...T.text.body, color: C.accentText, marginTop: Space[2] },
    primary: { marginTop: Space[4], minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, backgroundColor: C.brand },
    primaryText: { ...T.text.button, color: '#fff' },
    stop: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: Space[1] },
    stopText: { ...T.text.bodyStrong, color: C.accentText, fontFamily: Fonts.sans700 },
    cancelText: { ...T.text.bodyStrong, color: C.ink2 },
  });
