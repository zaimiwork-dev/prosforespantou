// The app's search box (same look as the Αναζήτηση tab): a pill with a
// magnifier, 56 dp tall, and a 48 dp «×» that empties it. Used over
// «Όλα τα προϊόντα» and inside a shelf (owner 2026-12-16: «when I am on this I
// don't have the option to search for something I want»).
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Fonts, Radius, Space, useType, type Palette, type TypeScale } from '@/constants/theme';

type Props = Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> & {
  value: string;
  onChangeText: (text: string) => void;
  /** read out with the field, e.g. «Αναζήτηση στα Γαλακτοκομικά» */
  label: string;
};

export function SearchField({ value, onChangeText, label, ...rest }: Props) {
  const T = useType();
  const C = T.c;
  const s = useMemo(() => makeStyles(T), [T]);
  return (
    <View style={s.field}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink3Text} strokeWidth={2.2} strokeLinecap="round" style={s.glass} pointerEvents="none">
        <Circle cx={11} cy={11} r={7} />
        <Path d="M20 20l-4-4" />
      </Svg>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={C.ink3Text}
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={label}
        style={s.input}
        {...rest}
      />
      {value.length > 0 ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Καθαρισμός" hitSlop={8} style={s.clear}>
          <Text style={s.clearText}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    field: { justifyContent: 'center' },
    glass: { position: 'absolute', left: Space[4], zIndex: 1 },
    input: {
      minHeight: 56,
      ...T.text.body,
      fontSize: T.bodyLg,
      color: C.ink,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line2,
      borderRadius: Radius.pill,
      paddingLeft: 52,
      paddingRight: 52,
    },
    clear: { position: 'absolute', right: 4, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    clearText: { ...T.text.h2, fontFamily: Fonts.sans500, color: C.ink2 },
  });
