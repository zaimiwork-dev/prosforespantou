// Σκανάρισμα (owner's list 2026-12-23: the barcode scanner). Point the phone at a
// product and see what it costs at each store: GET /api/v1/barcodes/:code, which
// answers only with a barcode we hold, never with a guess by name. Opened by the
// barcode mark in the search field.
//
// One product at a time: after a read the camera stays on but nothing more is
// read until «Σκάναρε άλλο» (the shelf's labels carry barcodes too, and the card
// changed under the reader's eyes). The reader is never switched off: on Android
// that restarts the camera, a black flash after every product.
//
// The number can always be typed instead (no camera, a worn label). Nothing the
// camera sees is kept or sent: only the number.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, KeyboardAvoidingView, Linking, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api, ApiError, type ScannedItem } from '@/lib/api';
import { track } from '@/lib/analytics';
import { formatPrice } from '@/lib/format';
import { success, tap } from '@/lib/haptics';
import { isStoreCode, makeReader, PRODUCT_CODES, typedCode } from '@/lib/scan';
import { NextButton, ScanResult } from '@/components/scan/scan-result';
import { BarcodeIcon } from '@/components/scan/barcode-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

// Outside the component: a new object on every render would set the camera up again.
const SETTINGS = { barcodeTypes: [...PRODUCT_CODES] };
// Nothing read for this long: say what helps.
const SLOW_MS = 9000;

type Phase =
  | { at: 'look' }
  | { at: 'type' }
  | { at: 'ask'; code: string }
  | { at: 'found'; code: string; items: ScannedItem[] }
  | { at: 'none'; code: string }
  | { at: 'failed'; code: string; status: number | null };

