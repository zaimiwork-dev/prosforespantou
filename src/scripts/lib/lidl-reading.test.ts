import { describe, expect, it } from 'vitest';
import { allPrices, anyPrice, badgePeriod, offerNow, priceNow, shelfPriceNow, shopPeriods } from './lidl-reading.mjs';

const at = (s: string) => new Date(s);
const sec = (s: string) => Date.parse(s) / 1000;
const NOW = at('2026-12-24T01:08:00Z'); // 03:08 in Greece

// Greek midnight and the last second of a Greek day, in winter (+02:00).
const from = (day: string) => sec(`${day}T00:00:00+02:00`);
const until = (day: string) => sec(`${day}T23:59:59+02:00`);

type Price = { price: number; old?: number; from?: string; until?: string; text?: string };
const priced = ({ price, old, from: a, until: b, text }: Price) => ({
  price, ...(old ? { oldPrice: old } : {}),
  startDate: a ? `${a}T00:00:00+02:00` : '2026-12-08T17:42:00Z',
  endDate: b ? `${b}T23:59:59+02:00` : '2027-02-28T21:59:59Z',
  packaging: { text: '1 Kg' }, ...(text ? { discount: { discountText: text } } : {}),
});
type Plus = Price & { limit?: string };
const plusPriced = (x: Plus) => ({ ...priced({ ...x, old: undefined }), ...(x.limit ? { prefix: x.limit } : {}), discount: x.old ? { deletedPrice: x.old } : {} });
type Spec = { days?: [string | null, string | null]; badge?: string; now?: Price; next?: Price[]; top?: { price: number; oldPrice?: number }; more?: [string, string][]; plus?: Plus; plusNext?: Plus[] };
const product = ({ days, badge = 'TODAY_DATE_RANGE', now, next = [], top, more = [], plus, plusNext = [] }: Spec) => ({
  storeStartDate: days?.[0] ? from(days[0]) : undefined,
  storeEndDate: days?.[1] ? until(days[1]) : undefined,
  stockAvailability: days ? { badgeInfoV2: more.map(([a, b]) => ({ validFrom: from(a), validUntil: until(b), badges: [] })), badgeInfo: { badges: [{ type: `IN_STORE_${badge}`, text: 'μόνο στο κατάστημα …' }] } } : {},
  price: top ?? (now ? priced(now) : {}),
  regionsV2: { 310: { isDefault: true, regionPriceId: '1' } },
  regionsPrices: { 1: {
    ...(now ? { currentPrice: priced(now) } : {}), futurePrices: next.map((f) => ({ startDate: f.from, price: priced(f) })),
    ...(plus ? { currentLidlPlusPrice: { price: plusPriced(plus), lidlPlusText: 'με Lidl Plus' } } : {}),
    futureLidlPlusPrices: plusNext.map((f) => ({ startDate: f.from, price: { price: plusPriced(f), lidlPlusText: 'με Lidl Plus' } })),
  } },
});

