import { describe, expect, it } from 'vitest';
import { classifyOffer, parseBadgeDates } from './lidl-eshop.mjs';
import { formatShortDate } from '../../lib/expiry-label.js';

const days = (text, now) => {
  const { validFrom, validUntil } = parseBadgeDates(text, new Date(now));
  return [validFrom, validUntil].map((d) => d && d.toISOString());
};

describe('the days Lidl prints on an offer', () => {
  it('are whole days in Greece: «31.12.» is shown as 31/12, not 01/01', () => {
    const { validUntil } = parseBadgeDates('μόνο στο κατάστημα 23.12. - 31.12.', new Date('2026-12-26T15:24:00Z'));
    expect(validUntil.toISOString()).toBe('2026-12-31T21:59:59.000Z');
    expect(formatShortDate(validUntil)).toBe('31/12');
  });

  it('go over the new year, seen from both sides of it', () => {
    const period = ['2026-12-22T22:00:00.000Z', '2027-01-05T21:59:59.000Z'];
    expect(days('23.12. - 05.01.', '2026-12-26T06:00:00Z')).toEqual(period);
    expect(days('23.12. - 05.01.', '2026-12-31T22:30:00Z')).toEqual(period);
    expect(days('23.12. - 05.01.', '2027-01-03T06:00:00Z')).toEqual(period);
    expect(days('01.01. - 07.01.', '2026-12-31T22:30:00Z')).toEqual(['2026-12-31T22:00:00.000Z', '2027-01-07T21:59:59.000Z']);
  });

  it('follow summer time', () => {
    expect(days('11.06. - 17.06.', '2026-06-12T06:00:00Z')).toEqual(['2026-06-10T21:00:00.000Z', '2026-06-17T20:59:59.000Z']);
  });

  it('are never made up', () => {
    expect(days('στο κατάστημα από 18.06.', '2026-06-20T06:00:00Z')).toEqual(['2026-06-17T21:00:00.000Z', null]);
    expect(days('έως 31.12.', '2026-12-26T06:00:00Z')).toEqual([null, '2026-12-31T21:59:59.000Z']);
    expect(parseBadgeDates('Μόνο για λίγο', new Date())).toBeNull();
    const offer = classifyOffer({ price: { price: 1.75, oldPrice: 2.29 } }, new Date('2026-12-26T06:00:00Z'));
    expect(offer).toMatchObject({ offerType: 'strikethrough', validUntil: null });
  });
});
