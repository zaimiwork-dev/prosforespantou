import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/prisma', () => ({ default: {} }));
import { stillValid } from './store-page';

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
