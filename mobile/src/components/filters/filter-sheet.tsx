// Bottom sheet for the offers screen: chains, departments and sort. The
// choices are a DRAFT until «Δες N προσφορές» is pressed; N comes from the
// API (limit=1) for the draft, so the shopper sees what they will get.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Dimensions, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api, type Chain, type DealSort, type MetaResponse } from '@/lib/api';
import { ChainTile, TileGrid } from '@/components/chain-tile';
import { Chip } from '@/components/chip';
import { Fonts, Radius, Space, useType, useColors, type Palette } from '@/constants/theme';

// `short`: the one-line pill on the offers tab, when the full label would be cut.
export const SORTS: { id: DealSort; label: string; short?: string }[] = [
  { id: 'hot', label: 'Δημοφιλή' },
  { id: 'expiring', label: 'Λήγουν σύντομα' },
  { id: 'discount', label: 'Μεγαλύτερη έκπτωση' },
  { id: 'price_asc', label: 'Τιμή: χαμηλή → υψηλή' },
  // Per kilo, not per pack (persona round 6, Κώστας); same words as search.
  { id: 'unit_asc', label: 'Φθηνότερο ανά κιλό, λίτρο ή τεμάχιο', short: 'Φθηνότερο ανά κιλό' },
  { id: 'price_desc', label: 'Τιμή: υψηλή → χαμηλή' },
  { id: 'newest', label: 'Νεότερες' },
];

export type Filters = {
  // «Τα καταστήματά μου»: stands for the stores picked in Ρυθμίσεις.
  mine: boolean;
  chains: string[];
  categories: string[];
  sort: DealSort;
};

export const NO_FILTERS: Filters = { mine: false, chains: [], categories: [], sort: 'hot' };

// The chain ids a filter set means, «mine» expanded and de-duplicated.
export function effectiveChains(f: Filters, myChains: string[]): string[] {
  return Array.from(new Set([...(f.mine ? myChains : []), ...f.chains]));
}

