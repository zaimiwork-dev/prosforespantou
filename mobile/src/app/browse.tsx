// «Όλα τα προϊόντα» — the whole catalogue by category, on offer or not (owner
// 2026-12-11: «very well categorised like gov.gr Πόσο Κάνει»; tree in the
// server's lib/browse-tree.ts). Three levels on one screen: /browse (groups),
// /browse?cat=drinks (subgroups), /browse?cat=drinks&sub=coffee (third level).
// A branch opens /products?cat=…, offers first. Only products a store sells
// today are listed. «Μόνο τα καταστήματά μου» counts only those stores.
//
// v2 (owner 2026-12-16: «a bit overwhelming, no pics and they are all in rows
// … the option to make them either rows or grids … default is in grids …
// like Πόσο Κάνει»): picture tiles by default — each branch shows its
// best-known product's photo (server getBrowseTree) — with a «Πλέγμα / Λίστα»
// switch kept in Settings, a search field on top, and the first page in two
// parts, food and the rest, as Πόσο Κάνει groups them.
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { api, type BrowseNode, type BrowseResponse } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { updateSettings, useSettings, type BrowseView } from '@/lib/settings';
import { Chevron, GridIcon, GroupIcon, ListIcon, useStoreNames } from '@/components/browse-entry';
import { SearchField } from '@/components/search-field';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Tile = { key: string; label: string; products: number; offers: number; image: string | null; icon: string; open: () => void };
type All = { label: string; products: number; offers: number; open: () => void };

// The first page in two parts, as «Πόσο Κάνει» does: what you eat and drink,
// then the house, yourself, the baby and the pets.
const HOUSE = new Set(['care', 'home', 'baby', 'pets']);

const n = (x: number) => x.toLocaleString('el-GR');
const count = (x: number) => `${n(x)} ${x === 1 ? 'προϊόν' : 'προϊόντα'}`;
// «προσφορές», not «σε προσφορά»: one line under a two-across tile.
const offersText = (x: number) => `${n(x)} ${x === 1 ? 'προσφορά' : 'προσφορές'}`;

// Two tiles across a phone, three on a small tablet, four on a big one; large
// text keeps two until there is room for three.
const columnsFor = (width: number, large: boolean) =>
  large ? (width >= 700 ? 3 : 2) : width >= 900 ? 4 : width >= 600 ? 3 : 2;

