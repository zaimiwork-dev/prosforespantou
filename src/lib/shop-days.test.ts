import { describe, expect, it } from 'vitest';
import { greekDay, shopsClosed } from './shop-days';

const closed = (iso: string) => shopsClosed(Date.parse(iso));

describe('the days supermarkets are closed', () => {
  it('Sundays and the holidays of the law', () => {
    for (const d of ['2027-01-01', '2027-01-06', '2027-03-25', '2026-08-15', '2026-10-28', '2026-12-25', '2026-12-26', '2027-01-03']) expect(closed(`${d}T10:00:00+02:00`), d).toBe(true);
    for (const d of ['2027-01-02', '2027-01-04', '2026-12-24', '2026-12-31', '2026-11-17']) expect(closed(`${d}T10:00:00+02:00`), d).toBe(false);
  });
  it('Easter Monday moves: 2025 on 21 April, 2026 on 13 April, 2027 on 3 May', () => {
    for (const d of ['2025-04-21', '2026-04-13', '2027-05-03', '2028-04-17']) expect(closed(`${d}T10:00:00+03:00`), d).toBe(true);
    for (const d of ['2026-04-14', '2027-05-04', '2027-04-26']) expect(closed(`${d}T10:00:00+03:00`), d).toBe(false);
  });
  it('the day is the one in Greece', () => {
    expect(closed('2027-01-01T21:59:59Z')).toBe(true); // still New Year's Day in Athens
    expect(closed('2027-01-01T22:00:01Z')).toBe(false);
    expect(closed('2026-12-31T22:30:00Z')).toBe(true);
    expect(greekDay(Date.parse('2026-07-01T20:59:59Z'))).toBe(greekDay(Date.parse('2026-07-01T00:00:00Z')));
    expect(greekDay(Date.parse('2026-07-01T21:00:00Z'))).toBe(greekDay(Date.parse('2026-07-01T00:00:00Z')) + 1);
  });
});
