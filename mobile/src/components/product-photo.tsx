// A product's photo on a card, with one quiet retry and an honest «no photo»
// mark (owner 2026-12-16: «some pics from products do not work at all»).
// Measured that day: 96 of 17,030 live offers have no photo at all (90 of them
// Galaxias loose fruit and vegetables) and drew an empty grey box that read as
// broken; and a photo that failed once on a busy connection stayed blank until
// the card was built again (Pampers on Αρχική). The links themselves were fine
// (540 of 540 sampled loaded, 8–60 KB, ~0,1 s). Now a failed photo is asked
// for again once, 2 s later; with no photo, or a second failure, the box shows
// a small crossed-out picture instead of nothing.
import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '@/constants/theme';

const RETRY_MS = 2000;

export function ProductPhoto({
  uri,
  style,
  emptyStyle,
  transition = 150,
}: {
  uri: string | null | undefined;
  style: StyleProp<ImageStyle>;
  // The grey box the card draws when there is no photo.
  emptyStyle: StyleProp<ViewStyle>;
  transition?: number;
}) {
  const C = useColors();
  // fails: 0 = fine so far, 1 = failed once (retry pending/running), 2 = gave up.
  const [st, setSt] = useState({ uri, fails: 0, retry: 0 });
  if (st.uri !== uri) setSt({ uri, fails: 0, retry: 0 });
  useEffect(() => {
    if (st.fails !== 1 || st.retry !== 0) return;
    const t = setTimeout(() => setSt((s) => (s.uri === st.uri && s.fails === 1 ? { ...s, retry: 1 } : s)), RETRY_MS);
    return () => clearTimeout(t);
  }, [st.fails, st.retry, st.uri]);

  const waiting = st.fails === 1 && st.retry === 0;
  if (uri && st.fails < 2 && !waiting) {
    return (
      <Image
        key={st.retry}
        source={{ uri }}
        style={style}
        contentFit="contain"
        transition={transition}
        accessible={false}
        onError={() => setSt((s) => (s.uri !== uri ? s : { ...s, fails: s.retry === 0 ? 1 : 2 }))}
      />
    );
  }
  return (
    <View style={[style as StyleProp<ViewStyle>, emptyStyle, { alignItems: 'center', justifyContent: 'center' }]}>
      {waiting ? null : (
        <Svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke={C.ink3} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" accessibilityLabel="Χωρίς φωτογραφία">
          <Path d="M21 15V6a2 2 0 0 0-2-2H8M3.6 3.6A2 2 0 0 0 3 5v13a2 2 0 0 0 2 2h13a2 2 0 0 0 1.4-.6" />
          <Path d="M3 3l18 18M14 14l-3-3-6 6M10 8.5a1.5 1.5 0 0 0-1.5-1.5" />
        </Svg>
      )}
    </View>
  );
}
