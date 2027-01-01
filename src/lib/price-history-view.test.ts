import { describe, expect, it } from 'vitest';
import type { PriceTimeline } from './price-timeline';
import { headlineFor, offerBands, usualLineFor, visiblePromos, domainFor, thinLine, viewKind, shelfPath, payLine, pickPay, pickLabel, verdictAgrees } from './price-history-view';

const NOW = new Date('2026-11-22T12:00:00Z').getTime();
const DAY = 86400000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const fmt = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

function tl(over: Partial<PriceTimeline> = {}, stats: Partial<PriceTimeline['stats']> = {}): PriceTimeline {
  return {
    since: iso(80),
    daysTracked: 80,
    shelf: [
      { from: iso(80), to: iso(40), price: 2.57 },
      { from: iso(40), to: iso(0), price: 2.57 },
    ],
    promos: [
      { at: iso(70), until: iso(60), price: 1.53, kind: 'mono', ongoing: false },
      { at: iso(30), until: null, price: 1.93, kind: 'mono', ongoing: false },
      { at: iso(5), until: iso(0), price: 1.93, kind: 'mono', ongoing: true },
    ],
    stats: {
      shelfNow: 2.57, shelfUsual: 2.57, shelfFirst: 2.57, shelfChangePct: null, shelfChanges: 0,
      lowest: { price: 1.53, at: iso(70) }, highest: { price: 2.57, at: iso(80) },
      promoCount: 3, currentPrice: 1.93, currentIsLowest: false, suspect: false, ...stats,
    },
    quality: 'ok',
    reliable: true,
    ...over,
  };
}

