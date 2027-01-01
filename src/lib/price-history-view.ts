// «Ιστορικό τιμής» — everything the website AND the app decide before they draw
// (owner 2026-11-22: «make the price history refined, readable and actually
// usable»). One copy: the app imports it as @shared/price-history-view (see
// mobile/metro.config.js), so the two can never word or scale it differently.
//
//   - which of four cases to show (nothing / one reading / not trustworthy / chart)
//   - the lead sentence in plain Greek: «Συνήθως 2,57 €. Σε προσφορά 6 φορές
//     από τον Σεπτέμβριο, με χαμηλότερη τιμή 1,53 €.»
//   - time and price scales, what falls inside a range, what a finger touches
//   - the dotted «συνήθως» line and the shaded offer periods
//
// Moved here from mobile/src/components/offer/price-timeline-model.ts, which
// now re-exports it. No percentage is computed here: the one shown
// (`shelfChangePct`) comes from the server and is only rounded for printing.
// PURE: relative type imports only — no Next.js, no React Native, no globals.
import type { PriceTimeline } from './price-timeline.ts';

export type RangeKey = '1M' | '3M' | '6M' | 'ALL';
export const RANGES: { key: RangeKey; label: string; days: number | null; a11y: string }[] = [
  { key: '1M', label: '1 μήνας', days: 30, a11y: 'Τελευταίος μήνας' },
  { key: '3M', label: '3 μήνες', days: 91, a11y: 'Τελευταίοι τρεις μήνες' },
  { key: '6M', label: '6 μήνες', days: 182, a11y: 'Τελευταίοι έξι μήνες' },
  { key: 'ALL', label: 'Όλα', days: null, a11y: 'Όλο το ιστορικό' },
];

const DAY = 86400000;
const EPS = 0.005;
const MONTHS_ACC = ['Ιανουάριο', 'Φεβρουάριο', 'Μάρτιο', 'Απρίλιο', 'Μάιο', 'Ιούνιο', 'Ιούλιο', 'Αύγουστο', 'Σεπτέμβριο', 'Οκτώβριο', 'Νοέμβριο', 'Δεκέμβριο'];
const MONTHS_SHORT = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'];

// A chart needs at least this much history to say anything: an AB bread
// whose per-SKU rows began that morning drew ten hours as a «history»
// (2026-11-22). Shorter = the «tracking since» line.
export const MIN_CHART_DAYS = 7;
// «Η χαμηλότερη τιμή από …» is a claim about a stretch of time; on a few
// days of data it is true and misleading («lowest since November» on 22 Nov).
export const MIN_LOWEST_CLAIM_DAYS = 28;
// «Συνήθως» is a claim about most days: with fewer read than this it is not made.
export const MIN_USUAL_DAYS = 14;

export type ViewKind = 'none' | 'thin' | 'unreliable' | 'chart';
export function viewKind(t: PriceTimeline | undefined | null, now: number = Date.now()): ViewKind {
  if (!t || t.quality === 'none') return 'none';
  if (t.quality === 'thin') return 'thin';
  if (t.reliable === false) return 'unreliable';
  if (t.since && now - ms(t.since) < MIN_CHART_DAYS * DAY) return 'thin';
  return 'chart';
}

const ms = (iso: string) => new Date(iso).getTime();

