import { describe, expect, it } from 'vitest';
import type { PriceTimeline } from '@/lib/api';
import {
  chartLabel,
  domainFor,
  formatDay,
  formatMonthFrom,
  headlineFor,
  viewKind,
  xOf,
  yScaleFor,
} from './price-timeline-model';

const NOW = new Date('2026-11-12T12:00:00Z').getTime();
const DAY = 86400000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const fmt = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

function tl(over: Partial<PriceTimeline> = {}, stats: Partial<PriceTimeline['stats']> = {}): PriceTimeline {
  return {
    since: iso(120),
    daysTracked: 120,
    shelf: [
      { from: iso(120), to: iso(60), price: 2 },
      { from: iso(60), to: iso(0), price: 2.2 },
    ],
    promos: [{ at: iso(20), until: null, price: 1.6, kind: 'mono', ongoing: false }],
    stats: {
      shelfNow: 2.2, shelfUsual: 2.2, shelfFirst: 2, shelfChangePct: 10, shelfChanges: 1, lowest: { price: 1.6, at: iso(20) },
      highest: { price: 2.2, at: iso(60) }, promoCount: 1, currentPrice: 1.6, currentIsLowest: false, suspect: false, ...stats,
    },
    quality: 'ok',
    reliable: true,
    ...over,
  };
}

describe('viewKind', () => {
  it('maps the four cases', () => {
    expect(viewKind(undefined)).toBe('none');
    expect(viewKind(tl({ quality: 'none' }))).toBe('none');
    expect(viewKind(tl({ quality: 'thin' }))).toBe('thin');
    expect(viewKind(tl({ reliable: false }))).toBe('unreliable');
    expect(viewKind(tl())).toBe('chart');
  });
});

describe('dates', () => {
  it('prints Greek short days and months, with the year only when it differs', () => {
    expect(formatDay(iso(0), NOW)).toBe('12 Νοε');
    expect(formatDay('2025-03-05T12:00:00Z', NOW)).toBe('5 Μαρ 2025');
    expect(formatMonthFrom('2026-10-03T12:00:00Z', NOW)).toBe('Οκτώβριο');
    expect(formatMonthFrom('2025-10-03T12:00:00Z', NOW)).toBe('Οκτώβριο 2025');
  });
});

describe('ranges', () => {
  it('starts at since for Όλα and never before since for a long range', () => {
    const t = tl({ since: iso(40) });
    expect(domainFor(t, 'ALL', NOW).t0).toBe(NOW - 40 * DAY);
    expect(domainFor(t, '6M', NOW).t0).toBe(NOW - 40 * DAY);
    expect(domainFor(t, '1M', NOW).t0).toBe(NOW - 30 * DAY);
  });
});

describe('scales', () => {
  it('gives 3 gridlines for a spread, 1 for a flat series', () => {
    const s = yScaleFor([2, 2.2, 1.6]);
    expect(s.ticks).toEqual([1.6, 1.9, 2.2]);
    expect(s.lo).toBeLessThan(1.6);
    expect(s.hi).toBeGreaterThan(2.2);
    expect(yScaleFor([3, 3]).ticks).toEqual([3]);
  });
  it('maps time to x', () => {
    const d = { t0: 0, t1: 100 };
    expect(xOf(50, d, 10, 200)).toBe(110);
  });
});

describe('chartLabel', () => {
  it('builds the screen-reader sentence from the lead sentence', () => {
    // 2,20 € on half of the days is not «συνήθως».
    expect(chartLabel(tl(), fmt, NOW)).toContain('Κανονική τιμή 2,20 €. Η κανονική τιμή ανέβηκε 10% από τον Ιούλιο.');
  });
});

describe('the lead dates and prices from the right record', () => {
  it('a move of the regular price from its first reading, not from an older offer', () => {
    // An offer seen 200 days ago; the regular price only read for the last 12.
    const t = tl({
      since: iso(200),
      shelf: [{ from: iso(12), to: iso(5), price: 4.84 }, { from: iso(5), to: iso(0), price: 5.07 }],
      promos: [{ at: iso(200), until: null, price: 4.21, kind: 'mono', ongoing: false }],
    }, { shelfChangePct: 4.8 });
    expect(headlineFor(t, fmt, NOW).sentence).toContain(`ανέβηκε 5% από τον ${formatMonthFrom(iso(12), NOW)}`);
    expect(headlineFor({ ...t, shelf: [] }, fmt, NOW).sentence).not.toContain('ανέβηκε');
  });
  it('the usual price, not the latest reading (owner 2026-11-22)', () => {
    expect(headlineFor(tl({}, { shelfNow: 9.3, shelfUsual: 5.86 }), fmt, NOW).sentence).toContain('Κανονική τιμή 5,86 €');
  });
});
