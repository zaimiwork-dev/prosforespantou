// Grouped-list pieces for Ρυθμίσεις (owner 12-11: «looks really bad made»):
// a titled section, a card of rows, hairline dividers inset past the icon.
import { Children, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { CheckIcon, ChevronRightIcon } from '@/components/home/icons';
import { Fonts, Radius, Space, TextRoles, useType, type Palette } from '@/constants/theme';

type IconComp = (p: { size?: number; color: string }) => ReactNode;

const ICON_BOX = 36;
const INSET = Space[4] + ICON_BOX + Space[3];

function useRowStyles() {
  const T = useType();
  return useMemo(() => ({ T, s: makeStyles(T.c) }), [T]);
}

// `icons={false}` for a group of plain choice rows: dividers then start at the text.
export function SettingsSection({ title, footer, icons = true, children }: { title?: string; footer?: ReactNode; icons?: boolean; children: ReactNode }) {
  const { T, s } = useRowStyles();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={s.section}>
      {title ? <Text style={[T.text.caption, s.sectionTitle]} accessibilityRole="header">{title}</Text> : null}
      <View style={s.group}>
        {rows.map((r, i) => (
          <View key={i}>
            {i > 0 ? <View style={[s.divider, !icons && { marginLeft: Space[4] }]} /> : null}
            {r}
          </View>
        ))}
      </View>
      {footer ? <Text style={[T.text.caption, s.footer]}>{footer}</Text> : null}
    </View>
  );
}

// No icon, no box: an empty tinted square read as a missing picture (review 12-11).
function IconBox({ icon: Icon }: { icon?: IconComp }) {
  const { T, s } = useRowStyles();
  if (!Icon) return null;
  return <View style={s.iconBox}><Icon size={22} color={T.c.brandText} /></View>;
}

export function SettingsRow({
  icon,
  title,
  value,
  chevron = false,
  onPress,
  role = 'button',
  tone = 'ink',
}: {
  icon?: IconComp;
  title: string;
  value?: string;
  chevron?: boolean;
  onPress?: () => void;
  role?: 'button' | 'link';
  tone?: 'ink' | 'brand';
}) {
  const { T, s } = useRowStyles();
  // A long value too: two stores' names left the title in three lines and were cut (persona test r9).
  const stacked = T.text.body.fontSize > TextRoles.body.fontSize || (value?.length ?? 0) > 14;
  const titleColor = { color: tone === 'brand' ? T.c.brandText : T.c.ink };
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={role}
      accessibilityLabel={value ? `${title}, ${value}` : title}
      style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <IconBox icon={icon} />
      {/* Large text: the value goes under the title («Σκλαβ…» beside a title in three lines). */}
      {stacked ? (
        <View style={s.stacked}>
          <Text style={[T.text.body, titleColor]}>{title}</Text>
          {value ? <Text style={[T.text.body, s.under]}>{value}</Text> : null}
        </View>
      ) : (
        <>
          <Text style={[T.text.body, s.rowTitle, titleColor]}>{title}</Text>
          {value ? <Text style={[T.text.body, s.value]} numberOfLines={1}>{value}</Text> : null}
        </>
      )}
      {chevron ? <ChevronRightIcon size={20} color={T.c.ink3Text} /> : null}
    </Pressable>
  );
}

// The whole row toggles, not only the small switch (older thumbs).
export function SwitchRow({ icon, title, value, onValueChange }: { icon?: IconComp; title: string; value: boolean; onValueChange: (v: boolean) => void }) {
  const { T, s } = useRowStyles();
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value }}
      style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <IconBox icon={icon} />
      <Text style={[T.text.body, s.rowTitle, { color: T.c.ink }]}>{title}</Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: T.c.brand, false: T.c.line2 }}
        thumbColor="#fff"
        ios_backgroundColor={T.c.line2}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

export function RadioRow({ icon, title, selected, onPress }: { icon?: IconComp; title: string; selected: boolean; onPress: () => void }) {
  const { T, s } = useRowStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <IconBox icon={icon} />
      <Text style={[T.text.body, s.rowTitle, { color: T.c.ink }, selected && { fontFamily: Fonts.sans700 }]}>{title}</Text>
      {selected ? <CheckIcon size={22} color={T.c.brandText} /> : null}
    </Pressable>
  );
}

const makeStyles = (C: Palette) =>
  StyleSheet.create({
    section: { gap: Space[2] },
    sectionTitle: { color: C.ink3Text, fontFamily: Fonts.sans700, paddingHorizontal: Space[2] },
    group: { backgroundColor: C.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginLeft: INSET },
    row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Space[3], paddingHorizontal: Space[4], paddingVertical: Space[2] },
    pressed: { backgroundColor: C.bgSoft },
    iconBox: { width: ICON_BOX, height: ICON_BOX, borderRadius: Radius.sm, backgroundColor: C.bgSoft, alignItems: 'center', justifyContent: 'center' },
    stacked: { flex: 1 },
    under: { color: C.ink3Text },
    rowTitle: { flex: 1 },
    value: { color: C.ink3Text, flexShrink: 1, maxWidth: '50%', textAlign: 'right' },
    footer: { color: C.ink3Text, paddingHorizontal: Space[2] },
  });
