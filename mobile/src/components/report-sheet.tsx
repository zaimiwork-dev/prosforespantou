// «Λάθος τιμή ή στοιχείο; Πες μας» on the product pages (owner 2026-12-02,
// after the persona test's «Karen» looked everywhere for a way to complain
// about a wrong price). Anonymous; lands in the admin panel's «Αναφορές»
// (POST /api/v1/reports). Same sheet look as «Ειδοποίησέ με».
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { tap } from '@/lib/haptics';
import { showToast } from '@/components/ui/toast';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Reason = 'price' | 'ended' | 'details' | 'other';
const REASONS: { id: Reason; label: string }[] = [
  { id: 'price', label: 'Η τιμή είναι λάθος' },
  { id: 'ended', label: 'Η προσφορά έχει λήξει' },
  { id: 'details', label: 'Λάθος φωτογραφία ή όνομα' },
  { id: 'other', label: 'Κάτι άλλο' },
];

type Props = { offerId?: string; chain?: string | null; code?: string | null; name: string; price?: number | null };

export function ReportLink(props: Props) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => { tap(); setOpen(true); }}
        style={styles.link}
        accessibilityRole="button"
        accessibilityLabel="Βρήκες λάθος τιμή ή στοιχείο; Πες μας">
        <Text style={styles.linkText}>Λάθος τιμή ή στοιχείο; Πες μας</Text>
      </Pressable>
      {open ? <ReportSheet {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ReportSheet({ offerId, chain, code, name, price, onClose }: Props & { onClose: () => void }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) {
      setError('Διάλεξε τι δεν είναι σωστό.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.report({
        ...(offerId ? { offerId } : { chain: chain ?? undefined, code: code ?? undefined }),
        reason,
        note: note.trim() || undefined,
        name,
        price: price ?? undefined,
      });
      onClose();
      showToast({ message: 'Ευχαριστούμε! Θα το ελέγξουμε.', durationMs: 4000 });
    } catch {
      setError('Δεν στάλθηκε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Κλείσιμο" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">Τι δεν είναι σωστό;</Text>
          <Text style={styles.name} numberOfLines={2}>{name}</Text>
          {REASONS.map((r) => (
            <Pressable
              key={r.id}
              style={styles.option}
              onPress={() => setReason(r.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: reason === r.id }}>
              <View style={[styles.dot, reason === r.id && styles.dotOn]}>
                {reason === r.id ? <View style={styles.dotInner} /> : null}
              </View>
              <Text style={styles.optionLabel}>{r.label}</Text>
            </Pressable>
          ))}
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Θες να μας πεις κάτι ακόμα; (προαιρετικό)"
            placeholderTextColor={C.ink3Text}
            style={styles.input}
            multiline
            maxLength={500}
            accessibilityLabel="Σχόλιο, προαιρετικό"
          />
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <Pressable style={[styles.primary, busy && { opacity: 0.6 }]} onPress={send} disabled={busy} accessibilityRole="button">
            <Text style={styles.primaryText}>Αποστολή</Text>
          </Pressable>
          <Pressable style={styles.cancel} onPress={onClose} accessibilityRole="button">
            <Text style={styles.cancelText}>Άκυρο</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    link: { minHeight: 48, justifyContent: 'center', alignSelf: 'center', marginTop: Space[2] },
    linkText: { ...T.text.secondary, color: C.ink2, textDecorationLine: 'underline' },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { backgroundColor: C.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, padding: Space[5], paddingBottom: Space[6] },
    title: { ...T.text.h2, color: C.ink },
    name: { ...T.text.bodyStrong, color: C.ink, marginTop: Space[1], marginBottom: Space[2] },
    option: { flexDirection: 'row', alignItems: 'center', gap: Space[3], minHeight: 52 },
    dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.line2, alignItems: 'center', justifyContent: 'center' },
    dotOn: { borderColor: C.brand },
    dotInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.brand },
    optionLabel: { ...T.text.bodyStrong, color: C.ink },
    input: {
      ...T.text.body, color: C.ink, minHeight: 72, marginTop: Space[2], padding: Space[3],
      borderWidth: 2, borderColor: C.line2, borderRadius: Radius.md, backgroundColor: C.bg, textAlignVertical: 'top',
    },
    error: { ...T.text.body, color: C.accentText, marginTop: Space[2] },
    primary: { marginTop: Space[4], minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, backgroundColor: C.brand },
    primaryText: { ...T.text.button, color: '#fff' },
    cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: Space[1] },
    cancelText: { ...T.text.bodyStrong, color: C.ink2, fontFamily: Fonts.sans700 },
  });
