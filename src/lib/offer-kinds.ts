// Offers whose price is not what every shopper pays at the till
// (Discount.offerType, written by src/scripts/lib/ingest-offers.mjs).
//   'points' — the regular price; the reward is card points (ΑΒ, Γαλαξίας;
//              owner 2026-11-23: shown, clearly labelled).
//   'member' — a lower price for members of the store's own programme («Με Lidl
//              Plus»; 2026-12-24).
//   'online' — a price of the store's e-shop alone (My Market's «WEB ONLY»; 2026-12-24).
// The last two are shown with the words beside the price (lib/sticker
// priceCondition), never as a store's price in a comparison, an alert or a price
// history: a shopper at the till does not pay them.
// Pure and strip-safe (scripts, API and website share it).

const NOT_AT_THE_TILL = ['member', 'online'];

/** Prisma: offers at a price anyone pays. An unknown (NULL) type counts; a plain «not in» would drop it in SQL. */
export const PRICE_FOR_ALL = { OR: [{ offerType: null }, { offerType: { notIn: ['points', ...NOT_AT_THE_TILL] } }] };

/** Prisma: everything a shopper pays at the till, a points offer too (it is at the regular price). */
export const PAID_AT_THE_TILL = { OR: [{ offerType: null }, { offerType: { notIn: NOT_AT_THE_TILL } }] };

type Kind = string | null | undefined;
export const isPaidAtTheTill = (offerType: Kind): boolean => !NOT_AT_THE_TILL.includes(offerType ?? '');
/** Its price says something about the store's prices over time. */
export const isPriceForAll = (offerType: Kind): boolean => offerType !== 'points' && isPaidAtTheTill(offerType);
