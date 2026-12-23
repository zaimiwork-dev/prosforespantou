import { describe, expect, it } from 'vitest';
import { athensTime, parseHeaderDates } from './athens-dates.mjs';

const days = (text: string, now: string) => {
  const p = parseHeaderDates(text, new Date(now));
  return p && [p.validFrom, p.validUntil];
};

describe('athensTime', () => {
  it('knows summer and winter time', () => {
    expect(athensTime(2026, 12, 14).toISOString()).toBe('2026-12-13T22:00:00.000Z');
    expect(athensTime(2026, 7, 6).toISOString()).toBe('2026-07-05T21:00:00.000Z');
    expect(athensTime('2027', '03', '28', 23, 59, 59).toISOString()).toBe('2027-03-28T20:59:59.000Z'); // the day the clocks change
  });
});

describe('parseHeaderDates', () => {
  it('reads the printed Greek day range', () => {
    expect(days('ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11', '2026-11-25')).toEqual(['2026-11-22T22:00:00.000Z', '2026-11-28T21:59:59.000Z']);
    expect(days('Από Δευτέρα 29/06 έως Σάββατο 11/07', '2026-07-01')).toEqual(['2026-06-28T21:00:00.000Z', '2026-07-11T20:59:59.000Z']);
  });

  it('rolls a range over the new year, from whichever side it is read', () => {
    const last = ['2026-12-13T22:00:00.000Z', '2027-01-02T21:59:59.000Z'];
    expect(days('14/12-02/01', '2026-12-10')).toEqual(last);
    expect(days('14/12-02/01', '2026-12-31')).toEqual(last);
    expect(days('14/12-02/01', '2027-01-02')).toEqual(last);
    expect(days('ΑΠΟ 28/12 ΕΩΣ 03/01', '2026-12-27')?.[1]).toBe('2027-01-03T21:59:59.000Z');
  });

  it('takes the year that is nearest: next January in December, last December in January', () => {
    expect(days('03/01-16/01', '2026-12-28')?.[0]).toBe('2027-01-02T22:00:00.000Z');
    expect(days('14/12-24/12', '2027-01-02')?.[1]).toBe('2026-12-24T21:59:59.000Z');
  });

  it('believes a printed year', () => {
    expect(days('από 23/11/26 έως 28/11/26', '2027-05-01')?.[0]).toBe('2026-11-22T22:00:00.000Z');
    expect(days('28/12 έως 03/01/2027', '2026-12-20')?.[0]).toBe('2026-12-27T22:00:00.000Z');
  });

  it('is null without two dates, or when they run backwards', () => {
    expect(parseHeaderDates('ΦΟΥΡΝΟΣ')).toBeNull();
    expect(parseHeaderDates('several')).toBeNull();
    expect(parseHeaderDates(null)).toBeNull();
    expect(days('από 28/11 έως 23/11', '2026-11-25')).toBeNull();
    expect(days('από 28/11 έως 23/10', '2026-11-25')).toBeNull(); // not an offer of eleven months
  });
});
