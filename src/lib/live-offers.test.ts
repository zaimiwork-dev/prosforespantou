import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { $queryRaw: db.read } }));

import { byEndAt, byHot, endsSoon, loadLiveOffers, READ_SHARE_MS } from './live-offers';

describe('live offers', () => {
  it('hottest first, then ending first, then always the same order', () => {
    const o = (id: string, hotScore: number, validUntil: number) => ({ id, hotScore, validUntil });
    expect([o('c', 1, 5), o('b', 1, 5), o('d', 1, 2), o('a', 0, 1), o('e', 9, 9)].sort(byHot).map((x) => x.id)).toEqual(['e', 'd', 'b', 'c', 'a']);
  });

  it('ending soon: the first end first, but groceries before the clothes of the same leaflet', () => {
    const day = (d: number) => Date.parse(`2026-12-0${d}T21:59:59Z`); // the end of that day in Greece
    const o = (id: string, category: string, validUntil: number, hotScore = 1) => ({ id, category, validUntil, hotScore });
    const rows = [o('Φόρεμα πλεκτό', 'Άλλο', day(1), 9), o('Πράσα', 'Φρούτα & Λαχανικά', day(2)), o('Μπούτι', 'Κρέας & Ψάρι', day(2) - 1000, 5), o('Μήλα', 'Φρούτα & Λαχανικά', day(2) - 9000), o('Καφές', 'Πρωινό & Ροφήματα', day(6))];
    expect(rows.sort(byEndAt(Date.parse('2026-12-01T08:00:00Z'))).map((r) => r.id)).toEqual(['Μπούτι', 'Μήλα', 'Πράσα', 'Καφές', 'Φόρεμα πλεκτό']);
  });

  it('ending soon: on a day the shops are closed, what ends tonight comes after the rest', () => {
    const o = (id: string, iso: string) => ({ id, category: 'Τυριά', validUntil: Date.parse(iso), hotScore: 1 });
    const rows = [o('tonight', '2027-01-01T21:59:59Z'), o('tomorrow', '2027-01-02T21:59:59Z'), o('wednesday', '2027-01-06T21:59:59Z')];
    const order = (now: string) => [...rows].sort(byEndAt(Date.parse(now))).map((r) => r.id);
    expect(order('2027-01-01T08:00:00Z')).toEqual(['tomorrow', 'wednesday', 'tonight']);
    expect(order('2026-12-31T08:00:00Z')).toEqual(['tonight', 'tomorrow', 'wednesday']);
  });

  it('ending soon: a date the store did not publish is no deadline', () => {
    const day = 86_400_000;
    expect(endsSoon({ datesFromSource: true, validUntil: 7 * day }, 0)).toBe(true);
    expect(endsSoon({ datesFromSource: false, validUntil: 2 * day }, 0)).toBe(false);
    expect(endsSoon({ datesFromSource: true, validUntil: 8 * day }, 0)).toBe(false);
    expect(endsSoon({ datesFromSource: true, validUntil: 0 }, 0)).toBe(false);
  });

  it('lists built together share one read; a later one does not join an old read', async () => {
    vi.useFakeTimers();
    db.read.mockImplementation(() => new Promise((r) => setTimeout(() => r([]), 10_000)));
    const first = loadLiveOffers();
    expect(loadLiveOffers()).toBe(first);
    vi.advanceTimersByTime(READ_SHARE_MS);
    const second = loadLiveOffers();
    expect(second).not.toBe(first);
    expect(db.read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    void loadLiveOffers(); // nothing is kept once the read has ended
    expect(db.read).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