describe('headlineFor — the lead sentence', () => {
  it('says what it usually costs, how often it is on offer, and the lowest', () => {
    expect(headlineFor(tl(), fmt, NOW)).toEqual({
      pill: null,
      sentence: 'Συνήθως 2,57 €. Σε προσφορά 3 φορές από τον Σεπτέμβριο, με χαμηλότερη τιμή 1,53 €.',
    });
  });

  it('puts «lowest» in the pill and does not repeat it', () => {
    const h = headlineFor(tl({}, { currentIsLowest: true, currentPrice: 1.53 }), fmt, NOW);
    expect(h.pill).toBe('Η χαμηλότερη τιμή από τον Σεπτέμβριο');
    expect(h.sentence).toBe('Συνήθως 2,57 €. Σε προσφορά 3 φορές από τον Σεπτέμβριο.');
  });

  it('with fewer than two offers, says how the regular price moved', () => {
    const h = headlineFor(tl({ promos: [] }, { promoCount: 0, shelfChangePct: -12.4, shelfChanges: 1 }), fmt, NOW);
    expect(h.sentence).toBe('Συνήθως 2,57 €. Η κανονική τιμή έπεσε 12% από τον Σεπτέμβριο.');
  });

  it('says a steady price is steady, but only after two weeks of watching', () => {
    const steady = tl({ promos: [], shelf: [{ from: iso(30), to: iso(0), price: 2.57 }] }, { promoCount: 0, lowest: null });
    expect(headlineFor(steady, fmt, NOW).sentence).toBe('Συνήθως 2,57 €. Η κανονική τιμή δεν έχει αλλάξει από τον Οκτώβριο.');
    const fresh = tl({ promos: [], shelf: [{ from: iso(5), to: iso(0), price: 2.57 }] }, { promoCount: 0, lowest: null });
    expect(headlineFor(fresh, fmt, NOW).sentence).toBe('Κανονική τιμή 2,57 €.');
  });

  it('names the lowest only when it is lower than today', () => {
    const only = (price: number) => headlineFor(tl({ shelf: [], promos: [] }, { shelfUsual: null, shelfNow: null, promoCount: 1, currentPrice: 3.35, lowest: { price, at: iso(70) } }), fmt, NOW).sentence;
    expect(only(3.35)).toBeNull();
    expect(only(2.99)).toBe('Χαμηλότερη που έχουμε δει: 2,99 € (13 Σεπ).');
  });

  it('a price that moves inside an offer is still one offer (Lurpak, 2026-12-31)', () => {
    const promo = (from: number, to: number, price: number, ongoing = false) => ({ at: iso(from), until: iso(to), price, kind: 'mono' as const, ongoing });
    const t = tl({ shelf: [{ from: iso(80), to: iso(0), price: 9.17 }], promos: [promo(26, 25, 4.99), promo(14, 5, 5.44), promo(4, 2, 6.99), promo(1, 0, 5.38, true)] }, { shelfUsual: 9.17, promoCount: 4, lowest: { price: 4.99, at: iso(26) } });
    expect(headlineFor(t, fmt, NOW).sentence).toBe('Συνήθως 9,17 €. Σε προσφορά 2 φορές από τον Οκτώβριο, με χαμηλότερη τιμή 4,99 €.');
    expect(payLine(t, { t0: NOW - 14 * DAY, t1: NOW }).map((s) => s.kind)).toEqual(['offer', 'offer', 'offer']);
  });

  it('an item that is almost always on offer does not «usually» cost its regular price (Zewa, 2026-12-31)', () => {
    const t = tl({
      since: iso(38), shelf: [{ from: iso(38), to: iso(0), price: 9.13 }],
      promos: [{ at: iso(38), until: iso(18), price: 3.99, kind: 'strikethrough', ongoing: false }, { at: iso(17), until: iso(0), price: 3.83, kind: 'strikethrough', ongoing: true }],
    }, { shelfUsual: 9.13, shelfNow: 9.13, promoCount: 2, currentPrice: 3.83, currentIsLowest: false, lowest: { price: 3.83, at: iso(17) } });
    expect(headlineFor(t, fmt, NOW).sentence).toBe('Κανονική τιμή 9,13 €. Τις περισσότερες μέρες είναι σε προσφορά, με χαμηλότερη τιμή 3,83 €.');
  });

  it('«most days» holds for the whole line, not only for the last three months (Barilla, 2026-12-31)', () => {
    const promo = (from: number, to: number) => ({ at: iso(from), until: iso(to), price: 0.95, kind: 'mono' as const, ongoing: false });
    const t = tl({ since: iso(207), shelf: [{ from: iso(207), to: iso(0), price: 1.35 }], promos: [promo(200, 190), promo(74, 59), promo(47, 27), promo(16, 1)] },
      { shelfUsual: 1.35, shelfNow: 1.35, promoCount: 4, currentPrice: 1.35, currentIsLowest: false, lowest: { price: 0.95, at: iso(200) } });
    expect(headlineFor(t, fmt, NOW).sentence).toMatch(/^Κανονική τιμή 1,35 €\. Σε προσφορά 4 φορές από τον /);
  });

  it('does not call the regular price the lowest one', () => {
    expect(headlineFor(tl({}, { lowest: { price: 2.57, at: iso(80) } }), fmt, NOW).sentence).toBe('Συνήθως 2,57 €. Σε προσφορά 3 φορές από τον Σεπτέμβριο.');
  });

  it('uses the year when the month is from last year', () => {
    const old = tl({ since: '2025-10-03T12:00:00Z', promos: [{ at: '2025-10-03T12:00:00Z', until: null, price: 1.5, kind: 'mono', ongoing: false }, { at: iso(3), until: null, price: 1.9, kind: 'mono', ongoing: false }] });
    expect(headlineFor(old, fmt, NOW).sentence).toContain('από τον Οκτώβριο 2025');
  });

  it('falls back to the latest shelf step when the usual price is unknown', () => {
    expect(headlineFor(tl({}, { shelfUsual: null }), fmt, NOW).sentence).toMatch(/^Συνήθως 2,57 €\./);
  });

  it('a new regular price is the regular one, not what it «usually» costs (ΚΑΤΣΕΛΗΣ, r10)', () => {
    const t = tl({ since: iso(160), promos: [], shelf: [{ from: iso(160), to: iso(40), price: 1.59 }, { from: iso(40), to: iso(0), price: 1.63 }] }, { shelfUsual: 1.63, shelfNow: 1.63, promoCount: 0, lowest: null });
    expect(headlineFor(t, fmt, NOW).sentence).toMatch(/^Κανονική τιμή 1,63 €\./);
  });

  it("does not date an older lowest price with the offers' month (Lidl μπριζόλες, r10)", () => {
    const t = tl({ since: iso(100) }, { lowest: { price: 1.2, at: iso(95) } });
    expect(headlineFor(t, fmt, NOW).sentence).toBe('Συνήθως 2,57 €. Σε προσφορά 3 φορές από τον Σεπτέμβριο. Χαμηλότερη που έχουμε δει: 1,20 € (19 Αυγ).');
  });

  it("calls nothing the lowest on a page that sells lower with the store's card (r10)", () => {
    expect(headlineFor(tl(), fmt, NOW, 1.29).sentence).toBe('Συνήθως 2,57 €. Σε προσφορά 3 φορές από τον Σεπτέμβριο.');
    expect(headlineFor(tl({}, { currentIsLowest: true, currentPrice: 1.53 }), fmt, NOW, 1.29).pill).toBeNull();
  });
});