/** «12 Νοε», plus the year when it is not the current one. */
export function formatDay(iso: string | number, now: number = Date.now()): string {
  const d = new Date(iso);
  const base = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return d.getFullYear() === new Date(now).getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** Accusative month for «από …»: «Οκτώβριο», «Οκτώβριο 2025» across a year. */
export function formatMonthFrom(iso: string, now: number = Date.now()): string {
  const d = new Date(iso);
  const m = MONTHS_ACC[d.getMonth()];
  return d.getFullYear() === new Date(now).getFullYear() ? m : `${m} ${d.getFullYear()}`;
}

// ---- Scales ---------------------------------------------------------------

export type Domain = { t0: number; t1: number };
export function domainFor(t: PriceTimeline, range: RangeKey, now: number): Domain {
  const since = t.since ? ms(t.since) : now - 30 * DAY;
  const days = RANGES.find((r) => r.key === range)?.days ?? null;
  const t0 = days == null ? since : Math.max(since, now - days * DAY);
  // At least a day wide so a brand-new history does not divide by zero.
  return { t0: Math.min(t0, now - DAY), t1: now };
}

export type Step = { from: number; to: number; price: number };
export type PromoMark = { at: number; until: number | null; price: number };

/**
 * The stepped shelf line as an SVG path. A step shorter than `minPx` (a price
 * read for seconds) is widened to `minPx` so it stays visible.
 */
export function shelfPath(steps: Step[], x: (t: number) => number, y: (p: number) => number, minPx = 4): string {
  let d = '';
  steps.forEach((s, i) => {
    const x0 = x(s.from);
    const x1 = Math.max(x(s.to), x0 + minPx);
    const yy = y(s.price).toFixed(1);
    d += i === 0 ? `M ${x0.toFixed(1)} ${yy} L ${x1.toFixed(1)} ${yy}` : ` L ${x0.toFixed(1)} ${yy} L ${x1.toFixed(1)} ${yy}`;
  });
  return d;
}

/** Shelf steps clipped to the domain; steps wholly outside are dropped. */
export function visibleShelf(t: PriceTimeline, d: Domain): Step[] {
  return t.shelf
    .map((s) => ({ from: ms(s.from), to: ms(s.to), price: s.price }))
    .filter((s) => s.to >= d.t0 && s.from <= d.t1)
    .map((s) => ({ ...s, from: Math.max(s.from, d.t0), to: Math.min(s.to, d.t1) }));
}

// A running offer runs up to NOW. The server closes it at the moment it wrote
// the answer; on a kept answer, hours old, the line went back up to the regular
// price at «Σήμερα» while the offer was still on (persona test r9, Ρούλα).
const runsUntil = (p: { until: string | null; ongoing: boolean }, now: number): number | null =>
  p.ongoing ? Math.max(now, p.until ? ms(p.until) : now) : p.until ? ms(p.until) : null;

/**
 * Promos in the domain. A segment exists only when the data closes it
 * (`until`) or says it is still running (`ongoing`, drawn up to now); a promo
 * is never stretched to the next point.
 */
export function visiblePromos(t: PriceTimeline, d: Domain): PromoMark[] {
  return t.promos
    .map((p) => ({
      at: ms(p.at),
      until: runsUntil(p, d.t1),
      price: p.price,
    }))
    .filter((p) => p.at >= d.t0 && p.at <= d.t1);
}

export type Band = { from: number; to: number };
/**
 * The offer periods to shade: only the ones whose span the data knows (closed,
 * or still running). An offer with an unknown end stays a dot — shading it to
 * the next reading would invent days it may not have run.
 */
export function offerBands(promos: PromoMark[]): Band[] {
  return promos
    .filter((p): p is PromoMark & { until: number } => p.until != null && p.until > p.at)
    .map((p) => ({ from: p.at, to: p.until }));
}

/**
 * The usual price (same number as «Κανονική τιμή» and the card's «κανονικά»),
 * drawn as a dotted reference line — unless the shelf line already says it
 * (a single flat step at that price).
 */
export function usualLineFor(t: PriceTimeline): number | null {
  const u = t.stats.shelfUsual ?? null;
  if (u == null) return null;
  if (t.shelf.length <= 1 && t.stats.shelfNow != null && Math.abs(t.stats.shelfNow - u) < EPS) return null;
  return u;
}

export type YScale = { lo: number; hi: number; ticks: number[] };
/** Price axis over everything visible (+ the price on screen), with 2-3 gridlines. */
export function yScaleFor(prices: number[]): YScale {
  const vals = prices.filter((p) => Number.isFinite(p));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  if (!(max - min >= 0.01)) {
    // Flat history: one gridline, room above and below.
    const pad = Math.max(min * 0.1, 0.1);
    return { lo: min - pad, hi: max + pad, ticks: [round2(min)] };
  }
  const pad = (max - min) * 0.12;
  const mid = round2((min + max) / 2);
  const ticks = [round2(min), mid, round2(max)];
  // Drop a middle line that would sit on top of a neighbour as printed.
  const uniq = ticks.filter((v, i) => i === 0 || Math.abs(v - ticks[i - 1]) >= 0.01);
  return { lo: min - pad, hi: max + pad, ticks: uniq };
}
const round2 = (n: number) => Math.round(n * 100) / 100;

export const xOf = (time: number, d: Domain, left: number, width: number) =>
  left + ((time - d.t0) / (d.t1 - d.t0)) * width;
export const yOf = (price: number, s: YScale, top: number, height: number) =>
  top + (1 - (price - s.lo) / (s.hi - s.lo)) * height;

// ---- «The price you'd pay» — the one line the chart draws ------------------
//
// Owner 2026-12-03: «istoriko timis looks broken, the graph does not make any
// sense». It drew the regular price only from when we began reading it (weeks)
// and every earlier offer as a loose red dot, so a shopper could not tell what
// the price was on any day. Now ONE stepped line: on each day, the offer price
// if an offer ran, else the regular price.
//   - An offer runs from its first sighting to its known end (lastSeenAt). Most
//     old ones have no known end (100k of 124k): drawn ASSUMED_OFFER_DAYS long,
//     cut short by the next price reading. Measured 12-03 on offers with a
//     known end: median 11–21 days at the big stores, so 10 does not overstate.
//   - The regular price is the shelf step in force; where we hold no reading
//     (before the first, after a dead feed) it is the usual price, marked
//     `estimate` (drawn dashed, read out as «περίπου»).
//   - A price we saw without knowing whether it was an offer (lib/price-timeline
//     PRICE_SEEN) stands on the days we saw it, with its date and no name. Where
//     nothing is known at all the line has a gap.
//   - An offer last read one night and another price of it the next is one offer
//     whose price moved: the line does not go back to the regular price between.
export const ASSUMED_OFFER_DAYS = 10;
const NIGHT_TO_NIGHT = 2 * DAY; // one missed night allowed

export type PaySegment = { from: number; to: number; price: number; kind: 'offer' | 'regular' | 'seen'; estimate: boolean };

export function payLine(t: PriceTimeline, d: Domain): PaySegment[] {
  const shelf = t.shelf.map((s) => ({ from: ms(s.from), to: ms(s.to), price: s.price })).sort((a, b) => a.from - b.from);
  const usual = t.stats.shelfUsual ?? t.stats.shelfNow ?? shelf[0]?.price ?? null;
  const seen = (t.seen ?? []).map((s) => ({ from: ms(s.from), to: ms(s.to), price: s.price }));
  const sightings = t.promos.map((p) => ({ at: ms(p.at), until: runsUntil(p, d.t1), price: p.price })).sort((a, b) => a.at - b.at);
  const offers = sightings.map((p, i) => {
    const next = sightings[i + 1]?.at ?? Infinity;
    if (p.until != null) {
      // Known end; at least a day so a one-run sighting stays visible.
      const end = next - p.until <= NIGHT_TO_NIGHT ? next : Math.max(p.until, p.at + DAY);
      return { from: p.at, to: Math.min(end, next), price: p.price };
    }
    // Unknown end: another reading after it means it was over by then.
    const readAfter = Math.min(...[...shelf, ...seen].map((s) => s.from).filter((from) => from > p.at));
    return { from: p.at, to: Math.min(p.at + ASSUMED_OFFER_DAYS * DAY, next, readAfter), price: p.price };
  }).filter((o) => o.to > o.from);

  const regularAt = (time: number): { price: number; estimate: boolean } | null => {
    const step = shelf.find((s) => time >= s.from && time <= s.to);
    if (step) return { price: step.price, estimate: false };
    // After the last reading: that price carries on. Before the first: the usual one.
    const last = shelf[shelf.length - 1];
    if (last && time > last.to) return { price: last.price, estimate: true };
    return usual != null ? { price: usual, estimate: true } : null;
  };

  const cuts = new Set<number>([d.t0, d.t1]);
  for (const s of shelf) { cuts.add(s.from); cuts.add(s.to); }
  for (const o of [...offers, ...seen]) { cuts.add(o.from); cuts.add(o.to); }
  const xs = [...cuts].filter((c) => c >= d.t0 && c <= d.t1).sort((a, b) => a - b);

  const out: PaySegment[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    if (b - a < 1000) continue;
    const mid = (a + b) / 2;
    let offer: (typeof offers)[number] | undefined;
    for (const o of offers) if (mid >= o.from && mid < o.to) offer = o; // the latest one wins
    const sight = offer ? undefined : seen.filter((s) => mid >= s.from && mid < s.to).pop();
    const reg = offer || sight ? null : regularAt(mid);
    const seg = offer
      ? { price: offer.price, kind: 'offer' as const, estimate: false }
      : sight ? { price: sight.price, kind: 'seen' as const, estimate: false }
      : reg ? { price: reg.price, kind: 'regular' as const, estimate: reg.estimate } : null;
    if (!seg) continue;
    const last = out[out.length - 1];
    if (last && last.to === a && last.kind === seg.kind && last.estimate === seg.estimate && Math.abs(last.price - seg.price) < EPS) last.to = b;
    else out.push({ from: a, to: b, ...seg });
  }
  return out;
}

/**
 * How often it was on offer, and whether that is most of the time, read off the
 * line itself: the words beside a chart may not count what it does not show. A
 * price that changed inside an offer was counted as one more offer («7 φορές»
 * over four, 2026-12-31), and «Συνήθως 9,13 €» stood on a paper roll that has
 * been on offer almost every day since we began to watch it. «Most days» must
 * hold for the last three months and for the whole line: the chart opens on the
 * whole, and a spaghetti red for 95 of its 207 days said «τις περισσότερες».
 */
export function offerHabit(t: PriceTimeline, now: number): { times: number; mostly: boolean } {
  const times = payLine(t, domainFor(t, 'ALL', now)).filter((s, i, all) => s.kind === 'offer' && !(all[i - 1]?.kind === 'offer' && all[i - 1].to === s.from)).length;
  const mostlyIn = (range: RangeKey): boolean => {
    const d = domainFor(t, range, now);
    const onOffer = payLine(t, d).reduce((sum, s) => (s.kind === 'offer' ? sum + s.to - s.from : sum), 0);
    return d.t1 - d.t0 >= MIN_LOWEST_CLAIM_DAYS * DAY && onOffer > (d.t1 - d.t0) / 2;
  };
  return { times, mostly: mostlyIn('3M') && mostlyIn('ALL') };
}

/**
 * «Συνήθως X» only when the line shows X on most of the days we have a reading
 * of, for the last three months and for the whole of it. A regular price that
 * rose six weeks ago, or one the item is rarely sold at, is its «κανονική τιμή»:
 * «Συνήθως 1,65 €» stood over a bread that was 1,59 € from June to November
 * (persona test r10, Αλέξανδρος).
 */
export function isMostlyAt(t: PriceTimeline, price: number, now: number): boolean {
  return (['3M', 'ALL'] as const).every((range) => {
    const read = payLine(t, domainFor(t, range, now)).filter((s) => !s.estimate);
    const days = (list: PaySegment[]) => list.reduce((sum, s) => sum + (s.to - s.from), 0) / DAY;
    const at = days(read.filter((s) => Math.abs(s.price - price) < EPS));
    return at >= MIN_USUAL_DAYS && at > days(read) / 2;
  });
}

/** The segment's x span, at least `minPx` wide so a one-day offer stays visible. */
export function segmentX(s: PaySegment, x: (t: number) => number, minPx = 3): { x0: number; x1: number } {
  const x0 = x(s.from);
  return { x0, x1: Math.max(x(s.to), x0 + minPx) };
}

export type PayPick = { at: number; price: number; kind: 'promo' | 'shelf' | 'seen'; estimate: boolean };
/** What the finger at time `at` is on: the segment in force, else the nearest. */
export function pickPay(at: number, segs: PaySegment[]): PayPick | null {
  if (segs.length === 0) return null;
  let s = segs.find((g) => at >= g.from && at <= g.to);
  if (!s) s = segs.reduce((best, g) => (Math.min(Math.abs(g.from - at), Math.abs(g.to - at)) < Math.min(Math.abs(best.from - at), Math.abs(best.to - at)) ? g : best));
  return { at: Math.min(Math.max(at, s.from), s.to), price: s.price, kind: s.kind === 'offer' ? 'promo' : s.kind === 'seen' ? 'seen' : 'shelf', estimate: s.estimate };
}

/** The read-out's words for a pick; null = only the price and its day. */
export const pickLabel = (p: PayPick) =>
  p.kind === 'seen' ? null : p.kind === 'promo' ? 'Προσφορά' : p.estimate ? 'Κανονική τιμή, περίπου' : 'Κανονική τιμή';
/** The legend's name for the dots of PRICE_SEEN. */
/** The dashed line: the regular price in days we have no reading of. */
export const ESTIMATE_LEGEND = 'Κανονική τιμή, περίπου';
export const SEEN_LEGEND = 'Τιμή που είδαμε';

// ---- Touch (the dot chart before 12-03; kept for its tests) ----------------

export type Picked = { at: number; price: number; kind: 'shelf' | 'promo' };
/**
 * What the finger at time `at` is on. A promo dot wins when it is within
 * `promoSlopMs` (a finger width in time); otherwise the shelf price in force at
 * that moment; with no shelf covering it, the nearest promo.
 */
export function pickAt(at: number, shelf: Step[], promos: PromoMark[], promoSlopMs: number): Picked | null {
  let bestPromo: PromoMark | null = null;
  for (const p of promos) {
    if (!bestPromo || Math.abs(p.at - at) < Math.abs(bestPromo.at - at)) bestPromo = p;
  }
  if (bestPromo && Math.abs(bestPromo.at - at) <= promoSlopMs) {
    return { at: bestPromo.at, price: bestPromo.price, kind: 'promo' };
  }
  const step = shelf.find((s) => at >= s.from && at <= s.to);
  if (step) return { at, price: step.price, kind: 'shelf' };
  if (bestPromo) return { at: bestPromo.at, price: bestPromo.price, kind: 'promo' };
  return null;
}

// ---- Words ----------------------------------------------------------------

type PriceFmt = (n: number) => string;

export type Headline = {
  // Green pill, only when the price on screen is the lowest we have seen.
  pill: string | null;
  // One or two short sentences: what it usually costs, then how often it is
  // on offer (or how the regular price moved). Each part only when true.
  sentence: string | null;
};

/**
 * The lead of the price history, in the words a shopper would use (owner
 * 2026-11-22). Read top to bottom it answers: is today's price good, what does
 * it normally cost, does it often go on offer.
 * `shown` is the price on the page. A price for card members is not in the
 * history: «χαμηλότερη 0,79 €» stood on a page selling at 0,69 € (Lidl Plus), so
 * nothing is called the lowest when the page itself is lower.
 */
export function headlineFor(t: PriceTimeline, fmt: PriceFmt, now: number = Date.now(), shown?: number | null): Headline {
  const s = t.stats;
  const beaten = shown != null && s.lowest != null && shown < s.lowest.price - EPS;
  const lowest = beaten ? null : s.lowest;
  const longEnough = t.since != null && now - ms(t.since) >= MIN_LOWEST_CLAIM_DAYS * DAY;
  const pill = !beaten && s.currentIsLowest && t.since && longEnough ? `Η χαμηλότερη τιμή από τον ${formatMonthFrom(t.since, now)}` : null;

  const parts: string[] = [];
  const usual = s.shelfUsual ?? s.shelfNow;
  const { times, mostly } = offerHabit(t, now);
  if (usual != null) parts.push(`${!mostly && isMostlyAt(t, usual, now) ? 'Συνήθως' : 'Κανονική τιμή'} ${fmt(usual)}.`);

  // Each claim dates from ITS OWN first observation (lead review 2026-11-13:
  // an offer seen in April must not date a shelf move first read in November).
  const promoSince = t.promos[0]?.at;
  const shelfSince = t.shelf[0]?.from;
  const low = lowest && !pill && (usual == null || lowest.price < usual - EPS) ? lowest : null;
  const withLow = low ? `, με χαμηλότερη τιμή ${fmt(low.price)}` : '';
  const seenLow = low ? `Χαμηλότερη που έχουμε δει: ${fmt(low.price)} (${formatDay(low.at, now)}).` : null;
  if (mostly) {
    parts.push(`Τις περισσότερες μέρες είναι σε προσφορά${withLow}.`);
  } else if (times >= 2 && promoSince) {
    // «από τον Νοέμβριο, με χαμηλότερη 4,79 €» dated a price of August.
    const before = low != null && ms(low.at) < ms(promoSince) - DAY;
    parts.push(`Σε προσφορά ${times} φορές από τον ${formatMonthFrom(promoSince, now)}${before ? '' : withLow}.`);
    if (before && seenLow) parts.push(seenLow);
  } else if (s.shelfChangePct != null && Math.abs(s.shelfChangePct) >= 1 && shelfSince) {
    const up = s.shelfChangePct > 0;
    parts.push(`Η κανονική τιμή ${up ? 'ανέβηκε' : 'έπεσε'} ${Math.round(Math.abs(s.shelfChangePct))}% από τον ${formatMonthFrom(shelfSince, now)}.`);
  } else if (t.shelf.length > 0 && s.shelfChanges === 0 && shelfSince && now - ms(shelfSince) >= 14 * DAY) {
    parts.push(`Η κανονική τιμή δεν έχει αλλάξει από τον ${formatMonthFrom(shelfSince, now)}.`);
  } else if (seenLow && !s.currentIsLowest && (s.currentPrice == null || low!.price < s.currentPrice - EPS)) {
    parts.push(seenLow);
  }

  return { pill, sentence: parts.length ? parts.join(' ') : null };
}

export type Fact = { id: 'lowestNow' | 'change' | 'lowest' | 'shelfNow' | 'promos'; text: string; good?: boolean };

/**
 * At most three facts, each only when true. Priority (not spec order): the
 * green «lowest» pill, the shelf move, the lowest seen (skipped when the pill
 * already says it), the regular price, the promo count. (The app before the
 * lead sentence; kept for older screens and the tests that pin the rules.)
 */
export function factsFor(t: PriceTimeline, fmt: PriceFmt, now: number = Date.now()): Fact[] {
  const out: Fact[] = [];
  const s = t.stats;
  const since = t.since;
  if (s.currentIsLowest && since) {
    out.push({ id: 'lowestNow', good: true, text: `Η χαμηλότερη τιμή από ${formatMonthFrom(since, now)}` });
  }
  const shelfSince = t.shelf[0]?.from;
  if (s.shelfChangePct != null && Math.abs(s.shelfChangePct) >= 1 && shelfSince) {
    const up = s.shelfChangePct > 0;
    out.push({
      id: 'change',
      text: `Η κανονική τιμή ${up ? 'ανέβηκε' : 'έπεσε'} ${Math.round(Math.abs(s.shelfChangePct))}% από ${formatMonthFrom(shelfSince, now)}`,
    });
  }
  if (s.lowest && !s.currentIsLowest) {
    out.push({ id: 'lowest', text: `Χαμηλότερη που έχουμε δει: ${fmt(s.lowest.price)} (${formatDay(s.lowest.at, now)})` });
  }
  const normal = s.shelfUsual ?? s.shelfNow;
  if (normal != null) out.push({ id: 'shelfNow', text: `Κανονική τιμή: ${fmt(normal)}` });
  const promoSince = t.promos[0]?.at;
  if (s.promoCount >= 2 && promoSince) {
    out.push({ id: 'promos', text: `Σε προσφορά ${s.promoCount} φορές από ${formatMonthFrom(promoSince, now)}` });
  }
  return out.slice(0, 3);
}

export const thinLine = (t: PriceTimeline, now: number = Date.now()) =>
  t.since ? `Παρακολουθούμε αυτή την τιμή από τις ${formatDay(t.since, now)}.` : 'Μόλις άρχισε η παρακολούθηση αυτής της τιμής.';
export const UNRELIABLE_LINE = 'Δεν έχουμε ακόμα αξιόπιστο ιστορικό τιμής για αυτό το προϊόν.';
export const footnote = (t: PriceTimeline, now: number = Date.now()) =>
  t.since ? `Παρακολουθούμε την τιμή από τις ${formatDay(t.since, now)}.` : null;

/** One sentence for the screen reader: the words, not the picture. */
export function chartLabel(t: PriceTimeline, fmt: PriceFmt, now: number = Date.now(), shown?: number | null): string {
  const h = headlineFor(t, fmt, now, shown);
  return ['Ιστορικό τιμής.', h.pill ? `${h.pill}.` : '', h.sentence ?? '', footnote(t, now) ?? ''].filter(Boolean).join(' ');
}

// The nightly «Κάτω από το συνηθισμένο» / «Η χαμηλότερη τιμή» verdict is computed
// over the PRODUCT's history, which can mix pack sizes; the chart under it is
// this item's own. When the two disagree the page contradicted itself (persona
// test r3: Lidl olive oil 16,99 € «κάτω από τη συνηθισμένη τιμή» over a chart
// saying «Συνήθως 16,55 €»). The item's own history wins; without a reliable
// one the verdict stands.
export function verdictAgrees(
  verdict: 'lowest' | 'good' | null | undefined,
  price: number,
  t: PriceTimeline | null | undefined,
): boolean {
  if (!verdict) return false;
  if (!t || !t.reliable || t.quality !== 'ok') return true;
  const EPS = 0.005;
  if (verdict === 'good') return t.stats.shelfUsual == null || price < t.stats.shelfUsual - EPS;
  return t.stats.lowest == null || price <= t.stats.lowest.price + EPS;
}
