// A label whose longest word always fits on one line of its box: the font
// shrinks (down to `minScale`) instead of the word breaking («Σκλαβενίτ / ης»)
// or being cut («ΠΡΟΣΦ…»). See lib/fit-text. The box stretches across the
// parent, so it measures the room the label really has.
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { fitFontSize, weightOf } from '@/lib/fit-text';

export function FitText({
  children,
  style,
  minScale = 0.7,
  boxStyle,
  ...rest
}: Omit<TextProps, 'children'> & { children: string; minScale?: number; boxStyle?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0);
  const flat = StyleSheet.flatten(style) ?? {};
  const base = typeof flat.fontSize === 'number' ? flat.fontSize : 14;
  const size = fitFontSize(children, width, base, weightOf(typeof flat.fontFamily === 'string' ? flat.fontFamily : undefined), minScale, rest.numberOfLines);
  const sized = size === base ? null : {
    fontSize: size,
    ...(typeof flat.lineHeight === 'number' ? { lineHeight: Math.round((flat.lineHeight * size) / base) } : null),
  };
  return (
    <View style={[styles.box, boxStyle]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Text {...rest} style={[style, sized]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignSelf: 'stretch' } });
