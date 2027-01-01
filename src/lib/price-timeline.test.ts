import { describe, it, expect } from 'vitest';
import { buildPriceTimeline, SUSPECT_JUMP_RATIO, type TimelineInput } from './price-timeline';
import fixtures from './__fixtures__/price-timeline.json';

const now = new Date('2026-11-11T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString();
const build = (i: Partial<TimelineInput>) =>
  buildPriceTimeline({ snapshots: [], offer: null, shelfFeedAliveAt: null, now, ...i });

describe('real exported cases (2026-11-11, full output)', () => {
  for (const f of fixtures as Array<{ label: string; now: string; input: TimelineInput; expected: unknown }>) {
    it(f.label, () => {
      // shelfUsual (2026-11-22) came after these cases were exported: every
      // other field must still match exactly; shelfUsual is checked on its own.
      const { stats, ...rest } = buildPriceTimeline({ ...f.input, now: new Date(f.now) });
      const { shelfUsual, ...otherStats } = stats;
      expect({ ...rest, stats: otherStats }).toEqual(f.expected);
      const hasShelf = f.input.snapshots.some((s) => s.kind === 'normal');
      if (hasShelf) expect(shelfUsual).toBeGreaterThan(0);
      else expect(shelfUsual).toBeNull();
    });
  }
});

describe('usual shelf price (owner 2026-11-22: «κανονική τιμή» = the price it usually has)', () => {
  it('keeps the long-held price when the shelf price was raised just before an offer', () => {
    const t = build({
      snapshots: [
        { price: 5.86, kind: 'normal', recordedAt: daysAgo(120) },
        { price: 9.3, kind: 'normal', recordedAt: daysAgo(21) },
      ],
    });
    expect(t.stats.shelfNow).toBe(9.3); // the chart still shows the real latest step
    expect(t.stats.shelfUsual).toBe(5.86); // the summary says what it usually costs
  });

  it('is null without shelf readings', () => {
    const t = build({ snapshots: [{ price: 1.5, kind: 'mono', recordedAt: daysAgo(3) }] });
    expect(t.stats.shelfUsual).toBeNull();
  });
});

describe('shelf steps', () => {
  it('come only from `normal` snapshots, sorted, each holding until the next', () => {
    const t = build({
      snapshots: [
        { price: 2.5, kind: 'normal', recordedAt: daysAgo(10) }, // out of order on purpose
        { price: 2.0, kind: 'normal', recordedAt: daysAgo(40) },
        { price: 1.5, kind: 'mono', recordedAt: daysAgo(20) }, // never a shelf step
      ],
    });
    expect(t.shelf).toEqual([
      { from: daysAgo(40), to: daysAgo(10), price: 2.0 },
      { from: daysAgo(10), to: daysAgo(10), price: 2.5 },
    ]);
  });

  it('holds the last step until the catalogue was last read when the feed is alive', () => {
    const t = build({
      snapshots: [{ price: 2, kind: 'normal', recordedAt: daysAgo(30) }],
      shelfFeedAliveAt: daysAgo(3),
    });
    expect(t.shelf).toEqual([{ from: daysAgo(30), to: daysAgo(3), price: 2 }]);
  });

  it('ends the last step at its own timestamp when the feed is dead or unknown', () => {
    const snapshots = [{ price: 2, kind: 'normal', recordedAt: daysAgo(30) }];
    expect(build({ snapshots, shelfFeedAliveAt: null }).shelf[0].to).toBe(daysAgo(30));
    // a feed whose last good run predates the snapshot proves nothing newer
    expect(build({ snapshots, shelfFeedAliveAt: daysAgo(40) }).shelf[0].to).toBe(daysAgo(30));
  });

  it('never stretches a step into the future', () => {
    const t = build({
      snapshots: [{ price: 2, kind: 'normal', recordedAt: daysAgo(3) }],
      shelfFeedAliveAt: new Date(now.getTime() + 86400000),
    });
    expect(t.shelf[0].to).toBe(now.toISOString());
  });

  it('merges consecutive equal prices into one step', () => {
    const t = build({
      snapshots: [
        { price: 2, kind: 'normal', recordedAt: daysAgo(30) },
        { price: 2, kind: 'normal', recordedAt: daysAgo(20) },
        { price: 3, kind: 'normal', recordedAt: daysAgo(10) },
      ],
    });
    expect(t.shelf).toEqual([
      { from: daysAgo(30), to: daysAgo(10), price: 2 },
      { from: daysAgo(10), to: daysAgo(10), price: 3 },
    ]);
  });

  it('ignores unusable rows (bad price, bad date)', () => {
    const t = build({
      snapshots: [
        { price: 0, kind: 'normal', recordedAt: daysAgo(5) },
        { price: Number.NaN, kind: 'mono', recordedAt: daysAgo(5) },
        { price: 2, kind: 'normal', recordedAt: 'not a date' },
      ],
    });
    expect(t.quality).toBe('none');
    expect(t.shelf).toEqual([]);
  });
});

describe('promos', () => {
  it('are every non-normal snapshot; a null kind is legacy; the end is unknown', () => {
    const t = build({
      snapshots: [
        { price: 1.0, kind: null, recordedAt: daysAgo(100) },
        { price: 1.1, kind: 'mono', recordedAt: daysAgo(50) },
        { price: 1.2, kind: 'strikethrough', recordedAt: daysAgo(20) },
        { price: 1.3, kind: 'something-new', recordedAt: daysAgo(10) },
      ],
    });
    expect(t.promos.map((p) => [p.kind, p.until, p.ongoing])).toEqual([
      ['legacy', null, false], // never extended to the next snapshot
      ['mono', null, false],
      ['strikethrough', null, false],
      ['legacy', null, false], // unknown kind = offer of unknown type
    ]);
  });

  it('uses lastSeenAt as the end when the row has one', () => {
    const t = build({ snapshots: [{ price: 1, kind: 'mono', recordedAt: daysAgo(20), lastSeenAt: daysAgo(14) }] });
    expect(t.promos[0].until).toBe(daysAgo(14));
  });

  it('ignores a lastSeenAt that precedes the row itself', () => {
    const t = build({ snapshots: [{ price: 1, kind: 'mono', recordedAt: daysAgo(20), lastSeenAt: daysAgo(30) }] });
    expect(t.promos[0].until).toBeNull();
  });

  it('marks the newest promo at the on-screen price ongoing, until now', () => {
    const t = build({
      snapshots: [
        { price: 1.5, kind: 'mono', recordedAt: daysAgo(60) },
        { price: 1.9, kind: 'mono', recordedAt: daysAgo(40) },
        { price: 1.5, kind: 'mono', recordedAt: daysAgo(5) },
      ],
      offer: { price: 1.5, firstSeenAt: daysAgo(5), active: true },
    });
    expect(t.promos.map((p) => p.ongoing)).toEqual([false, false, true]);
    expect(t.promos[2].until).toBe(now.toISOString());
    expect(t.promos[0].until).toBeNull();
  });

  it('synthesises an ongoing promo when no snapshot carries the offer price', () => {
    const t = build({
      snapshots: [{ price: 3, kind: 'normal', recordedAt: daysAgo(30) }],
      offer: { price: 3, firstSeenAt: daysAgo(4), active: true },
    });
    expect(t.promos).toEqual([{ at: daysAgo(4), until: now.toISOString(), price: 3, kind: 'legacy', ongoing: true }]);
    expect(t.stats.currentPrice).toBe(3);
  });

  it('draws nothing ongoing for an offer that is not active', () => {
    const t = build({
      snapshots: [{ price: 1.5, kind: 'mono', recordedAt: daysAgo(5) }],
      offer: { price: 1.5, firstSeenAt: daysAgo(5), active: false },
    });
    expect(t.promos[0].ongoing).toBe(false);
    expect(t.promos[0].until).toBeNull();
  });
});

describe('suspect jumps', () => {
  const jump = [
    { price: 10, kind: 'mono', recordedAt: daysAgo(80) }, // a promo on the old pack
    { price: 1, kind: 'normal', recordedAt: daysAgo(90) },
    { price: 5, kind: 'normal', recordedAt: daysAgo(70) }, // x5: a pack change
    { price: 4.5, kind: 'normal', recordedAt: daysAgo(30) },
  ];

  it('keeps the steps but flags suspect and withholds the % change', () => {
    const t = build({ snapshots: jump });
    expect(t.shelf.map((s) => s.price)).toEqual([1, 5, 4.5]);
    expect(t.stats.suspect).toBe(true);
    expect(t.stats.shelfChangePct).toBeNull();
    expect(t.stats.shelfChanges).toBe(2);
  });

  it('excludes everything before the last jump from lowest/highest (the old pack)', () => {
    const t = build({ snapshots: jump });
    expect(t.stats.lowest).toEqual({ price: 4.5, at: daysAgo(30) });
    expect(t.stats.highest?.price).toBe(5); // 10 (old-pack promo) and 1 (old shelf) are out
  });

  it('flags a fall by more than the ratio too, and not a move exactly at the ratio', () => {
    const down = build({
      snapshots: [{ price: 9, kind: 'normal', recordedAt: daysAgo(9) }, { price: 2.9, kind: 'normal', recordedAt: daysAgo(2) }],
    });
    expect(down.stats.suspect).toBe(true);
    const edge = build({
      snapshots: [{ price: 3, kind: 'normal', recordedAt: daysAgo(9) }, { price: 9, kind: 'normal', recordedAt: daysAgo(2) }],
    });
    expect(SUSPECT_JUMP_RATIO).toBe(3);
    expect(edge.stats.suspect).toBe(false);
  });
});

describe('stats', () => {
  it('shelfChangePct: from one settled regular price to another, one decimal', () => {
    const alive = daysAgo(1);
    const at = (price: number, days: number) => ({ price, kind: 'normal', recordedAt: daysAgo(days) });
    const two = build({ snapshots: [at(3.65, 90), at(3.05, 40)], shelfFeedAliveAt: alive });
    expect(two.stats.shelfChangePct).toBe(-16.4);
    expect(two.stats.shelfFirst).toBe(3.65);
    expect(two.stats.shelfNow).toBe(3.05);
    expect(build({ snapshots: [at(3, 5)], shelfFeedAliveAt: alive }).stats.shelfChangePct).toBeNull();
    // The new price is five days old: it may be an offer the catalogue calls regular.
    expect(build({ snapshots: [at(3.65, 90), at(3.05, 5)], shelfFeedAliveAt: alive }).stats.shelfChangePct).toBeNull();
    // It was a rise from the price of today's offer: that was an offer too.
    expect(build({
      snapshots: [at(1.72, 90), at(2.15, 40)], shelfFeedAliveAt: alive,
      offer: { price: 1.72, firstSeenAt: daysAgo(3), active: true },
    }).stats.shelfChangePct).toBeNull();
  });

  it('a price that keeps coming back is no rise: Barilla χωρίς γλουτένη, 2,79 € at every offer (12-22)', () => {
    const t = build({
      snapshots: [2.79, 3.72, 2.79, 3.72].map((price, i) => ({ price, kind: 'normal', recordedAt: daysAgo(160 - i * 40) })),
      shelfFeedAliveAt: daysAgo(1),
    });
    expect(t.stats.shelfChangePct).toBeNull();
    expect(t.stats.shelfChanges).toBe(3);
  });

  it('lowest/highest span every observation plus the current offer; ties give the earliest date', () => {
    const t = build({
      snapshots: [
        { price: 4, kind: 'normal', recordedAt: daysAgo(60) },
        { price: 2, kind: 'mono', recordedAt: daysAgo(40) },
        { price: 2, kind: 'mono', recordedAt: daysAgo(20) },
      ],
      offer: { price: 1.5, firstSeenAt: daysAgo(2), active: true },
    });
    expect(t.stats.lowest).toEqual({ price: 1.5, at: daysAgo(2) });
    expect(t.stats.highest).toEqual({ price: 4, at: daysAgo(60) });
    const tie = build({
      snapshots: [
        { price: 2, kind: 'mono', recordedAt: daysAgo(40) },
        { price: 2, kind: 'mono', recordedAt: daysAgo(20) },
        { price: 3, kind: 'mono', recordedAt: daysAgo(10) },
      ],
    });
    expect(tie.stats.lowest?.at).toBe(daysAgo(40));
  });

  it('currentIsLowest needs quality ok and a price range to be lowest in', () => {
    const flat = build({
      snapshots: [{ price: 2, kind: 'normal', recordedAt: daysAgo(30) }, { price: 2, kind: 'mono', recordedAt: daysAgo(5) }],
      offer: { price: 2, firstSeenAt: daysAgo(5), active: true },
    });
    expect(flat.stats.currentIsLowest).toBe(false); // a flat line is not a record low
    const thin = build({ offer: { price: 2, firstSeenAt: daysAgo(1), active: true } });
    expect(thin.quality).toBe('thin');
    expect(thin.stats.currentIsLowest).toBe(false);
    const low = build({
      snapshots: [{ price: 3, kind: 'normal', recordedAt: daysAgo(30) }],
      offer: { price: 2, firstSeenAt: daysAgo(1), active: true },
    });
    expect(low.stats.currentIsLowest).toBe(true);
  });

  it('currentPrice is the active offer, else the shelf price, else null', () => {
    const snapshots = [{ price: 3, kind: 'normal', recordedAt: daysAgo(30) }];
    expect(build({ snapshots, offer: { price: 2, firstSeenAt: daysAgo(1), active: true } }).stats.currentPrice).toBe(2);
    expect(build({ snapshots, offer: { price: 2, firstSeenAt: daysAgo(1), active: false } }).stats.currentPrice).toBe(3);
    expect(build({}).stats.currentPrice).toBeNull();
  });

  it('promoCount counts promos, including the synthesised one', () => {
    const t = build({ offer: { price: 2, firstSeenAt: daysAgo(1), active: true } });
    expect(t.stats.promoCount).toBe(1);
  });
});

describe('quality, since, daysTracked', () => {
  it('none / thin / ok', () => {
    const none = build({});
    expect(none).toMatchObject({ quality: 'none', since: null, daysTracked: 0, shelf: [], promos: [] });
    expect(none.stats.lowest).toBeNull();
    expect(build({ snapshots: [{ price: 1, kind: 'mono', recordedAt: daysAgo(3) }] }).quality).toBe('thin');
    expect(build({ snapshots: [1, 2].map((price, i) => ({ price, kind: 'mono', recordedAt: daysAgo(3 - i) })) }).quality).toBe('ok');
  });

  it('since is the first observation of any kind; daysTracked counts whole days to now', () => {
    const t = build({
      snapshots: [{ price: 1, kind: 'mono', recordedAt: daysAgo(20.5) }, { price: 2, kind: 'normal', recordedAt: daysAgo(100) }],
    });
    expect(t.since).toBe(daysAgo(100));
    expect(t.daysTracked).toBe(100);
  });

  it('accepts Date objects and a clock-skewed future snapshot (clamped to now)', () => {
    const t = build({ snapshots: [{ price: 1, kind: 'mono', recordedAt: new Date(now.getTime() + 5 * 86400000) }] });
    expect(t.promos[0].at).toBe(now.toISOString());
  });
});

describe('reliable', () => {
  const shelfAndOffer = (shelfPrice: number, offerPrice: number, mixedSkus = false) =>
    build({
      snapshots: [
        { price: shelfPrice, kind: 'normal', recordedAt: daysAgo(60) },
        { price: offerPrice, kind: 'mono', recordedAt: daysAgo(5) },
      ],
      offer: { price: offerPrice, firstSeenAt: daysAgo(5), active: true },
      mixedSkus,
    });

  it('is true for an ordinary offer under its shelf price', () => {
    const t = shelfAndOffer(4.29, 1.72);
    expect(t.reliable).toBe(true);
    expect(t.stats.currentIsLowest).toBe(true);
  });

  it('is false when several SKUs of the chain share the product: no «lowest» claim', () => {
    const t = shelfAndOffer(4.29, 1.72, true);
    expect(t.reliable).toBe(false);
    expect(t.stats.currentIsLowest).toBe(false);
  });

  it('is false when the shelf price is more than 3x away from the price on screen', () => {
    expect(shelfAndOffer(20.31, 6.59).reliable).toBe(false);
    expect(shelfAndOffer(2, 6.59).reliable).toBe(false);
  });

  it('is false after a suspect shelf jump', () => {
    const t = build({
      snapshots: [
        { price: 1.2, kind: 'normal', recordedAt: daysAgo(90) },
        { price: 12, kind: 'normal', recordedAt: daysAgo(30) },
      ],
    });
    expect(t.stats.suspect).toBe(true);
    expect(t.reliable).toBe(false);
  });
});

describe('foreign points', () => {
  it('drops a promo more than 3x away from the shelf price of its day', () => {
    const t = build({
      snapshots: [
        { price: 9.95, kind: 'normal', recordedAt: daysAgo(120) },
        { price: 2.99, kind: null, recordedAt: daysAgo(100) }, // another product, filed here before a re-mapping
        { price: 7.49, kind: 'strikethrough', recordedAt: daysAgo(3) },
      ],
      offer: { price: 7.49, firstSeenAt: daysAgo(3), active: true },
    });
    expect(t.promos.map((p) => p.price)).toEqual([7.49]);
    expect(t.stats.lowest?.price).toBe(7.49);
  });

  it('keeps a genuine deep discount (−60 % is 2.5x, inside the band)', () => {
    const t = build({
      snapshots: [
        { price: 4.29, kind: 'normal', recordedAt: daysAgo(120) },
        { price: 1.72, kind: 'strikethrough', recordedAt: daysAgo(3) },
      ],
      offer: { price: 1.72, firstSeenAt: daysAgo(3), active: true },
    });
    expect(t.promos).toHaveLength(1);
  });

  it('uses the price on screen as the reference when there is no shelf price', () => {
    const t = build({
      snapshots: [
        { price: 0.5, kind: 'mono', recordedAt: daysAgo(50) },
        { price: 2.1, kind: 'mono', recordedAt: daysAgo(20) },
      ],
      offer: { price: 2, firstSeenAt: daysAgo(2), active: true },
    });
    expect(t.promos.map((p) => p.price)).toEqual([2.1, 2]);
  });
});

describe('a price seen, offer or regular unknown (owner 2026-12-30: show what was paid that day)', () => {
  const seen = (price: number, at: number, last?: number) => ({ price, kind: 'seen', recordedAt: daysAgo(at), lastSeenAt: last == null ? null : daysAgo(last) });

  it('is neither an offer nor a regular price, but it counts for the lowest', () => {
    const t = build({ snapshots: [seen(0.99, 60)], offer: { price: 1.2, firstSeenAt: daysAgo(3), active: true } });
    expect(t.seen).toEqual([{ from: daysAgo(60), to: daysAgo(59), price: 0.99 }]);
    expect(t.shelf).toEqual([]);
    expect(t.stats).toMatchObject({ promoCount: 1, shelfUsual: null, shelfNow: null, currentIsLowest: false, lowest: { price: 0.99, at: daysAgo(60) } });
  });

  it('held between two readings close together; far apart only the two days are known', () => {
    expect(build({ snapshots: [seen(2, 40, 33)] }).seen).toEqual([{ from: daysAgo(40), to: daysAgo(33), price: 2 }]);
    expect(build({ snapshots: [seen(2, 60, 10)] }).seen).toEqual([
      { from: daysAgo(60), to: daysAgo(59), price: 2 }, { from: daysAgo(10), to: daysAgo(9), price: 2 }]);
  });

  it('gives way to the offer that says the same', () => {
    const offer = { price: 2, kind: 'mono', recordedAt: daysAgo(30), lastSeenAt: daysAgo(25) };
    expect(build({ snapshots: [seen(2, 34), offer] }).seen).toBeUndefined();
    expect(build({ snapshots: [seen(2, 50), offer] }).seen).toHaveLength(1);
    expect(build({ snapshots: [seen(2.5, 28), offer] }).seen).toHaveLength(1);
  });

  it('ends a regular price that it contradicts, and is dropped when it is another product', () => {
    const t = build({ snapshots: [{ price: 4, kind: 'normal', recordedAt: daysAgo(90) }, seen(4.5, 40)], shelfFeedAliveAt: daysAgo(0) });
    expect(t.shelf).toEqual([{ from: daysAgo(90), to: daysAgo(40), price: 4 }]);
    expect(build({ snapshots: [{ price: 4, kind: 'normal', recordedAt: daysAgo(90) }, seen(4, 40)], shelfFeedAliveAt: daysAgo(0) }).shelf[0].to).toBe(daysAgo(0));
    expect(build({ snapshots: [{ price: 4, kind: 'normal', recordedAt: daysAgo(90) }, seen(1, 40)] }).seen).toBeUndefined();
  });
});

describe('offers called offers, where the store mixes them up (persona test r11, 2027-01-01)', () => {
  const at = new Date('2027-01-01T12:00:00Z');
  const row = (date: string, kind: string, price: number, seen?: string) => ({ price, kind, recordedAt: `2026-${date}T20:00:00Z`, lastSeenAt: seen ? `2026-${seen}T20:00:00Z` : null });
  const line = (snapshots: TimelineInput['snapshots'], price: number | null) =>
    buildPriceTimeline({ snapshots, offer: price ? { price, firstSeenAt: '2026-12-15T20:00:00Z', active: true } : null, shelfFeedAliveAt: at, now: at });

  it('chicken «+20% δωρεάν»: 12,30 € is its price, 9,85 € its offer', () => {
    const t = line([
      row('06-17', 'normal', 9.85), row('06-25', 'mono', 12.3), row('07-11', 'normal', 12.3), row('07-15', 'mono', 9.85), row('07-22', 'mono', 12.3),
      row('08-05', 'mono', 9.85), row('08-20', 'mono', 12.3), row('10-01', 'mono', 9.85), row('10-04', 'normal', 9.85), row('10-18', 'normal', 12.3),
      row('12-15', 'mono', 9.85, '12-31'),
    ], 9.85);
    expect(t.shelf.map((s) => s.price)).toEqual([12.3]);
    expect(t.promos.map((p) => [p.at.slice(5, 10), p.price])).toEqual([['06-17', 9.85], ['07-15', 9.85], ['08-05', 9.85], ['10-01', 9.85], ['12-15', 9.85]]);
    expect(t.promos[3].until?.slice(5, 10)).toBe('10-18'); // both lists read the one offer
  });
  it('a lower price the store never called an offer stays the regular price of those days', () => {
    const t = line([row('07-01', 'normal', 5), row('08-01', 'normal', 4), row('08-20', 'normal', 5)], null);
    expect(t.shelf.map((s) => s.price)).toEqual([5, 4, 5]);
    expect(t.promos).toEqual([]);
  });
  it('a lower price that stayed is a new regular price, offer or not', () => {
    const t = line([row('06-01', 'normal', 5), row('07-01', 'mono', 4), row('08-01', 'normal', 4), row('10-20', 'normal', 5)], null);
    expect(t.shelf.map((s) => s.price)).toEqual([5, 4, 5]);
    expect(t.promos).toHaveLength(1);
  });
  it('an offer at the later, lower regular price was an offer then', () => {
    const t = line([row('07-01', 'normal', 5), row('08-01', 'mono', 4), row('08-20', 'normal', 4)], null);
    expect(t.promos.map((p) => p.price)).toEqual([4]);
  });
});

describe('the regular price beside the one the store crosses out (persona test r11)', () => {
  const at = new Date('2027-01-01T12:00:00Z');
  const usual = (before: number, now: number, struck: number | null) => buildPriceTimeline({
    snapshots: [{ price: before, kind: 'normal', recordedAt: '2026-11-01T00:00:00Z' }, { price: now, kind: 'normal', recordedAt: '2026-12-22T00:00:00Z' }],
    offer: { price: 4.27, firstSeenAt: '2026-12-22T00:00:00Z', active: true, struck }, shelfFeedAliveAt: at, now: at,
  }).stats.shelfUsual;
  it('is that one when the price was lowered, and the longer-held one when it was raised', () => {
    expect(usual(12.49, 11.45, 11.45)).toBe(11.45);
    expect(usual(12.49, 11.45, null)).toBe(12.49);
    expect(usual(5.46, 9.98, 9.98)).toBe(5.46);
  });
});
