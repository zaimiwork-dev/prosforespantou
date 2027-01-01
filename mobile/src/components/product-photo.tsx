// A product's photo on a card, with one quiet retry and an honest «no photo»
// mark (owner 2026-12-16: «some pics from products do not work at all»).
// Measured that day: 96 of 17,030 live offers have no photo at all (90 of them
// Galaxias loose fruit and vegetables) and drew an empty grey box that read as
// broken; and a photo that failed once on a busy connection stayed blank until
// the card was built again (Pampers on Αρχική). The links themselves were fine
// (540 of 540 sampled loaded, 8–60 KB, ~0,1 s). Now a failed photo is asked
// for again once, 2 s later; with no photo, or a second failure, the box shows
// a small crossed-out picture instead of nothing. Without a signal both tries fail
// at once: such a photo, and a store's logo, starts over when the connection is
// back (lib/photo-retry).
//
// Cards and rows ask for the small copy (@shared/photo-size, 2027-01-01), the product's own
// page (`large`) for the photo, with the small copy the card left in the phone's memory
// standing there until it arrives. Each takes the other's when its own does not come: a copy
// not made yet, a page opened without a signal.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '@/constants/theme';
import { smallPhoto } from '@shared/photo-size';
import { MAX_ROUNDS, onPhotoRound, photoGaveUp, photoRound } from '@/lib/photo-retry';

const RETRY_MS = 2000;

/** A store's logo in the box its caller draws. */
export function ChainLogo({ uri, style, label }: { uri: string; style: StyleProp<ImageStyle>; label?: string }) {
  const round = useSyncExternalStore(onPhotoRound, photoRound, photoRound);
  const [st, setSt] = useState({ uri, round, failed: false, tries: 0 });
  if (st.uri !== uri) setSt({ uri, round, failed: false, tries: 0 });
  else if (st.failed && st.round !== round && st.tries < MAX_ROUNDS) setSt({ uri, round, failed: false, tries: st.tries + 1 });
  return (
    <Image
      key={st.tries}
      source={{ uri }}
      style={style}
      contentFit="contain"
      accessible={label ? undefined : false}
      accessibilityLabel={label}
      onError={() => {
        photoGaveUp();
        setSt((s) => ({ ...s, failed: true, round: photoRound() }));
      }}
    />
  );
}

export function ProductPhoto({
  uri,
  style,
  emptyStyle,
  large = false,
  transition = 150,
}: {
  uri: string | null | undefined;
  style: StyleProp<ImageStyle>;
  // The grey box the card draws when there is no photo.
  emptyStyle: StyleProp<ViewStyle>;
  large?: boolean;
  transition?: number;
}) {
  const C = useColors();
  const round = useSyncExternalStore(onPhotoRound, photoRound, photoRound);
  // fails: 0 = fine so far, 1 = failed once (retry pending/running), 2 = gave up in `round`.
  const fresh = { uri, other: false, fails: 0, retry: 0, round, tries: 0 };
  const [st, setSt] = useState(fresh);
  if (st.uri !== uri) setSt(fresh);
  else if (st.fails === 2 && st.round !== round && st.tries < MAX_ROUNDS) setSt({ ...fresh, tries: st.tries + 1 });
  useEffect(() => {
    if (st.fails !== 1 || st.retry !== 0) return;
    const t = setTimeout(() => setSt((s) => (s.uri === st.uri && s.fails === 1 ? { ...s, retry: 1 } : s)), RETRY_MS);
    return () => clearTimeout(t);
  }, [st.fails, st.retry, st.uri]);

  const waiting = st.fails === 1 && st.retry === 0;
  if (uri && st.fails < 2 && !waiting) {
    const small = smallPhoto(uri);
    const [own, other] = small === null ? [uri, null] : large ? [uri, small] : [small, uri];
    return (
      <Image
        key={`${st.tries}/${st.retry}`}
        source={{ uri: (st.other && other) || own }}
        placeholder={large && small ? { uri: small } : undefined}
        placeholderContentFit="contain"
        recyclingKey={uri}
        style={style}
        contentFit="contain"
        transition={transition}
        accessible={false}
        onError={() => {
          if (other && !st.other) return setSt((s) => (s.uri === uri ? { ...s, other: true } : s));
          if (st.retry > 0) photoGaveUp();
          setSt((s) => (s.uri !== uri ? s : { ...s, other: false, fails: s.retry === 0 ? 1 : 2, round: photoRound() }));
        }}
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
