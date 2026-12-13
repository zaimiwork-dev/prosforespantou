import { describe, expect, it } from 'vitest';
import { shouldShowAskCard } from './ask-card';

const DAY = 24 * 60 * 60 * 1000;
const now = 1_800_000_000_000;
const base = { consent: 'rejected' as const, firstSeenAt: now - 4 * DAY, askedAt: null, declinedAt: null };

describe('shouldShowAskCard', () => {
  it('shows to a shopper who has not accepted, after 3 days, never asked', () => {
    expect(shouldShowAskCard(base, now)).toBe(true);
    expect(shouldShowAskCard({ ...base, consent: null }, now)).toBe(true);
  });
  it('waits 3 days from the first open', () => {
    expect(shouldShowAskCard({ ...base, firstSeenAt: now - 2 * DAY }, now)).toBe(false);
    expect(shouldShowAskCard({ ...base, firstSeenAt: now - 3 * DAY }, now)).toBe(true);
    expect(shouldShowAskCard({ ...base, firstSeenAt: null }, now)).toBe(false);
  });
  it('never shows to someone who accepted', () => {
    expect(shouldShowAskCard({ ...base, consent: 'accepted' }, now)).toBe(false);
  });
  it('stays away after an answer, and comes back 180 days after a decline', () => {
    const asked = { ...base, askedAt: now - 10 * DAY };
    expect(shouldShowAskCard(asked, now)).toBe(false);
    expect(shouldShowAskCard({ ...asked, declinedAt: now - 179 * DAY }, now)).toBe(false);
    expect(shouldShowAskCard({ ...asked, declinedAt: now - 180 * DAY }, now)).toBe(true);
  });
});
