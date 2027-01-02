// Two buttons, two wishes (owner 2027-01-02): the heart keeps a product for later
// (lib/favourites, on the phone), the bell tells when it goes on offer or gets cheaper,
// this item and the same product at every other store. From 12-03 until then the heart
// did both. Notification permission is asked on the first bell, never at start-up.
// Server rules: src/lib/watch-alerts.ts.
// Owner 2026-12-09: no choice of triggers (offer / drop / own price were «kinda
// the same»): every alert is «offer or cheaper». The one choice left is WHICH
// stores: every store (default) or «Μόνο στα καταστήματά μου» (ProductWatch
// .chains) — the sheet, from the bell's toast and from Λίστα › Αγαπημένα.
import { useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { enableNotifications, findWatch, loadWatches, removeWatch, saveWatch, useWatches, type NotificationState } from '@/lib/alerts';
import type { WatchView } from '@/lib/api';
import { addFavourite, findFavourite, putFavouriteBack, removeFavourite, useFavourites, type Favourite, type Keepable } from '@/lib/favourites';
import { useChains } from '@/lib/chains';
import { useSettings } from '@/lib/settings';
import { tap } from '@/lib/haptics';
import { noteTaste } from '@/lib/taste';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// `category`: what the heart teaches the «Για σένα» rail (lib/taste).
type Target = Keepable & { category?: string | null };

const TOLD: Record<NotificationState, string> = {
  // «Is it free? Do I need an account?» (Κώστας, 67, round 4).
  on: 'Θα σε ειδοποιήσουμε όταν μπει σε προσφορά ή πέσει η τιμή. Δωρεάν.',
  denied: 'Οι ειδοποιήσεις είναι κλειστές στις ρυθμίσεις του κινητού.',
  // The phone's key did not reach us (no signal, no Google services): sent again later (lib/alerts).
  unavailable: 'Αποθηκεύτηκε. Οι ειδοποιήσεις δεν άνοιξαν ακόμα σε αυτό το κινητό.',
};
const FAILED = 'Δεν έγινε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.';

export const HEART_PATH = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z';
const BELL_PATH = 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z';

export function KeepIcon({ kind, on, size = 26 }: { kind: 'heart' | 'bell'; on: boolean; size?: number }) {
  const C = useType().c;
  const full = kind === 'heart' ? C.accent : C.brandText;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={on ? full : 'none'} stroke={on ? full : C.ink2} strokeWidth={size < 24 ? 2.2 : 2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={kind === 'heart' ? HEART_PATH : BELL_PATH} />
      {kind === 'bell' ? <Path d="M10 21h4" /> : null}
    </Svg>
  );
}

/** One act for «Για σένα», whether it began at the heart or at the bell. */
async function keep(t: Target): Promise<void> {
  if (await addFavourite(t)) {
    noteTaste('heart', { offerId: t.offerId ?? undefined, productId: t.productId, ref: t.offerId ? null : `shelf:${t.chain}:${t.code}`, title: t.name, category: t.category, chain: t.chain });
  }
}

/** The bell on. What has a bell is in the favourites too: one list holds both. `choose` opens «which stores». */
export async function startAlert(t: Target, choose?: () => void): Promise<void> {
  try {
    const item = t.chain && t.code ? { chain: t.chain, code: t.code } : t.offerId ? { offerId: t.offerId } : {};
    const watch = await saveWatch({ ...item, onOffer: true, onDrop: true, targetPrice: null, chains: [] });
    await keep({ ...t, chain: watch.chain, code: watch.code });
    const state = await enableNotifications();
    showToast({
      message: TOLD[state],
      durationMs: 7000,
      ...(state === 'denied' ? { actionLabel: 'Ρυθμίσεις', onAction: () => void Linking.openSettings() }
        : choose ? { actionLabel: 'Επιλογές', onAction: choose } : {}),
    });
  } catch {
    showToast({ message: FAILED });
  }
}

const again = (w: WatchView) => saveWatch({ chain: w.chain, code: w.code, onOffer: true, onDrop: true, targetPrice: null, chains: w.chains ?? [] });

/** The bell off: the product stays in the favourites. */
export async function stopAlert(w: WatchView): Promise<void> {
  try {
    await addFavourite({ chain: w.chain, code: w.code, name: w.name });
    await removeWatch(w.id);
    showToast({ message: 'Δεν θα σε ειδοποιούμε πια.', actionLabel: 'Αναίρεση', onAction: () => void again(w).catch(() => showToast({ message: FAILED })) });
  } catch {
    showToast({ message: FAILED });
  }
}

/** Out of the favourites, and its bell with it; «Αναίρεση» brings both back. */
export async function unkeep(favourite: Favourite | null, watch: WatchView | null): Promise<void> {
  try {
    if (watch) await removeWatch(watch.id);
    if (favourite) await removeFavourite(favourite.key);
    showToast({
      message: watch ? 'Βγήκε από τα Αγαπημένα. Δεν θα σε ειδοποιούμε πια.' : 'Βγήκε από τα Αγαπημένα.',
      actionLabel: 'Αναίρεση',
      onAction: () => {
        if (favourite) void putFavouriteBack(favourite);
        if (watch) void again(watch).catch(() => showToast({ message: FAILED }));
      },
    });
  } catch {
    showToast({ message: FAILED });
  }
}

function useKept(t: Target) {
  const { favourites } = useFavourites();
  const { watches, loaded } = useWatches();
  useEffect(() => {
    if (!loaded) void loadWatches();
  }, [loaded]);
  const watch = findWatch(watches, t.chain, t.code)
    ?? (t.also ?? []).map((x) => findWatch(watches, x.chain, x.code)).find(Boolean) ?? null;
  return { favourite: findFavourite(favourites, t), watch };
}

// `compact`: on a small product card («Όλα τα προϊόντα», 2026-12-16) a small disc in a 44/48 dp
// touch area. There is no room for a bell there: the heart's message offers it.
export function KeepHeart({ compact, ...target }: Target & { compact?: 'card' | 'dense' }) {
  const styles = useStyles();
  const { favourite, watch } = useKept(target);
  const [busy, setBusy] = useState(false);
  const on = Boolean(favourite || watch);

  const press = async () => {
    if (busy) return;
    tap();
    setBusy(true);
    if (on) await unkeep(favourite, watch);
    else {
      await keep(target);
      showToast(compact
        ? { message: 'Στα Αγαπημένα.', actionLabel: 'Ειδοποίησέ με', onAction: () => { showToast({ message: 'Αποθηκεύεται…' }); void startAlert(target); } }
        : { message: 'Στα Αγαπημένα. Θα το βρεις στην καρτέλα Λίστα.' });
    }
    setBusy(false);
  };

  return (
    <Pressable
      style={({ pressed }) => (compact
        ? [compact === 'dense' ? styles.hitDense : styles.hit, pressed && styles.pressed]
        : [styles.round, on && styles.heartOn])}
      onPress={press}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Στα αγαπημένα: ${target.name}. Πάτησε για αφαίρεση` : `Πρόσθεσε στα αγαπημένα: ${target.name}`}>
      {compact ? (
        <View style={[styles.disc, compact === 'dense' && styles.discDense, on && styles.heartOn]}>
          <KeepIcon kind="heart" on={on} size={compact === 'dense' ? 16 : 19} />
        </View>
      ) : <KeepIcon kind="heart" on={on} />}
    </Pressable>
  );
}

export function AlertBell(target: Target) {
  const styles = useStyles();
  const { watch } = useKept(target);
  const { myChains } = useSettings();
  // The state shown while the server answers (null = show the saved state).
  const [pending, setPending] = useState<boolean | null>(null);
  // «Επιλογές» from the toast: which stores (only when the shopper has chosen theirs).
  const [sheet, setSheet] = useState(false);
  const on = pending ?? Boolean(watch);

  const press = async () => {
    if (pending !== null) return;
    tap();
    setPending(!watch);
    if (watch) await stopAlert(watch);
    else await startAlert(target, myChains.length > 0 ? () => setSheet(true) : undefined);
    setPending(null);
  };

  return (
    <>
      {sheet ? <AlertSheet chain={target.chain} itemCode={target.code} offerId={target.offerId ?? undefined} name={target.name} watch={watch} onClose={() => setSheet(false)} /> : null}
      <Pressable
        style={[styles.round, on && styles.bellOn]}
        onPress={press}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={on ? `Σε ειδοποιούμε: ${target.name}. Πάτησε για να σταματήσει` : `Ειδοποίησέ με όταν μπει σε προσφορά ή πέσει η τιμή: ${target.name}`}>
        <KeepIcon kind="bell" on={on} />
      </Pressable>
    </>
  );
}

// «Ειδοποιήσεις» for a product with a bell: which stores (the bell's toast, Λίστα › Αγαπημένα).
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
      // Say what was saved, not the bell's own words again (Ελένη, Κώστας, round 7).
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
    await stopAlert(watch);
    onClose();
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
              <Text style={styles.stopText}>Σταμάτα τις ειδοποιήσεις</Text>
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

function useStyles() {
  const T = useType();
  return useMemo(() => makeStyles(T), [T]);
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    round: {
      width: 56, height: 56, alignItems: 'center', justifyContent: 'center',
      borderRadius: 28, borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface,
    },
    heartOn: { borderColor: C.accent, backgroundColor: C.discountBg },
    bellOn: { borderColor: C.brandText, backgroundColor: C.bgSoft },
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