export default function BrowseScreen() {
  const { cat, sub, stores } = useLocalSearchParams<{ cat?: string; sub?: string; stores?: string }>();
  // One store's catalogue (from its offers, owner 2026-12-16), kept on every
  // level below and on the lists; «Όλα τα καταστήματα» drops it.
  const only = useMemo(() => {
    const ids = (stores ?? '').split(',').filter((x) => /^[a-z]{2,20}$/.test(x));
    return ids.length > 0 ? ids : null;
  }, [stores]);
  const carry = only ? { stores: only.join(',') } : {};
  const onlyNames = useStoreNames(only);
  const T = useType();
  const C = T.c;
  const settings = useSettings();
  const large = settings.textSize === 'large';
  const s = useMemo(() => makeStyles(T, large), [T, large]);
  const { width } = useWindowDimensions();
  const cols = columnsFor(width, large);
  const gap = Space[3];
  const tileW = Math.floor((width - Space[4] * 2 - gap * (cols - 1)) / cols);
  const view = settings.browseView;
  const [text, setText] = useState('');

  const mine = only ?? (settings.onlyMine && settings.myChains.length > 0 ? settings.myChains : undefined);
  const mineKey = mine?.join(',') ?? '';
  const { data, error, refresh } = useApi<BrowseResponse>(`browse:${mineKey}`, (signal) =>
    api.browse(mineKey ? mineKey.split(',') : undefined, signal));
  const groups: BrowseNode[] = data?.groups ?? [];
  const status = data ? 'done' : error ? 'error' : 'loading';

  const group = cat ? groups.find((g) => g.id === cat) : undefined;
  const branch = group && sub ? group.subs?.find((x) => x.id === sub) : undefined;

  const openList = (title: string, b: { cat: string; sub?: string; leaf?: string }) =>
    router.push({ pathname: '/products', params: { ...carry, ...b, title } });
  const search = () => {
    const t = text.trim();
    if (t.length >= 2) router.push({ pathname: '/products', params: { ...carry, q: t } });
  };

  const tile = (x: BrowseNode, icon: string, open: () => void): Tile =>
    ({ key: x.id, label: x.label, products: x.products, offers: x.offers, image: x.image ?? null, icon, open });

  let title = 'Όλα τα προϊόντα';
  let all: All | null = null;
  let sections: { title: string | null; tiles: Tile[] }[] = [];
  let total = 0;
  if (!cat) {
    const t = (g: BrowseNode) => tile(g, g.id, () => router.push({ pathname: '/browse', params: { ...carry, cat: g.id } }));
    sections = [
      { title: 'Τρόφιμα & ποτά', tiles: groups.filter((g) => !HOUSE.has(g.id)).map(t) },
      { title: 'Σπίτι, φροντίδα, μωρό & κατοικίδια', tiles: groups.filter((g) => HOUSE.has(g.id)).map(t) },
    ].filter((x) => x.tiles.length > 0);
    total = groups.reduce((a, g) => a + g.products, 0);
  } else if (group && !sub) {
    title = group.label;
    all = { label: group.label, products: group.products, offers: group.offers, open: () => openList(group.label, { cat: group.id }) };
    sections = [{
      title: null,
      tiles: (group.subs ?? []).map((x) => tile(x, group.id, () => (x.subs && x.subs.length > 0
        ? router.push({ pathname: '/browse', params: { ...carry, cat: group.id, sub: x.id } })
        : openList(x.label, { cat: group.id, sub: x.id })))),
    }];
    total = group.products;
  } else if (group && branch) {
    title = branch.label;
    all = { label: branch.label, products: branch.products, offers: branch.offers, open: () => openList(branch.label, { cat: group.id, sub: branch.id }) };
    sections = [{
      title: null,
      tiles: (branch.subs ?? []).map((l) => tile(l, group.id, () => openList(l.label, { cat: group.id, sub: branch.id, leaf: l.id }))),
    }];
    total = branch.products;
  }

  const label = (t: { label: string; products: number; offers: number }) =>
    `${t.label}, ${count(t.products)}${t.offers > 0 ? `, ${offersText(t.offers)}` : ''}`;

  const photo = (t: Tile, size: 'tile' | 'thumb') => (
    <View style={size === 'tile' ? s.photo : s.thumb}>
      {t.image ? (
        <Image source={{ uri: t.image }} style={s.image} contentFit="contain" transition={150} accessible={false} />
      ) : (
        <View style={s.iconBox}>
          <GroupIcon id={t.icon} size={size === 'tile' ? 40 : 26} color={C.brandText} />
        </View>
      )}
    </View>
  );

  const grid = (tiles: Tile[]) => (
    <View style={[s.grid, { gap }]}>
      {tiles.map((t) => (
        <Pressable
          key={t.key}
          onPress={t.open}
          accessibilityRole="button"
          accessibilityLabel={label(t)}
          style={({ pressed }) => [s.tile, { width: tileW }, pressed && s.pressed]}>
          {photo(t, 'tile')}
          <View style={s.tileBody}>
            <Text style={s.tileLabel} numberOfLines={large ? 4 : 3}>{t.label}</Text>
            {/* A count may take two lines (large text, «2.645 προσφορές»), never «1.085 προϊό…». */}
            <Text style={s.meta} numberOfLines={2}>{count(t.products)}</Text>
            <Text style={s.offers} numberOfLines={2}>{t.offers > 0 ? offersText(t.offers) : ' '}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );

  const list = (tiles: Tile[]) => (
    <View style={{ gap: Space[2] }}>
      {tiles.map((t) => (
        <Pressable
          key={t.key}
          onPress={t.open}
          accessibilityRole="button"
          accessibilityLabel={label(t)}
          style={({ pressed }) => [s.row, pressed && s.pressed]}>
          {photo(t, 'thumb')}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.rowLabel}>{t.label}</Text>
            <Text style={s.meta}>{count(t.products)}</Text>
            {t.offers > 0 ? <Text style={s.offers}>{offersText(t.offers)}</Text> : null}
          </View>
          <Chevron color={C.ink2} />
        </Pressable>
      ))}
    </View>
  );

  const toggle = (
    <View style={s.toggle} accessibilityRole="radiogroup" accessibilityLabel="Προβολή">
      {(['grid', 'list'] as BrowseView[]).map((v) => {
        const on = view === v;
        const color = on ? C.brandInk : C.ink2;
        return (
          <Pressable
            key={v}
            onPress={() => updateSettings({ browseView: v })}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={v === 'grid' ? 'Πλέγμα με φωτογραφίες' : 'Λίστα'}
            style={[s.toggleBtn, on && s.toggleOn]}>
            {v === 'grid' ? <GridIcon size={22} color={color} /> : <ListIcon size={22} color={color} />}
          </Pressable>
        );
      })}
    </View>
  );

  const skeleton = view === 'grid' ? (
    <View style={[s.grid, { gap }]} accessibilityLabel="Φόρτωση κατηγοριών">
      {Array.from({ length: cols * 3 }, (_, i) => (
        <View key={i} style={[s.tile, { width: tileW }]}>
          <View style={[s.photo, { backgroundColor: C.bgSoft }]} />
          <View style={s.tileBody}>
            <View style={[s.bar, { width: '80%' }]} />
            <View style={[s.bar, { width: '50%' }]} />
          </View>
        </View>
      ))}
    </View>
  ) : (
    <ActivityIndicator style={s.state} size="large" color={C.brandText} />
  );

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title, headerTitleStyle: { fontFamily: Fonts.sans700, fontSize: T.title, color: C.ink } }} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
        <SearchField
          value={text}
          onChangeText={setText}
          onSubmitEditing={search}
          label="Αναζήτηση προϊόντος"
          placeholder={T.body > 16 ? 'Τι ψάχνεις;' : 'Τι ψάχνεις; π.χ. γάλα'}
          returnKeyType="search"
        />
        <View style={s.bar2}>
          <Text style={s.total} accessibilityLiveRegion="polite">
            {status === 'done' ? `${count(total)}${only ? ` σε: ${onlyNames}` : mine ? ' στα καταστήματά σου' : ''}` : ' '}
          </Text>
          {toggle}
        </View>
        {only ? (
          <Pressable
            onPress={() => router.replace({ pathname: '/browse', params: { ...(cat ? { cat } : {}), ...(sub ? { sub } : {}) } })}
            accessibilityRole="button"
            hitSlop={8}
            style={s.allStores}>
            <Text style={s.allStoresText}>Δες όλα τα καταστήματα</Text>
          </Pressable>
        ) : null}

        {status === 'done' && all ? (
          <Pressable
            onPress={all.open}
            accessibilityRole="button"
            accessibilityLabel={`Όλα: ${label(all)}`}
            style={({ pressed }) => [s.all, pressed && s.pressed]}>
            <View style={s.allIcon}><GridIcon color={C.brandText} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.allLabel}>Όλα: {all.label}</Text>
              <Text style={s.meta}>
                {count(all.products)}{all.offers > 0 ? ` · ${offersText(all.offers)}` : ''}
              </Text>
            </View>
            <Chevron color={C.brandText} />
          </Pressable>
        ) : null}

        {status === 'loading' ? skeleton : status === 'error' ? (
          <View style={s.state}>
            <Text style={s.stateText}>Δεν φορτώθηκαν οι κατηγορίες. Έλεγξε τη σύνδεσή σου.</Text>
            <Pressable style={s.retry} onPress={refresh} accessibilityRole="button">
              <Text style={s.retryText}>Δοκίμασε ξανά</Text>
            </Pressable>
          </View>
        ) : sections.length === 0 || sections.every((x) => x.tiles.length === 0) ? (
          all ? null : (
            <View style={s.state}>
              <Text style={s.stateText}>
                {mine ? 'Τα καταστήματά σου δεν έχουν προϊόντα εδώ σήμερα.' : 'Δεν υπάρχουν προϊόντα εδώ σήμερα.'}
              </Text>
            </View>
          )
        ) : (
          sections.map((sec, i) => (
            <View key={sec.title ?? i} style={s.section}>
              {sec.title ? <Text style={s.h2} accessibilityRole="header">{sec.title}</Text> : null}
              {view === 'grid' ? grid(sec.tiles) : list(sec.tiles)}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = (T: TypeScale, large: boolean, C: Palette = T.c) =>
  StyleSheet.create({
    allStores: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    allStoresText: { ...T.text.body, color: C.brandText, fontFamily: Fonts.sans700, textDecorationLine: 'underline' },
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    pressed: { opacity: 0.85 },
    bar2: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space[2], marginTop: Space[3], marginBottom: Space[3] },
    total: { ...T.text.secondary, color: C.ink2, flexShrink: 1 },
    toggle: { flexDirection: 'row', borderWidth: 1, borderColor: C.line2, borderRadius: Radius.pill, padding: 2, backgroundColor: C.surface },
    toggleBtn: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill },
    toggleOn: { backgroundColor: C.brand },
    section: { marginTop: Space[2], marginBottom: Space[4] },
    h2: { ...T.text.h2, color: C.ink, marginBottom: Space[3] },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    tile: { backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    photo: { aspectRatio: 16 / 10, backgroundColor: C.imageBg, padding: Space[2] },
    image: { width: '100%', height: '100%' },
    iconBox: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bgSoft, borderRadius: Radius.sm },
    tileBody: { paddingHorizontal: Space[3], paddingTop: Space[2], paddingBottom: Space[3], gap: 2, flexGrow: 1 },
    // Room for the label's lines on every tile, so a row of tiles lines up.
    tileLabel: { ...T.text.bodyStrong, color: C.ink, minHeight: T.text.bodyStrong.lineHeight * 2, flexGrow: 1 },
    meta: { ...T.text.secondary, color: C.ink2 },
    offers: { ...T.text.secondary, color: C.accentText, fontFamily: Fonts.sans700 },
    bar: { height: 12, borderRadius: 6, backgroundColor: C.bgSoft, marginTop: Space[1] },
    row: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[3],
      paddingVertical: Space[2],
      paddingHorizontal: Space[3],
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.surface,
    },
    thumb: { width: 56, height: 56, borderRadius: Radius.sm, backgroundColor: C.imageBg, padding: 4, overflow: 'hidden' },
    rowLabel: { ...T.text.bodyStrong, color: C.ink },
    all: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[3],
      paddingVertical: Space[3],
      paddingHorizontal: Space[4],
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.surface2,
      marginBottom: Space[3],
    },
    allIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
    allLabel: { ...T.text.bodyStrong, color: C.brandText },
    state: { alignItems: 'center', paddingVertical: Space[6], gap: Space[3] },
    stateText: { ...T.text.body, color: C.ink2, textAlign: 'center' },
    retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[5], borderRadius: 999, backgroundColor: C.brand },
    retryText: { ...T.text.button, color: C.brandInk },
  });
