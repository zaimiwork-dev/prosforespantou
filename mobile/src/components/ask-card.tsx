// The one-time «help us» card on Αρχική (owner decision 2026-12-13). Same
// shape as the website banner: a big filled yes, and right under it a quieter
// outline no — both always visible, both at least 48 dp. When it shows is
// decided by lib/ask-card.
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { setConsentChoice } from '@/lib/analytics';
import { STATS_BENEFIT, STATS_TITLE } from '@/lib/ask-card';
import { updateSettings } from '@/lib/settings';
import { Radius, Space, useType, type TypeScale } from '@/constants/theme';

export function AskCard() {
  const T = useType();
  const s = useMemo(() => makeStyles(T), [T]);
  const answer = (yes: boolean) => {
    const now = Date.now();
    updateSettings(yes ? { askedAt: now } : { askedAt: now, declinedAt: now });
    setConsentChoice(yes ? 'accepted' : 'rejected', 'home_card');
  };
  return (
    <View style={s.card} testID="ask-card">
      <Text style={[T.text.h2, s.title]} accessibilityRole="header">
        {STATS_TITLE}
      </Text>
      <Text style={s.body}>{STATS_BENEFIT}</Text>
      <Pressable style={({ pressed }) => [s.yes, pressed && { opacity: 0.85 }]} onPress={() => answer(true)} accessibilityRole="button">
        <Text style={s.yesText}>Ναι, βοηθάω</Text>
      </Pressable>
      <Pressable style={({ pressed }) => [s.no, pressed && { opacity: 0.85 }]} onPress={() => answer(false)} accessibilityRole="button">
        <Text style={s.noText}>Όχι, ευχαριστώ</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (T: TypeScale) => {
  const C = T.c;
  return StyleSheet.create({
    card: { gap: Space[3], padding: Space[4], borderRadius: Radius.lg, backgroundColor: C.bgSoft, borderWidth: 1, borderColor: C.line },
    title: { color: C.ink },
    body: { ...T.text.body, color: C.ink2 },
    yes: { minHeight: 56, borderRadius: Radius.pill, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space[5], marginTop: Space[1] },
    yesText: { ...T.text.button, color: '#fff' },
    no: { minHeight: 48, borderRadius: Radius.pill, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space[5] },
    noText: { ...T.text.bodyStrong, color: C.ink },
  });
};
