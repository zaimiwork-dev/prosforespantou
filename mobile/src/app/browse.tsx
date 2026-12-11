// «Όλα τα προϊόντα» — the whole catalogue by category, on offer or not (owner
// 2026-12-11: «very well categorised like gov.gr Πόσο Κάνει»; tree in the
// server's lib/browse-tree.ts). Three levels on one screen: /browse (groups),
// /browse?cat=drinks (subgroups), /browse?cat=drinks&sub=coffee (third level).
// A branch opens /products?cat=…, offers first. Only products a store sells
// today are listed. «Μόνο τα καταστήματά μου» counts only those stores.
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { api, type BrowseNode, type BrowseResponse } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useSettings } from '@/lib/settings';
import { Chevron, GroupIcon } from '@/components/browse-entry';
import { Fonts, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Row = { key: string; label: string; products: number; offers: number; icon?: string; all?: boolean; open: () => void };

const n = (x: number) => x.toLocaleString('el-GR');

export default function BrowseScreen() {
  const { cat, sub } = useLocalSearchParams<{ cat?: string; sub?: string }>();
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const settings = useSettings();
  const mine = settings.onlyMine && settings.myChains.length > 0 ? settings.myChains : undefined;
  const mineKey = mine?.join(',') ?? '';
  const { data, error, refresh } = useApi<BrowseResponse>(`browse:${mineKey}`, (signal) =>
    api.browse(mineKey ? mineKey.split(',') : undefined, signal));
  const groups: BrowseNode[] = data?.groups ?? [];
  const status = data ? 'done' : error ? 'error' : 'loading';

  const group = cat ? groups.find((g) => g.id === cat) : undefined;
  const branch = group && sub ? group.subs?.find((s) => s.id === sub) : undefined;

  const openList = (title: string, b: { cat: string; sub?: string; leaf?: string }) =>
    router.push({ pathname: '/products', params: { ...b, title } });

  let title = 'Όλα τα προϊόντα';
  let rows: Row[] = [];
  if (!cat) {
    rows = groups.map((g) => ({
      key: g.id, label: g.label, products: g.products, offers: g.offers, icon: g.id,
      open: () => router.push({ pathname: '/browse', params: { cat: g.id } }),
    }));
  } else if (group && !sub) {
    title = group.label;
    rows = [
      { key: 'all', label: `Όλα: ${group.label}`, products: group.products, offers: group.offers, all: true, open: () => openList(group.label, { cat: group.id }) },
      ...(group.subs ?? []).map((s) => ({
        key: s.id, label: s.label, products: s.products, offers: s.offers,
        open: () => (s.subs && s.subs.length > 0
          ? router.push({ pathname: '/browse', params: { cat: group.id, sub: s.id } })
          : openList(s.label, { cat: group.id, sub: s.id })),
      })),
    ];
  } else if (group && branch) {
    title = branch.label;
    rows = [
      { key: 'all', label: `Όλα: ${branch.label}`, products: branch.products, offers: branch.offers, all: true, open: () => openList(branch.label, { cat: group.id, sub: branch.id }) },
      ...(branch.subs ?? []).map((l) => ({
        key: l.id, label: l.label, products: l.products, offers: l.offers,
        open: () => openList(l.label, { cat: group.id, sub: branch.id, leaf: l.id }),
      })),
    ];
  }

  const total = groups.reduce((a, g) => a + g.products, 0);
  const header = (
    <View style={styles.head}>
      {!cat && status === 'done' ? (
        <Text style={styles.lead}>
          {n(total)} προϊόντα με σημερινή τιμή, σε προσφορά ή όχι. Πρώτα βλέπεις όσα είναι σε προσφορά.
        </Text>
      ) : null}
      {mine ? <Text style={styles.scope}>Μόνο στα καταστήματά σου</Text> : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title, headerTitleStyle: { fontFamily: Fonts.sans700, fontSize: T.title, color: C.ink } }} />
      <FlatList
        data={status === 'done' ? rows : []}
        keyExtractor={(r) => r.key}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: Space[2] }} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={item.open}
            accessibilityRole="button"
            accessibilityLabel={`${item.label}, ${n(item.products)} προϊόντα, ${n(item.offers)} σε προσφορά`}
            style={({ pressed }) => [styles.row, item.all && styles.rowAll, pressed && { opacity: 0.85 }]}>
            {item.icon ? (
              <View style={styles.icon}>
                <GroupIcon id={item.icon} color={C.brandText} />
              </View>
            ) : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.label, item.all && { color: C.brandText }]}>{item.label}</Text>
              <Text style={styles.meta}>
                {n(item.products)} {item.products === 1 ? 'προϊόν' : 'προϊόντα'}
              </Text>
              {item.offers > 0 ? <Text style={styles.offers}>{n(item.offers)} σε προσφορά</Text> : null}
            </View>
            <Chevron color={C.ink2} />
          </Pressable>
        )}
        ListEmptyComponent={
          status === 'loading' ? (
            <ActivityIndicator style={styles.state} size="large" color={C.brandText} />
          ) : status === 'error' ? (
            <View style={styles.state}>
              <Text style={styles.stateText}>Δεν φορτώθηκαν οι κατηγορίες. Έλεγξε τη σύνδεσή σου.</Text>
              <Pressable style={styles.retry} onPress={refresh} accessibilityRole="button">
                <Text style={styles.retryText}>Δοκίμασε ξανά</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.state}>
              <Text style={styles.stateText}>
                {mine ? 'Τα καταστήματά σου δεν έχουν προϊόντα εδώ σήμερα.' : 'Δεν υπάρχουν προϊόντα εδώ σήμερα.'}
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: Space[4], paddingBottom: Space[7] },
    head: { marginBottom: Space[3], gap: Space[1] },
    lead: { ...T.text.secondary, color: C.ink2 },
    scope: { ...T.text.secondary, color: C.brandText, fontFamily: Fonts.sans700 },
    row: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space[3],
      paddingVertical: Space[3],
      paddingHorizontal: Space[4],
      borderRadius: 14,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.surface,
    },
    rowAll: { borderColor: C.line2, backgroundColor: C.surface2 },
    icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
    label: { ...T.text.bodyStrong, color: C.ink },
    meta: { ...T.text.secondary, color: C.ink2 },
    offers: { ...T.text.secondary, color: C.accentText, fontFamily: Fonts.sans700 },
    state: { alignItems: 'center', paddingVertical: Space[6], gap: Space[3] },
    stateText: { ...T.text.body, color: C.ink2, textAlign: 'center' },
    retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Space[5], borderRadius: 999, backgroundColor: C.brand },
    retryText: { ...T.text.button, color: C.brandInk },
  });