describe('offerBands — shade only what the data knows', () => {
  it('shades closed and running offers, never an offer with an unknown end', () => {
    const d = domainFor(tl(), 'ALL', NOW);
    const bands = offerBands(visiblePromos(tl(), d));
    expect(bands).toEqual([
      { from: NOW - 70 * DAY, to: NOW - 60 * DAY },
      { from: NOW - 5 * DAY, to: NOW },
    ]);
  });
});

describe('usualLineFor', () => {
  it('draws the usual price when the shelf moved around it', () => {
    const t = tl({ shelf: [{ from: iso(80), to: iso(40), price: 2.2 }, { from: iso(40), to: iso(0), price: 2.57 }] }, { shelfNow: 2.57, shelfUsual: 2.2 });
    expect(usualLineFor(t)).toBe(2.2);
  });

  it('skips it when one flat step already says it', () => {
    expect(usualLineFor(tl({ shelf: [{ from: iso(80), to: iso(0), price: 2.57 }] }))).toBeNull();
    expect(usualLineFor(tl({}, { shelfUsual: null }))).toBeNull();
  });
});

describe('a few days of data is not a history', () => {
  it('shows the «tracking since» line, not a chart, under a week', () => {
    expect(viewKind(tl({ since: iso(0.4) }), NOW)).toBe('thin');
    expect(viewKind(tl({ since: iso(8) }), NOW)).toBe('chart');
    expect(viewKind(tl({ since: iso(0.4), reliable: false }), NOW)).toBe('unreliable');
  });

  it('does not claim «lowest since …» on less than four weeks', () => {
    const recent = tl({ since: iso(10) }, { currentIsLowest: true, currentPrice: 1.53 });
    expect(headlineFor(recent, fmt, NOW).pill).toBeNull();
  });
});

describe('shelfPath', () => {
  it('widens a step read for seconds so it stays visible', () => {
    const d = shelfPath([{ from: 100, to: 100, price: 2 }], (t) => t, () => 50, 4);
    expect(d).toBe('M 100.0 50.0 L 104.0 50.0');
  });
});

describe('thinLine', () => {
  it('names the day tracking started', () => {
    expect(thinLine(tl({ since: iso(3) }), NOW)).toBe('Παρακολουθούμε αυτή την τιμή από τις 19 Νοε.');
  });
});