// Stores counted one by one («Τα καταστήματά μου» with 3 stores = 3, not 1 —
// round 2), plus categories.
export function activeCount(f: Filters, myChains: string[] = []): number {
  return effectiveChains(f, myChains).length + f.categories.length;
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const H = Dimensions.get('window').height;

export function FilterSheet({
  visible,
  focus,
  value,
  chains,
  categories,
  myChains,
  onClose,
  onApply,
}: {
  visible: boolean;
  focus: 'filters' | 'sort';
  value: Filters;
  chains: Chain[];
  categories: MetaResponse['categories'];
  myChains: string[];
  onClose: () => void;
  onApply: (f: Filters) => void;
}) {
  // The body mounts on open, so its draft always starts from the applied filters.
  return visible ? (
    <SheetBody focus={focus} initial={value} chains={chains} categories={categories} myChains={myChains} onClose={onClose} onApply={onApply} />
  ) : null;
}

function SheetBody({
  focus,
  initial,
  chains,
  categories,
  myChains,
  onClose,
  onApply,
}: {
  focus: 'filters' | 'sort';
  initial: Filters;
  chains: Chain[];
  categories: MetaResponse['categories'];
  myChains: string[];
  onClose: () => void;
  onApply: (f: Filters) => void;
}) {
  const styles = useStyles();
  const T = useType();
  const C = T.c;
  const [draft, setDraft] = useState<Filters>(initial);
  const [slide] = useState(() => new Animated.Value(H));
  const [fade] = useState(() => new Animated.Value(0));
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const sortY = useRef(0);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }),
    ]).start();
  }, [slide, fade]);

  const close = (after?: () => void) => {
    Animated.parallel([
      Animated.timing(slide, { toValue: H, duration: 200, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => (after ? after() : onClose()));
  };

  // Pending total for the draft. Only the settled request writes state, and
  // «loading» is derived by comparing keys, so no setState runs in the effect body.
  const ids = useMemo(() => effectiveChains(draft, myChains), [draft, myChains]);
  const storeScoped = ids.length > 0;
  const key = `${ids.join(',')}|${draft.categories.join(',')}|${draft.sort}`;
  const [count, setCount] = useState<{ key: string; n: number | null }>({ key: '', n: null });
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        .deals({ limit: 1, chain: ids, categories: draft.categories, sort: draft.sort }, ctrl.signal)
        .then((r) => setCount({ key, n: r.total }))
        .catch(() => {
          if (!ctrl.signal.aborted) setCount({ key, n: null });
        });
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [key, ids, draft.categories, draft.sort]);
  const settled = count.key === key;
  const total = settled ? count.n : null;

  const hasAny = activeCount(draft, myChains) > 0 || draft.sort !== 'hot';
  const label = !settled ? 'Φόρτωση…' : total === null ? 'Δες τις προσφορές' : total === 0 ? 'Καμία προσφορά' : `Δες ${total.toLocaleString('el-GR')} προσφορές`;

  const tiles = [
    myChains.length ? (
      // «Τα καταστήματά μου» and single stores are alternatives: ticking one
      // unticks the other. Adding Bazaar to a ticked «mine» still showed the
      // shopper's own stores and the count said 4 (round 6, four testers).
      <ChainTile key="mine" label="Τα καταστήματά μου" selected={draft.mine} onPress={() => setDraft({ ...draft, mine: !draft.mine, chains: draft.mine ? draft.chains : [] })}>
        {/* On the light logo frame, so the fill green (the text green is for dark backgrounds) */}
        <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke={C.brand} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 20.5s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10.5c0 5.4-7 10-7 10z" />
        </Svg>
      </ChainTile>
    ) : null,
    ...chains.map((c) => (
      <ChainTile key={c.id} chain={c} selected={draft.chains.includes(c.id)} onPress={() => setDraft({ ...draft, mine: false, chains: toggle(draft.chains, c.id) })} />
    )),
  ];

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <View style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Κλείσιμο" accessibilityRole="button" />
        </Animated.View>
        <Animated.View style={[styles.sheet, { transform: [{ translateY: slide }] }]}>
          <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
            <View style={styles.handle} />
            <View style={styles.head}>
              <Text style={[T.text.h2, { color: C.ink, flex: 1 }]}>{/* One sheet holds stores, aisles and order: «Σειρά» on top of all of it read wrong (Κώστας, round 7). */}Φίλτρα</Text>
              <Pressable onPress={() => close()} accessibilityRole="button" accessibilityLabel="Κλείσιμο" hitSlop={8} style={styles.closeBtn}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2.4} strokeLinecap="round">
                  <Path d="M6 6l12 12M18 6L6 18" />
                </Svg>
              </Pressable>
            </View>

            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.body}
              onLayout={() => {
                if (focus === 'sort') scrollRef.current?.scrollTo({ y: Math.max(0, sortY.current - Space[2]), animated: false });
              }}>
              <Text style={[T.text.bodyStrong, styles.section]}>Καταστήματα</Text>
              {chains.length ? <TileGrid>{tiles}</TileGrid> : <Text style={[T.text.body, { color: C.ink3Text }]}>Φόρτωση καταστημάτων…</Text>}

              <Text style={[T.text.bodyStrong, styles.section]}>Κατηγορίες</Text>
              <TileGrid>
                {categories.map((c) => {
                  const on = draft.categories.includes(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setDraft({ ...draft, categories: toggle(draft.categories, c.id) })}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${c.full}, ${c.offers} προσφορές`}
                      style={[styles.cat, on && styles.catOn]}>
                      <Text style={[T.text.chip, { color: C.ink, flex: 1 }, on && { fontFamily: Fonts.sans700 }]} numberOfLines={2}>
                        {c.label}
                      </Text>
                      {/* All-store counts: hidden once stores are chosen, where they
                          would exceed the total shown (round 2, 2026-12-03). */}
                      {storeScoped ? null : <Text style={[T.text.caption, { color: C.ink3Text }]}>{c.offers.toLocaleString('el-GR')}</Text>}
                    </Pressable>
                  );
                })}
              </TileGrid>

              <View onLayout={(e) => (sortY.current = e.nativeEvent.layout.y)}>
                <Text style={[T.text.bodyStrong, styles.section]}>Σειρά</Text>
                <View style={styles.sorts}>
                  {SORTS.map((s) => (
                    <Chip key={s.id} label={s.label} selected={draft.sort === s.id} onPress={() => setDraft({ ...draft, sort: s.id })} />
                  ))}
                </View>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              {hasAny ? (
                <Pressable onPress={() => setDraft({ ...NO_FILTERS })} accessibilityRole="button" style={styles.clear}>
                  <Text style={[T.text.button, { color: C.brandText }]}>Καθαρισμός</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => close(() => onApply(draft))}
                accessibilityRole="button"
                style={({ pressed }) => [styles.apply, pressed && { opacity: 0.85 }]}>
                <Text style={[T.text.button, { color: '#fff' }]}>{label}</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const makeStyles = (C: Palette) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: C.scrim },
  sheet: {
    height: '88%',
    backgroundColor: C.bg,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    overflow: 'hidden',
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.line2, marginTop: Space[2] },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space[4], paddingTop: Space[3], paddingBottom: Space[2] },
  closeBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: Space[4], paddingBottom: Space[5] },
  section: { color: C.ink, marginTop: Space[5], marginBottom: Space[3] },
  cat: {
    flex: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space[2],
    paddingHorizontal: Space[3],
    paddingVertical: Space[2],
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  catOn: { borderColor: C.brandText, backgroundColor: C.bgSoft },
  sorts: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[2] },
  footer: { flexDirection: 'row', gap: Space[3], padding: Space[4], borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface },
  clear: { minHeight: 52, paddingHorizontal: Space[4], borderRadius: Radius.pill, borderWidth: 1.5, borderColor: C.brandText, alignItems: 'center', justifyContent: 'center' },
  apply: { flex: 1, minHeight: 52, paddingHorizontal: Space[4], borderRadius: Radius.pill, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
});

// Rebuilt when the palette changes (light/dark).
function useStyles() {
  const C = useColors();
  return useMemo(() => makeStyles(C), [C]);
}