describe('the offer Lidl has now', () => {
  it('runs from the first day to the last one, in Greek days', () => {
    const offer = offerNow(product({ days: ['2026-12-23', '2026-12-31'], now: { price: 2.39, old: 2.99, until: '2026-12-31' } }), NOW);
    expect(offer).toMatchObject({ price: 2.39, originalPrice: 2.99, offerType: 'strikethrough', size: '1kg' });
    expect(offer!.validFrom!.toISOString()).toBe('2026-12-22T22:00:00.000Z');
    expect(offer!.validUntil!.toISOString()).toBe('2026-12-31T21:59:59.000Z');
  });

  it('still runs when the badge says PAST: it only began before today (bananas, 12-24)', () => {
    const offer = offerNow(product({ days: ['2026-12-17', '2026-12-24'], badge: 'PAST_DATE_RANGE', now: { price: 1.19, until: '2026-12-24' } }), NOW);
    expect(offer).toMatchObject({ price: 1.19, originalPrice: null, offerType: 'mono' });
    expect(offer!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
  });

  it('has begun this morning although the badge still says FUTURE', () => {
    const p = product({ days: ['2026-12-28', '2026-12-31'], badge: 'FROM_FUTURE_DATE_RANGE', now: { price: 0.85, old: 1.05, until: '2026-12-31' } });
    expect(offerNow(p, at('2026-12-27T21:59:00Z'))).toBeNull(); // 23:59 the day before
    expect(offerNow(p, at('2026-12-27T22:20:00Z'))).toMatchObject({ price: 0.85, originalPrice: 1.05 });
  });

  it('is no offer before its days, old price or not, nor after them', () => {
    expect(offerNow(product({ days: ['2026-12-28', '2026-12-31'], now: { price: 0.85, old: 1.05 } }), NOW)).toBeNull();
    expect(offerNow(product({ days: ['2026-12-21', '2026-12-23'], now: { price: 2.49, until: '2026-12-24' } }), NOW)).toBeNull();
  });

  it('finds the running period among several (oranges: now, and again from 30.12.)', () => {
    const p = product({ days: ['2026-12-17', '2026-12-24'], more: [['2026-12-30', '2027-01-05'], ['2026-12-17', '2026-12-24']], now: { price: 0.79, old: 0.99, until: '2026-12-24' } });
    expect(offerNow(p, NOW)!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
    expect(offerNow(p, at('2026-12-26T10:00:00Z'))).toBeNull();
  });

  it('ends when its price ends, if the product stays longer in the shops (red onions)', () => {
    const p = product({ days: ['2026-12-21', '2027-01-05'], now: { price: 0.55, old: 0.79, until: '2026-12-24' }, next: [{ price: 0.59, old: 0.75, from: '2026-12-25', until: '2027-09-10' }] });
    expect(offerNow(p, NOW)).toMatchObject({ price: 0.55, originalPrice: 0.79 });
    expect(offerNow(p, NOW)!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
    // The next day, also when Lidl has not redrawn the product and the old price is still on top.
    const next = offerNow(p, at('2026-12-24T22:20:00Z'));
    expect(next).toMatchObject({ price: 0.59, originalPrice: 0.75 });
    expect(next!.validUntil!.toISOString()).toBe('2027-01-05T21:59:59.000Z');
  });

  it('is one offer when the same price is written again for next week (croissants)', () => {
    const p = product({ days: ['2026-12-17', '2027-01-05'], now: { price: 1.95, old: 2.6, until: '2026-12-29' }, next: [{ price: 1.95, old: 2.6, from: '2026-12-30', until: '2027-01-05' }] });
    expect(offerNow(p, NOW)!.validUntil!.toISOString()).toBe('2027-01-05T21:59:59.000Z');
  });

  it('has no price in the days between two offers (beetroot 25-29.12.)', () => {
    const p = product({ days: ['2026-12-17', '2027-01-05'], now: { price: 0.85, old: 1.09, until: '2026-12-24' }, next: [{ price: 0.85, old: 1.09, from: '2026-12-30', until: '2027-01-05' }] });
    expect(offerNow(p, NOW)!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
    expect(offerNow(p, at('2026-12-26T10:00:00Z'))).toBeNull();
  });

  it('gives no dates when Lidl gives none', () => {
    expect(offerNow(product({ now: { price: 3.99, old: 5.49 } }), NOW)).toMatchObject({ originalPrice: 5.49, validFrom: null, validUntil: null });
  });

  it('knows only the last day, or only the first', () => {
    const last = offerNow(product({ days: [null, '2026-12-24'], now: { price: 7.99, until: '2026-12-26' } }), NOW);
    expect(last).toMatchObject({ validFrom: null });
    expect(last!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
    const first = offerNow(product({ days: ['2026-12-23', null], now: { price: 7.99, until: '2027-01-02' } }), NOW);
    expect(first!.validUntil!.toISOString()).toBe('2027-01-02T21:59:59.000Z');
  });

  it('an ordinary product, or one without any price, is none', () => {
    expect(offerNow(product({ now: { price: 5.99 } }), NOW)).toBeNull();
    expect(offerNow(product({ days: ['2026-12-17', '2026-12-24'] }), NOW)).toBeNull();
  });

  it('a promotion text is enough («Μόνο για λίγο»)', () => {
    expect(offerNow(product({ now: { price: 5.99, text: 'Μόνο για λίγο' } }), NOW)).toMatchObject({ offerType: 'mono', validUntil: null });
  });
});

describe('a price only with the Lidl Plus app', () => {
  const potatoes = product({ days: ['2026-12-17', '2026-12-24'], plus: { price: 0.59, old: 0.88, until: '2026-12-24', limit: 'Έως 7 Kg' } });

  it('is an offer for members, with its limit and what the others pay', () => {
    const offer = offerNow(potatoes, NOW);
    expect(offer).toMatchObject({ price: 0.59, originalPrice: 0.88, offerType: 'member', note: 'Με Lidl Plus, έως 7 Kg', size: '1kg' });
    expect(offer!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
    expect(offerNow(product({ days: ['2026-12-17', '2026-12-24'], plus: { price: 1.99, old: 2.49 } }), NOW)).toMatchObject({ note: 'Με Lidl Plus' });
  });

  it('not before its days, and not when Lidl does not say what the others pay', () => {
    expect(offerNow(product({ days: ['2026-12-28', '2026-12-31'], plus: { price: 0.59, old: 0.88 } }), NOW)).toBeNull();
    expect(offerNow(product({ days: ['2026-12-17', '2026-12-24'], plus: { price: 0.59 } }), NOW)).toBeNull();
  });

  it('never replaces a price everyone pays', () => {
    const chops = product({ days: ['2026-12-21', '2026-12-24'], now: { price: 4.35, old: 5.49, until: '2026-12-24' }, plus: { price: 4.09, old: 5.49, until: '2026-12-24' } });
    expect(offerNow(chops, NOW)).toMatchObject({ price: 4.35, originalPrice: 5.49, offerType: 'strikethrough', note: null });
  });

  it('begins when next week\'s one does, also before Lidl redraws the product', () => {
    const oranges = product({ days: ['2026-12-17', '2027-01-05'], now: { price: 0.79, old: 0.99, until: '2026-12-29' }, plusNext: [{ price: 0.69, old: 0.99, from: '2026-12-30', until: '2027-01-05', limit: 'Έως 4 Kg' }] });
    expect(offerNow(oranges, NOW)).toMatchObject({ price: 0.79, note: null });
    expect(offerNow(oranges, at('2026-12-29T22:20:00Z'))).toMatchObject({ price: 0.69, originalPrice: 0.99, note: 'Με Lidl Plus, έως 4 Kg' });
  });

  it('leaves the ordinary price known: what the others pay', () => {
    expect(shelfPriceNow(potatoes, NOW)).toBe(0.88);
    expect(anyPrice(potatoes, NOW)).toMatchObject({ price: 0.59 });
    expect(anyPrice(product({ days: ['2026-12-28', '2026-12-31'], now: { price: 1.19, from: '2026-12-28' } }), NOW)).toMatchObject({ price: 1.19 });
    expect(anyPrice(product({}), NOW)).toBeNull();
  });
});

describe('every price Lidl has for a product', () => {
  it('today\'s and the coming ones, with its app too, each once', () => {
    const oranges = product({ days: ['2026-12-17', '2027-01-05'], now: { price: 0.79, old: 0.99 }, next: [{ price: 0.89, from: '2026-12-30' }, { price: 0.79, from: '2027-01-03' }], plusNext: [{ price: 0.69, old: 0.99, from: '2026-12-30' }] });
    expect(allPrices(oranges).sort()).toEqual([0.69, 0.79, 0.89]);
    expect(allPrices({ price: { price: 1.5 } })).toEqual([1.5]);
    expect(allPrices({ price: {} })).toEqual([]);
  });
});

describe('the price now', () => {
  it('is the top one when Lidl sends no dated prices', () => {
    const p = { price: { price: 1.5 } };
    expect(priceNow(p, NOW)).toEqual({ price: { price: 1.5 }, until: null });
    expect(priceNow({ price: {} }, NOW)).toBeNull();
  });

  it('is a shelf price only for a product without days in the shops', () => {
    expect(shelfPriceNow(product({ now: { price: 5.99 } }), NOW)).toBe(5.99);
    expect(shelfPriceNow(product({ now: { price: 3.99, old: 5.49 } }), NOW)).toBeNull();
    expect(shelfPriceNow(product({ days: ['2026-12-17', '2026-12-24'], badge: 'PAST_DATE_RANGE', now: { price: 1.19 } }), NOW)).toBeNull();
    expect(shelfPriceNow(product({ days: ['2026-12-28', '2026-12-31'], now: { price: 1.19 } }), NOW)).toBeNull();
  });
});

describe('the printed days, when the exact ones are missing', () => {
  const day = (d: Date | null) => d && d.toLocaleString('sv-SE', { timeZone: 'Europe/Athens' });
  const read = (text: string, now = NOW) => { const p = badgePeriod(text, now); return p && [day(p.from), day(p.until)]; };

  it('reads every way Lidl writes them', () => {
    expect(read('μόνο στο κατάστημα 23.12. - 31.12.')).toEqual(['2026-12-23 00:00:00', '2026-12-31 23:59:59']);
    expect(read('μόνο στο κατάστημα από 28.12.')).toEqual(['2026-12-28 00:00:00', null]);
    expect(read('μόνο στο κατάστημα έως 24.12.')).toEqual([null, '2026-12-24 23:59:59']);
    expect(read('μόνο στο κατάστημα στις 27.12.')).toEqual(['2026-12-27 00:00:00', '2026-12-27 23:59:59']);
    expect(read('μόνο στο κατάστημα')).toBeNull();
  });

  it('keeps the year right around New Year', () => {
    expect(read('από 30.12. - 05.01.')).toEqual(['2026-12-30 00:00:00', '2027-01-05 23:59:59']);
    expect(read('28.12. - 03.01.', at('2027-01-01T10:00:00Z'))).toEqual(['2026-12-28 00:00:00', '2027-01-03 23:59:59']);
    expect(read('από 07.01.', at('2026-12-31T10:00:00Z'))).toEqual(['2027-01-07 00:00:00', null]);
  });

  it('is only used then', () => {
    const p = { stockAvailability: { badgeInfo: { badges: [{ type: 'IN_STORE_PAST_DATE_RANGE', text: 'μόνο στο κατάστημα 17.12. - 24.12.' }] } }, price: { price: 1.19 } };
    expect(shopPeriods(p, NOW)).toHaveLength(1);
    expect(offerNow(p, NOW)!.validUntil!.toISOString()).toBe('2026-12-24T21:59:59.000Z');
  });
});
