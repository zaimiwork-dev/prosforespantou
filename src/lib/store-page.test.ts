import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/prisma', () => ({ default: {} }));
import { baselineForCard } from './baseline-price';
import { CARD_FIELDS, stillValid } from './store-page';

describe('CARD_FIELDS', () => {
  it('reads what the card needs for «συνήθως X €»', () => {
    const offer = { originalPrice: null, discountPercent: null, discountedPrice: 1.5, baselinePrice: 2, baselineAt: '2026-12-24T03:00:00.000Z', impliedPercent: 25 };
    const read = Object.fromEntries(Object.entries(offer).filter(([k]) => k in CARD_FIELDS));
    expect(baselineForCard(read as never)).not.toBeNull();
    expect(baselineForCard(read as never)).toEqual(baselineForCard(offer as never));
  });
});

describe('stillValid', () => {
  it('leaves out what ended after the list was built', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    const offers = [
      { id: 'ended', validUntil: '2026-12-22T11:59:59.000Z' },
      { id: 'now', validUntil: '2026-12-22T12:00:00.000Z' },
      { id: 'live', validUntil: '2026-12-22T21:59:59.000Z' },
    ];
    expect(stillValid(offers, now).map((o) => o.id)).toEqual(['live']);
  });
});
