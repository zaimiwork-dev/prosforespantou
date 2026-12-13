// What an event may carry right now — the single place that decides (owner
// decision 2026-12-13, same frame as the website's lib/analytics-mode.js):
//
//   'identified' → the shopper accepted «στατιστικά χρήσης»: events carry the
//                  persistent random install id.
//   'anonymous'  → no consent, and the server's kill switch (/api/v1/meta
//                  analytics.anonymous) is on: the same events with NO id; the
//                  app reads and writes nothing on the device for them.
//   'off'        → no consent and the switch is off or not yet known: nothing
//                  is sent.
import type { Consent } from './settings';

export type AnalyticsMode = 'identified' | 'anonymous' | 'off';

export function analyticsMode(consent: Consent, anonymousAllowed: boolean): AnalyticsMode {
  if (consent === 'accepted') return 'identified';
  return anonymousAllowed ? 'anonymous' : 'off';
}

// Set from the last /meta the app loaded. Unknown = false: until the server
// has said anonymous is on, a shopper who has not accepted sends nothing.
let anonymousAllowed = false;
export const setAnonymousAllowed = (v: boolean) => {
  anonymousAllowed = v;
};
export const isAnonymousAllowed = () => anonymousAllowed;
