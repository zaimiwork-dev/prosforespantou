// When the cookie message may appear. Asked on arrival, it is in the way of somebody who does not
// know the site yet; so: after the first offer they opened, or on the third page for somebody
// who only looks around. Nothing waits for the answer, because nothing is recorded before it.

const OFFER = /^\/(offer|item)\//;
export const READ_MS = 10_000; // on an offer's own page: time to read the price first
export const SETTLE_MS = 600; // elsewhere: after the page has settled

/**
 * ms: how long after this page opened to ask (null: not here). offer: this page is an offer.
 * inSheet: the offer is open as a panel over a list; the message waits until it closes.
 */
export function askWhen({ pathname, pages, offerSeen, inSheet }) {
  if (OFFER.test(pathname)) return { offer: true, ms: inSheet ? null : READ_MS };
  return { offer: false, ms: offerSeen || pages >= 3 ? SETTLE_MS : null };
}
