// «Ιστορικό τιμής» v4 (owner 2026-12-03: «the graph does not make any sense»).
// Lead sentence on top («Συνήθως 2,57 €. Σε προσφορά 6 φορές…»); then ONE
// stepped line — the price you would have paid each day: red where an offer
// ran (period shaded), dark at the regular price, dashed where the regular
// price is an estimate; the price on screen is the last, larger dot. All
// decisions live in the shared src/lib/price-history-view.ts (payLine, via
// price-timeline-model.ts); this only draws.
import { useMemo, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import type { PriceTimeline } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import { Fonts, Radius, Space, useType, type TypeScale, type Palette } from '@/constants/theme';
import {
  ESTIMATE_LEGEND,
  RANGES,
  SEEN_LEGEND,
  UNRELIABLE_LINE,
  chartLabel,
  domainFor,
  footnote,
  formatDay,
  headlineFor,
  payLine,
  pickLabel,
  pickPay,
  segmentX,
  thinLine,
  viewKind,
  xOf,
  yOf,
  yScaleFor,
  type Domain,
  type PayPick,
  type PaySegment,
  type RangeKey,
} from './price-timeline-model';

const HEIGHT = 200;
const TOP = 14;
const BOTTOM = 14;
const RIGHT = 14;
// Air between the price labels and the first point, so a dot never sits on a label.
const INSET = 14;

export function PriceHistory({ timeline, price }: { timeline?: PriceTimeline; price: number }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  const kind = viewKind(timeline);
  if (!timeline || kind === 'none') return null;
  if (kind === 'thin') return <Text style={styles.line}>{thinLine(timeline)}</Text>;
  if (kind === 'unreliable') return <Text style={styles.line}>{UNRELIABLE_LINE}</Text>;
  return <Chart timeline={timeline} price={price} />;
}

function Chart({ timeline, price }: { timeline: PriceTimeline; price: number }) {
  const T = useType();
  const C = T.c;
  const styles = useMemo(() => makeStyles(T), [T]);
  const [range, setRange] = useState<RangeKey>('ALL');
  const [width, setWidth] = useState(0);
  const [touch, setTouch] = useState<PayPick | null>(null);
  // Fixed per mount: the chart is a snapshot of «now», not a ticking clock.
  const [now] = useState(() => Date.now());

  const left = Math.round(T.caption * 5.2);
  const plotW = Math.max(width - left - INSET - RIGHT, 1);
  const plotH = HEIGHT - TOP - BOTTOM;

  const m = useMemo(() => {
    const d = domainFor(timeline, range, now);
    const segs = payLine(timeline, d);
    const y = yScaleFor([...segs.map((s) => s.price), price]);
    return { d, segs, y };
  }, [timeline, range, now, price]);

  const px = (t: number) => xOf(t, m.d, left + INSET, plotW);
  const py = (p: number) => yOf(p, m.y, TOP, plotH);

  const pan = useDragPick(m.d, m.segs, left + INSET, plotW, setTouch);
  const hasEstimate = m.segs.some((s) => s.estimate);
  const hasOffer = m.segs.some((s) => s.kind === 'offer');
  const hasRegular = m.segs.some((s) => s.kind === 'regular');
  const hasSeen = m.segs.some((s) => s.kind === 'seen');

  const headline = headlineFor(timeline, formatPrice, now, price);
  const note = footnote(timeline, now);
  const nowX = px(m.d.t1);
  const nowY = py(price);

  return (
    <View>
      {headline.pill ? (
        <View style={styles.pill}>
          <Text style={styles.pillText}>{headline.pill}</Text>
        </View>
      ) : null}
      {headline.sentence ? <Text style={styles.sentence}>{headline.sentence}</Text> : null}

      <View style={styles.readout} accessibilityLiveRegion="polite">
        {touch ? (
          <Text style={styles.readoutText}>
            <Text style={styles.readoutStrong}>{formatPrice(touch.price)}</Text>
            {`  ${[formatDay(touch.at, now), pickLabel(touch)].filter(Boolean).join(' · ')}`}
          </Text>
        ) : (
          <Text style={styles.hint}>Πάτησε και σύρε στο γράφημα</Text>
        )}
      </View>

      <View
        style={styles.chart}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={chartLabel(timeline, formatPrice, now, price)}
        {...pan.panHandlers}>
        {width > 0 ? (
          <>
            <Svg width={width} height={HEIGHT} pointerEvents="none">
              {m.y.ticks.map((tick) => (
                <Line key={tick} x1={left} x2={left + INSET + plotW} y1={py(tick)} y2={py(tick)} stroke={C.line} strokeWidth={1} />
              ))}
              {/* Offer periods shaded, then the steps' risers, then the line itself. */}
              {m.segs.map((s, i) => {
                if (s.kind !== 'offer') return null;
                const { x0, x1 } = segmentX(s, px);
                return <Rect key={`b${i}`} x={x0} y={TOP} width={x1 - x0} height={plotH} fill={C.accent} fillOpacity={0.1} />;
              })}
              {m.segs.map((s, i) => {
                const prev = m.segs[i - 1];
                if (!prev || prev.to !== s.from || prev.kind === 'seen' || s.kind === 'seen') return null;
                const x = px(s.from);
                return <Line key={`r${i}`} x1={x} x2={x} y1={py(prev.price)} y2={py(s.price)} stroke={C.ink3} strokeWidth={1.5} />;
              })}
              {m.segs.map((s, i) => {
                const { x0, x1 } = segmentX(s, px);
                const y = py(s.price);
                // Seen on that day, offer or not unknown: a dot, longer when it held for days.
                if (s.kind === 'seen') return <Line key={`s${i}`} x1={x0} x2={x1} y1={y} y2={y} stroke={C.ink3} strokeWidth={8} strokeLinecap="round" />;
                return s.kind === 'offer' ? (
                  <Line key={`s${i}`} x1={x0} x2={x1} y1={y} y2={y} stroke={C.accent} strokeWidth={4} strokeLinecap="butt" />
                ) : (
                  <Line key={`s${i}`} x1={x0} x2={x1} y1={y} y2={y} stroke={s.estimate ? C.ink3 : C.ink} strokeWidth={2.5} strokeDasharray={s.estimate ? '6 5' : undefined} />
                );
              })}
              {touch ? (
                <>
                  <Line x1={px(touch.at)} x2={px(touch.at)} y1={TOP} y2={HEIGHT - BOTTOM} stroke={C.ink3} strokeWidth={1} strokeDasharray="3 3" />
                  <Circle cx={px(touch.at)} cy={py(touch.price)} r={7} fill={C.surface} stroke={touch.kind === 'promo' ? C.accent : touch.kind === 'seen' ? C.ink3 : C.ink} strokeWidth={3} />
                </>
              ) : null}
              <Circle cx={nowX} cy={nowY} r={8} fill={C.accent} stroke={C.surface} strokeWidth={2} />
            </Svg>
            {m.y.ticks.map((tick) => (
              <Text key={tick} style={[styles.tick, { top: py(tick) - T.caption - 2, width: left - 6 }]} pointerEvents="none">
                {formatPrice(tick)}
              </Text>
            ))}
          </>
        ) : null}
      </View>

      <View style={[styles.dates, { paddingLeft: left + INSET, paddingRight: RIGHT }]}>
        <Text style={styles.dateText}>{formatDay(m.d.t0, now)}</Text>
        <Text style={styles.dateText}>Σήμερα</Text>
      </View>

      <View style={styles.legend}>
        {hasRegular ? <LegendDot color={C.ink} label="Κανονική τιμή" line /> : null}
        {hasOffer ? <LegendDot color={C.accent} label="Σε προσφορά" line /> : null}
        {hasSeen ? <LegendDot color={C.ink3} label={SEEN_LEGEND} /> : null}
        {hasEstimate ? (
          <View style={styles.legendItem}>
            <View style={{ width: 18, borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.ink3 }} />
            <Text style={styles.legendText}>{ESTIMATE_LEGEND}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.chips}>
        {RANGES.map((r) => {
          const on = r.key === range;
          return (
            <Pressable
              key={r.key}
              onPress={() => {
                setRange(r.key);
                setTouch(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={r.a11y}
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {note ? <Text style={styles.foot}>{note}</Text> : null}
    </View>
  );
}

// Press-and-drag over the plot. The responder is rebuilt when the scales change
// (range, width) so it never reads stale ones.
function useDragPick(d: Domain, segs: PaySegment[], left: number, plotW: number, setTouch: (p: PayPick | null) => void) {
  return useMemo(() => {
    const at = (x: number) => {
      const t = d.t0 + ((x - left) / plotW) * (d.t1 - d.t0);
      setTouch(pickPay(Math.min(Math.max(t, d.t0), d.t1), segs));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => at(e.nativeEvent.locationX),
      onPanResponderMove: (e) => at(e.nativeEvent.locationX),
      onPanResponderRelease: () => setTouch(null),
      onPanResponderTerminate: () => setTouch(null),
    });
  }, [d, segs, left, plotW, setTouch]);
}

function LegendDot({ color, label, line }: { color: string; label: string; line?: boolean }) {
  const T = useType();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <View style={styles.legendItem}>
      <View style={line ? { width: 18, height: 3, backgroundColor: color } : { width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const makeStyles = (T: TypeScale, C: Palette = T.c) =>
  StyleSheet.create({
    line: { ...T.text.body, color: C.ink2 },
    readout: { minHeight: 44, justifyContent: 'center' },
    readoutText: { ...T.text.body, color: C.ink },
    readoutStrong: { fontFamily: Fonts.sans900, color: C.ink },
    hint: { ...T.text.caption, color: C.ink3Text },
    chart: { height: HEIGHT, backgroundColor: C.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
    tick: { position: 'absolute', left: 4, ...T.text.caption, color: C.ink3Text, textAlign: 'right' },
    dates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Space[1] },
    dateText: { ...T.text.caption, color: C.ink3Text },
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space[4], marginTop: Space[2] },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space[2] },
    legendText: { ...T.text.caption, color: C.ink2 },
    // With large text the four do not fit one line: the last goes under.
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space[2], marginTop: Space[3] },
    chip: {
      flexGrow: 1,
      paddingHorizontal: Space[2],
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: Radius.pill,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.surface,
    },
    chipOn: { backgroundColor: C.brand, borderColor: C.brand },
    chipText: { ...T.text.bodyStrong, color: C.ink },
    chipTextOn: { color: '#fff' },
    sentence: { ...T.text.body, color: C.ink, marginBottom: Space[2] },
    pill: { alignSelf: 'flex-start', backgroundColor: C.goodBg, borderRadius: Radius.pill, paddingHorizontal: Space[3], paddingVertical: Space[1], marginBottom: Space[2] },
    pillText: { ...T.text.body, fontFamily: Fonts.sans700, color: C.good },
    foot: { ...T.text.caption, color: C.ink3Text, marginTop: Space[3] },
  });