const CORNER = 14;
const roundedBox = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function ScanScreen() {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const [permission, ask, check] = useCameraPermissions();
  const [broken, setBroken] = useState(false);
  // Said no, or there is none: «Συνέχεια» did nothing then (persona test r9).
  const [refused, setRefused] = useState(false);
  const [light, setLight] = useState(false);
  const [slow, setSlow] = useState(false);
  const [phase, setPhase] = useState<Phase>({ at: 'look' });
  const [reader] = useState(makeReader);
  const request = useRef<AbortController | null>(null);

  const camera = permission?.granted === true && !broken;
  const looking = camera && focused && phase.at === 'look';

  useEffect(() => () => request.current?.abort(), []);

  // Back from the phone's settings: the camera may be allowed now.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void check(); });
    return () => sub.remove();
  }, [check]);

  useEffect(() => {
    if (!looking) return undefined;
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => { clearTimeout(id); setSlow(false); };
  }, [looking]);

  const find = useCallback(async (code: string) => {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    setPhase({ at: 'ask', code });
    try {
      const { items } = await api.barcode(code, c.signal);
      if (c.signal.aborted) return;
      setPhase(items.length > 0 ? { at: 'found', code, items } : { at: 'none', code });
      const best = items[0]?.prices[0];
      AccessibilityInfo.announceForAccessibility(items.length === 0 ? 'Δεν το βρήκαμε' : [items[0].name, best ? formatPrice(best.price) : null].filter(Boolean).join(', '));
      // A number nobody of ours sells is worth knowing: it tells what is missing.
      track('search', { query: code, resultCount: items.length, page: 'scan' });
    } catch (e) {
      if (!c.signal.aborted) setPhase({ at: 'failed', code, status: e instanceof ApiError ? e.status : null });
    }
  }, []);

  const onRead = useCallback((read: BarcodeScanningResult) => {
    const code = reader.see(read, Date.now());
    if (!code) return;
    success();
    void find(code);
  }, [reader, find]);

  const next = useCallback(() => {
    request.current?.abort();
    reader.next(Date.now());
    setPhase({ at: 'look' });
  }, [reader]);

  // The clear part of the picture, where the barcode goes: wide and low, like one.
  const frame = { width: Math.min(width - 2 * Space[6], 400), height: 0, top: 0 };
  frame.height = Math.round(frame.width * 0.55);
  frame.top = Math.max(insets.top + 92, Math.round(height * 0.2));
  const side = (width - frame.width) / 2;
  const read = phase.at !== 'look' && phase.at !== 'type';

  return (
    <View style={s.screen}>
      {focused ? <StatusBar style="light" /> : null}
      {camera && focused ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={light}
          barcodeScannerSettings={SETTINGS}
          onBarcodeScanned={onRead}
          onMountError={() => setBroken(true)}
        />
      ) : null}
      {camera ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Taller than the window: Android can leave its own bars out of `height`. */}
          <Svg width={width} height={height + 200} style={s.shade}>
            <Path fill="#0A100D" fillOpacity={0.62} fillRule="evenodd" d={`M0 0H${width}V${height + 200}H0Z ${roundedBox(side, frame.top, frame.width, frame.height, CORNER)}`} />
          </Svg>
          <View style={{ position: 'absolute', left: side, top: frame.top, width: frame.width, height: frame.height }}><Corners done={read} /></View>
          {phase.at === 'look' ? (
            <Text style={[s.hint, { top: frame.top + frame.height + Space[5] }]} accessibilityLiveRegion="polite">
              {slow ? 'Δεν διαβάζεται; Κράτα το κινητό λίγο πιο μακριά ή άναψε το φως.' : 'Βάλε το barcode μέσα στο πλαίσιο'}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={[s.bar, { top: insets.top + Space[2] }]} pointerEvents="box-none">
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Κλείσιμο" hitSlop={8} style={({ pressed }) => [s.round, pressed && s.pressed]}>
          <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
        </Pressable>
        {camera ? (
          <Pressable
            onPress={() => { tap(); setLight((v) => !v); }}
            accessibilityRole="switch"
            accessibilityState={{ checked: light }}
            accessibilityLabel="Φως"
            style={({ pressed }) => [s.pill, light && s.pillOn, pressed && s.pressed]}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={light ? '#1C2A22' : '#fff'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M13 2.5L5 13.5h6l-1 8 8-11h-6l1-8z" />
            </Svg>
            <Text style={[s.pillText, light && s.pillTextOn]}>Φως</Text>
          </Pressable>
        ) : null}
      </View>

      {permission && !camera && phase.at === 'look' ? (
        <NoCamera
          state={broken ? 'broken' : permission.canAskAgain && !refused ? 'ask' : 'closed'}
          onAsk={() => void ask().then((p) => setRefused(!p.granted), () => setBroken(true))}
          onType={() => setPhase({ at: 'type' })}
        />
      ) : null}

      {looking ? (
        <View style={[s.bottom, { bottom: insets.bottom + Space[5] }]} pointerEvents="box-none">
          <Pressable onPress={() => setPhase({ at: 'type' })} accessibilityRole="button" style={({ pressed }) => [s.pill, s.typePill, pressed && s.pressed]}>
            <Text style={s.pillText}>Γράψε τον αριθμό</Text>
          </Pressable>
        </View>
      ) : null}

      {phase.at !== 'look' ? (
        <KeyboardAvoidingView behavior="padding" style={s.sheetHost} pointerEvents="box-none">
          <Sheet key={phase.at === 'type' ? 'type' : phase.code} maxHeight={Math.round(height - insets.top - 72)} bottom={insets.bottom}>
            {phase.at === 'type' ? <TypeNumber onCode={(code) => void find(code)} onBack={next} />
              : phase.at === 'ask' ? <Waiting />
              : phase.at === 'found' ? <ScanResult items={phase.items} onNext={next} />
              : phase.at === 'none' ? <NotFound code={phase.code} onNext={next} />
              : <Failed status={phase.status} onRetry={() => void find(phase.code)} onNext={next} />}
          </Sheet>
        </KeyboardAvoidingView>
      ) : null}
    </View>
  );
}

/** The four corners of the frame; green once a barcode was read. */
function Corners({ done }: { done: boolean }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const color = { borderColor: done ? '#72CF93' : '#fff' };
  return (
    <>
      <View style={[s.corner, color, { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: CORNER }]} />
      <View style={[s.corner, color, { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: CORNER }]} />
      <View style={[s.corner, color, { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: CORNER }]} />
      <View style={[s.corner, color, { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: CORNER }]} />
    </>
  );
}

/** The card at the bottom; comes up a little when it opens. */
function Sheet({ children, maxHeight, bottom }: { children: React.ReactNode; maxHeight: number; bottom: number }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [anim]);
  return (
    <Animated.View style={[s.sheet, { maxHeight, paddingBottom: bottom + Space[4], opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

function Waiting() {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    <View accessibilityLiveRegion="polite">
      <Text style={s.title}>Ψάχνουμε το προϊόν…</Text>
      <View style={s.waiting}>
        <Skeleton width={88} height={88} radius={Radius.md} />
        <View style={{ flex: 1, gap: Space[2] }}>
          <Skeleton height={18} />
          <Skeleton height={18} width="70%" />
          <Skeleton height={14} width="40%" />
        </View>
      </View>
    </View>
  );
}

function NotFound({ code, onNext }: { code: string; onNext: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const own = isStoreCode(code);
  return (
    <>
      <Text style={s.title}>{own ? 'Είναι κωδικός του καταστήματος' : 'Δεν το βρήκαμε'}</Text>
      <Text style={s.text}>
        {own
          ? 'Αυτό το barcode το βάζει το ίδιο το κατάστημα, π.χ. σε τυρί ή κρέας που ζυγίζεται. Ψάξε το προϊόν με το όνομά του.'
          : `Δεν έχουμε ακόμα προϊόν με barcode ${code}. Ψάξε το με το όνομά του.`}
      </Text>
      <View style={s.stack}>
        <Pressable onPress={() => router.dismissTo({ pathname: '/search', params: { focus: '1' } })} accessibilityRole="button" style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
          <Text style={s.secondaryText}>Ψάξε με το όνομα</Text>
        </Pressable>
        <View style={s.row}><NextButton onPress={onNext} /></View>
      </View>
    </>
  );
}

function Failed({ status, onRetry, onNext }: { status: number | null; onRetry: () => void; onNext: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    <>
      <Text style={s.title}>Δεν φορτώθηκε το προϊόν</Text>
      <Text style={s.text}>{status === 429 ? 'Πολλές αναζητήσεις μαζί. Δοκίμασε ξανά σε λίγο.' : 'Έλεγξε τη σύνδεσή σου στο ίντερνετ.'}</Text>
      <View style={s.stack}>
        <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
          <Text style={s.secondaryText}>Δοκίμασε ξανά</Text>
        </Pressable>
        <View style={s.row}><NextButton onPress={onNext} /></View>
      </View>
    </>
  );
}

function TypeNumber({ onCode, onBack }: { onCode: (code: string) => void; onBack: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const go = () => {
    const typed = typedCode(text);
    if ('code' in typed) onCode(typed.code);
    else setProblem(typed.problem);
  };
  return (
    <>
      <Text style={s.title}>Γράψε τον αριθμό του barcode</Text>
      <Text style={s.text}>Είναι κάτω από τις γραμμές.</Text>
      <TextInput
        autoFocus
        value={text}
        onChangeText={(v) => { setText(v); setProblem(null); }}
        onSubmitEditing={go}
        submitBehavior="submit"
        keyboardType="number-pad"
        returnKeyType="search"
        maxLength={24}
        placeholder="π.χ. 5201234567890"
        placeholderTextColor={T.c.ink3Text}
        accessibilityLabel="Αριθμός του barcode"
        style={[s.input, problem !== null && s.inputWrong]}
      />
      {problem ? <Text style={s.problem} accessibilityLiveRegion="polite">{problem}</Text> : null}
      <View style={s.stack}>
        <Pressable onPress={go} accessibilityRole="button" style={({ pressed }) => [s.button, s.primary, pressed && s.pressed]}>
          <Text style={s.primaryText}>Αναζήτηση</Text>
        </Pressable>
        <Pressable onPress={onBack} accessibilityRole="button" style={({ pressed }) => [s.link, pressed && s.pressed]}>
          <Text style={s.linkText}>Πίσω στην κάμερα</Text>
        </Pressable>
      </View>
    </>
  );
}

// Before the phone's own question, whose words («λήψη φωτογραφιών και εγγραφή
// βίντεο») say nothing of a barcode; or when the camera cannot be used.
function NoCamera({ state, onAsk, onType }: { state: 'ask' | 'closed' | 'broken'; onAsk: () => void; onType: () => void }) {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    // box-none: it fills the screen over the bar, and the X under it took no taps (r9).
    <View style={s.noCamera} pointerEvents="box-none">
      <BarcodeIcon size={64} color="#fff" />
      <Text style={s.bigTitle}>
        {state === 'ask' ? 'Δες πόσο κάνει σε κάθε κατάστημα' : state === 'closed' ? 'Η κάμερα είναι κλειστή' : 'Η κάμερα δεν άνοιξε'}
      </Text>
      <Text style={s.bigText}>
        {state === 'ask' ? 'Στρέψε την κάμερα στο barcode ενός προϊόντος. Διαβάζουμε μόνο τον αριθμό: δεν τραβάμε και δεν κρατάμε φωτογραφίες.'
          : state === 'closed' ? 'Άνοιξέ την για την εφαρμογή από τις ρυθμίσεις του κινητού, ή γράψε τον αριθμό.'
          : 'Μπορεί να τη χρησιμοποιεί άλλη εφαρμογή. Μπορείς να γράψεις τον αριθμό.'}
      </Text>
      {state === 'broken' ? null : (
        <Pressable onPress={state === 'ask' ? onAsk : () => void Linking.openSettings()} accessibilityRole="button" style={({ pressed }) => [s.button, s.primary, s.wide, pressed && s.pressed]}>
          <Text style={s.primaryText}>{state === 'ask' ? 'Συνέχεια' : 'Άνοιξε τις ρυθμίσεις'}</Text>
        </Pressable>
      )}
      <Pressable onPress={onType} accessibilityRole="button" style={({ pressed }) => [s.pill, s.typePill, pressed && s.pressed]}>
        <Text style={s.pillText}>Γράψε τον αριθμό</Text>
      </Pressable>
    </View>
  );
}

// Over the camera the colours are fixed: white on a dark shade, in both themes.
const SHADE = 'rgba(10,16,13,0.62)';
const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#0A100D' },
    shade: { position: 'absolute', left: 0, top: 0 },
    corner: { position: 'absolute', width: 36, height: 36 },
    hint: { ...T.text.title, fontFamily: Fonts.sans700, color: '#fff', textAlign: 'center', position: 'absolute', left: Space[6], right: Space[6] },
    bar: { position: 'absolute', left: Space[4], right: Space[4], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: SHADE },
    pressed: { opacity: 0.8 },
    pill: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space[2], borderRadius: Radius.pill, paddingHorizontal: Space[4], backgroundColor: SHADE },
    pillOn: { backgroundColor: '#fff' },
    pillText: { ...T.text.button, color: '#fff' },
    pillTextOn: { color: '#1C2A22' },
    typePill: { minHeight: 54, paddingHorizontal: Space[6], borderWidth: 2, borderColor: '#fff' },
    bottom: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
    sheetHost: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
    sheet: { backgroundColor: C.surface, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space[4], paddingTop: Space[5] },
    title: { ...T.text.h2, fontSize: Math.round(T.text.h2.fontSize * 0.85), color: C.ink },
    text: { ...T.text.body, color: C.ink2, marginTop: Space[1] },
    waiting: { flexDirection: 'row', alignItems: 'center', gap: Space[3], marginTop: Space[3], marginBottom: Space[3] },
    stack: { gap: Space[2], marginTop: Space[4] },
    row: { flexDirection: 'row' },
    button: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, borderWidth: 2, paddingHorizontal: Space[5] },
    wide: { alignSelf: 'stretch' },
    primary: { backgroundColor: C.brand, borderColor: C.brand },
    primaryText: { ...T.text.button, color: '#fff' },
    secondary: { backgroundColor: C.surface, borderColor: C.brandText },
    secondaryText: { ...T.text.button, color: C.brandText },
    link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    linkText: { ...T.text.bodyStrong, color: C.brandText },
    input: { ...T.text.title, fontSize: T.text.title.fontSize + 3, lineHeight: undefined, color: C.ink, minHeight: 58, marginTop: Space[3], paddingHorizontal: Space[4], borderRadius: Radius.md, borderWidth: 2, borderColor: C.line2, backgroundColor: C.surface, letterSpacing: 1, fontVariant: ['tabular-nums'] },
    inputWrong: { borderColor: C.accent },
    problem: { ...T.text.bodyStrong, color: C.accentText, marginTop: Space[2] },
    noCamera: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: Space[3], padding: Space[6] },
    bigTitle: { ...T.text.h2, color: '#fff', textAlign: 'center', marginTop: Space[2] },
    bigText: { ...T.text.body, fontSize: T.text.title.fontSize, lineHeight: T.text.title.lineHeight + 2, color: '#E6EDE8', textAlign: 'center', marginBottom: Space[3] },
  });
