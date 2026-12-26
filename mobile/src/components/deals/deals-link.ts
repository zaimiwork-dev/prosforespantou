/**
 * A link into the Προσφορές tab. `t` makes each tap its own: without it the same
 * store tapped again on Αρχική, after its filter was cleared, was the address the
 * tab already had, so nothing happened and every store stayed on screen
 * (/search links do the same).
 */
export const dealsLink = (params: { chain?: string; category?: string; sort?: string }, now = Date.now()) => ({
  pathname: '/deals' as const,
  params: { ...params, t: String(now) },
});

/** The stores a link names: «Από τα καταστήματά σου › Όλες» sends them all as «ab,lidl». */
export const chainsOf = (chain?: string): string[] => (chain ? chain.split(',').filter(Boolean) : []);

/** What the tab compares to see a new link. */
export const linkKey = (p: { chain?: string; category?: string; sort?: string; place: string; t?: string }): string =>
  [p.chain, p.category, p.sort, p.place, p.t].map((v) => v ?? '').join('|');
