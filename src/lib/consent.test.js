import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agreedToAll, agreedToArea, CONSENT_DAY_KEY, CONSENT_KEY, DEVICE_DAY_KEY, getConsent, hasAnalyticsConsent, setConsent } from './consent';

let kept;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
  vi.stubGlobal('window', { dispatchEvent() {} });
  vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('no answer is not a yes', () => {
  expect(getConsent()).toBeNull();
  expect(hasAnalyticsConsent()).toBe(false);
  expect(agreedToAll()).toBe(false);
});
it('a yes from before the full list does not cover the device and the source', () => {
  kept.set(CONSENT_KEY, 'accepted');
  expect(hasAnalyticsConsent()).toBe(true);
  expect(agreedToAll()).toBe(false);
  setConsent('accepted');
  expect(agreedToAll()).toBe(true);
});
it('a no removes what the yes had left on the device', () => {
  kept.set('sid', 'x').set(DEVICE_DAY_KEY, '2027-01-01');
  setConsent('rejected');
  expect([...kept.keys()].sort()).toEqual([CONSENT_KEY, CONSENT_DAY_KEY]);
  expect(agreedToAll()).toBe(false);
});
it('a no is asked again after half a year, not before', () => {
  setConsent('rejected');
  vi.setSystemTime(new Date('2027-06-29T12:00:00Z'));
  expect(getConsent()).toBe('rejected');
  vi.setSystemTime(new Date('2027-07-02T12:00:00Z'));
  expect(getConsent()).toBeNull();
  // One from before days were kept stays a no.
  kept.delete(CONSENT_DAY_KEY);
  expect(getConsent()).toBe('rejected');
});
it('the area needs a yes to a message that lists it', () => {
  setConsent('accepted');
  expect([agreedToAll(), agreedToArea()]).toEqual([true, false]);
  vi.setSystemTime(new Date('2027-01-02T00:10:00Z'));
  setConsent('accepted');
  expect(agreedToArea()).toBe(true);
  setConsent('rejected');
  expect(agreedToArea()).toBe(false);
});
