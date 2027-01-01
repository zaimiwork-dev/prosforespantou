// Cookie/analytics consent — single source of truth for the GDPR opt-in gate.
//
// EU ePrivacy + GDPR: non-essential (analytics/behavioural) tracking may only run
// AFTER the user opts in. Until then we record nothing identifying — no sessionId,
// no click trail, no server call (see lib/track.js, which refuses to fire without
// consent here). Essential things (the site working, security rate-limits) are
// exempt and always on.
//
// State lives in localStorage under 'cookie-consent': 'accepted' | 'rejected'.
// null/absent = not asked yet (the message shows; tracking stays OFF until a choice).
// The day of the answer sits beside it, for two things:
//   • a «no» is asked again after half a year (as the app does, mobile/src/lib/ask-card.ts);
//   • the device and the visit's source are sent only for an answer that has a day: a yes
//     from before 2027-01-01 was given to a message that did not list them (agreedToAll).

export const CONSENT_KEY = 'cookie-consent';
export const CONSENT_DAY_KEY = 'cookie-consent-day';
export const DEVICE_DAY_KEY = 'pp-device-day'; // when the device was last sent (lib/visit-sync)
export const ASK_AGAIN_DAYS = 180;
// The first day whose message also lists the area: an earlier yes does not cover it.
export const AREA_SINCE = '2027-01-02';
export const CONSENT_EVENT = 'consent-change'; // window event so the banner + gate react live

export function getConsent() {
  if (typeof window === 'undefined') return null;
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    if (v === 'rejected') {
      const day = Date.parse(localStorage.getItem(CONSENT_DAY_KEY) ?? '');
      return Date.now() - day > ASK_AGAIN_DAYS * 86_400_000 ? null : v;
    }
    return v === 'accepted' ? v : null;
  } catch {
    return null; // private mode / blocked storage → treat as not-consented (safe default)
  }
}

// True only after an explicit Accept. Reject AND not-yet-asked both return false,
// so analytics never fires by default — the legally-required default state.
export function hasAnalyticsConsent() {
  return getConsent() === 'accepted';
}

// A yes to the message that lists everything, not to an older, shorter one.
export function agreedToAll() {
  try {
    return hasAnalyticsConsent() && localStorage.getItem(CONSENT_DAY_KEY) !== null;
  } catch {
    return false;
  }
}

export function agreedToArea() {
  return agreedToAll() && localStorage.getItem(CONSENT_DAY_KEY) >= AREA_SINCE;
}

export function setConsent(value) {
  if (typeof window === 'undefined') return;
  if (value !== 'accepted' && value !== 'rejected') return;
  try {
    localStorage.setItem(CONSENT_KEY, value);
    localStorage.setItem(CONSENT_DAY_KEY, new Date().toISOString().slice(0, 10));
  } catch {
    /* storage blocked — choice just won't persist; the message will ask again. */
  }
  // If the user withdraws consent, drop the persistent analytics id immediately
  // so a later re-accept starts a fresh session rather than re-linking old data.
  if (value === 'rejected') {
    try { localStorage.removeItem('sid'); localStorage.removeItem(DEVICE_DAY_KEY); } catch { /* ignore */ }
  }
  try {
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
  } catch {
    /* CustomEvent unsupported — non-fatal. */
  }
}

// Subscribe to consent changes (banner accept/reject, or another tab). Returns an
// unsubscribe fn. Fires on our CustomEvent and on cross-tab 'storage' events.
export function onConsentChange(cb) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(getConsent());
  const storageHandler = (e) => { if (e.key === CONSENT_KEY) cb(getConsent()); };
  window.addEventListener(CONSENT_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(CONSENT_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}