describe('payLine — the price you would pay, day by day (owner 2026-12-03)', () => {
  const days = (segs: ReturnType<typeof payLine>) =>
    segs.map((s) => [Math.round((NOW - s.from) / DAY), Math.round((NOW - s.to) / DAY), s.price, s.kind, s.estimate]);
  const all = { t0: NOW - 80 * DAY, t1: NOW };

  it('regular price, then each offer for its known span, its assumed span, and today', () => {
    expect(days(payLine(tl(), all))).toEqual([
      [80, 70, 2.57, 'regular', false],
      [70, 60, 1.53, 'offer', false], // known end
      [60, 30, 2.57, 'regular', false],
      [30, 20, 1.93, 'offer', false], // end unknown: ASSUMED_OFFER_DAYS
      [20, 5, 2.57, 'regular', false],
      [5, 0, 1.93, 'offer', false], // the offer on screen
    ]);
  });

  it('a running offer reaches «Σήμερα» on an answer kept for hours (Ρούλα, 2026-12-31)', () => {
    const kept = tl({ promos: [{ at: iso(5), until: iso(0.4), price: 1.18, kind: 'mono', ongoing: true }], shelf: [{ from: iso(80), to: iso(0.4), price: 1.7 }] });
    const line = payLine(kept, all);
    expect(line[line.length - 1]).toMatchObject({ to: NOW, price: 1.18, kind: 'offer' });
  });

  it('before the first regular-price reading the usual price stands in, marked as an estimate', () => {
    const t = tl({
      since: iso(60),
      shelf: [{ from: iso(10), to: iso(0), price: 5.32 }],
      promos: [{ at: iso(50), until: null, price: 3.15, kind: 'legacy', ongoing: false }],
    }, { shelfUsual: 5.32, shelfNow: 5.32 });
    expect(days(payLine(t, { t0: NOW - 60 * DAY, t1: NOW }))).toEqual([
      [60, 50, 5.32, 'regular', true],
      [50, 40, 3.15, 'offer', false],
      [40, 10, 5.32, 'regular', true],
      [10, 0, 5.32, 'regular', false],
    ]);
  });

  it('an assumed offer ends at the next sighting or the next regular-price reading', () => {
    const t = tl({
      since: iso(30),
      shelf: [{ from: iso(24), to: iso(0), price: 3 }],
      promos: [
        { at: iso(30), until: null, price: 2, kind: 'mono', ongoing: false },
        { at: iso(20), until: null, price: 2.2, kind: 'mono', ongoing: false },
        { at: iso(17), until: iso(15), price: 2.4, kind: 'mono', ongoing: false },
      ],
    }, { shelfUsual: 3 });
    expect(days(payLine(t, { t0: NOW - 30 * DAY, t1: NOW }))).toEqual([
      [30, 24, 2, 'offer', false], // cut by the shelf reading 24 days ago
      [24, 20, 3, 'regular', false],
      [20, 17, 2.2, 'offer', false], // cut by the next sighting
      [17, 15, 2.4, 'offer', false],
      [15, 0, 3, 'regular', false],
    ]);
  });

  it('after the regular-price feed stops, the last price carries on as an estimate', () => {
    const t = tl({ since: iso(20), shelf: [{ from: iso(20), to: iso(8), price: 4 }], promos: [] }, { shelfUsual: 3.5 });
    expect(days(payLine(t, { t0: NOW - 20 * DAY, t1: NOW }))).toEqual([
      [20, 8, 4, 'regular', false],
      [8, 0, 4, 'regular', true],
    ]);
  });

  it('a price seen on a day stands there with its date, without a name; the unknown days stay empty', () => {
    const t = tl({ since: iso(60), shelf: [], promos: [{ at: iso(5), until: iso(0), price: 1.2, kind: 'mono', ongoing: true }], seen: [{ from: iso(60), to: iso(59), price: 0.99 }] }, { shelfUsual: null, shelfNow: null });
    const segs = payLine(t, { t0: NOW - 60 * DAY, t1: NOW });
    expect(days(segs)).toEqual([[60, 59, 0.99, 'seen', false], [5, 0, 1.2, 'offer', false]]);
    const pick = pickPay(NOW - 58 * DAY, segs)!;
    expect([pick.price, pick.kind, pickLabel(pick)]).toEqual([0.99, 'seen', null]);
  });

  it('a price seen ends an offer of unknown length, and lies over the regular line', () => {
    const t = tl({ since: iso(30), shelf: [{ from: iso(30), to: iso(0), price: 3 }], promos: [{ at: iso(20), until: null, price: 2, kind: 'mono', ongoing: false }], seen: [{ from: iso(16), to: iso(14), price: 2.6 }] });
    expect(days(payLine(t, { t0: NOW - 30 * DAY, t1: NOW }))).toEqual([
      [30, 20, 3, 'regular', false], [20, 16, 2, 'offer', false], [16, 14, 2.6, 'seen', false], [14, 0, 3, 'regular', false]]);
  });

  it('touch: the segment under the finger, in words', () => {
    const segs = payLine(tl(), all);
    const p = pickPay(NOW - 65 * DAY, segs)!;
    expect([p.price, pickLabel(p)]).toEqual([1.53, 'Προσφορά']);
    expect(pickLabel(pickPay(NOW - 45 * DAY, segs)!)).toBe('Κανονική τιμή');
  });
});

describe('verdictAgrees (persona test r3)', () => {
  const t = (shelfUsual: number | null, lowest: number | null, reliable = true) =>
    ({ reliable, quality: 'ok', stats: { shelfUsual, lowest: lowest == null ? null : { price: lowest, at: '2026-11-01T00:00:00Z' } } }) as never;
  it('hides «below usual» when the item usually costs less', () => {
    expect(verdictAgrees('good', 16.99, t(16.55, 16.55))).toBe(false);
    expect(verdictAgrees('good', 14.99, t(16.55, 14.99))).toBe(true);
  });
  it('hides «lowest» when the item was cheaper before', () => {
    expect(verdictAgrees('lowest', 3.2, t(3.9, 2.99))).toBe(false);
    expect(verdictAgrees('lowest', 2.99, t(3.9, 2.99))).toBe(true);
  });
  it('keeps the verdict without a reliable history', () => {
    expect(verdictAgrees('good', 16.99, t(16.55, 16.55, false))).toBe(true);
    expect(verdictAgrees('good', 16.99, null)).toBe(true);
    expect(verdictAgrees(null, 1, null)).toBe(false);
  });
});
