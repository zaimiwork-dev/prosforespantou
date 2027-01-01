// «Where is my whole list cheapest?» — the shopping list priced at every chain.
//
// Pure and shared: the website (components/ShoppingList.js) and the app
// (mobile, via `@shared/list-basket`) render the same sentences from the same
// numbers. Keep it free of imports.
//
// The prices come from lib/list-prices.ts = the rows each item's comparison
// sheet shows (an offer at another chain, or that chain's regular shelf
// price), so the list never claims a price the product page would not show.
//
// Honesty rules (owner, 2026-11-22: «price and product is everything»):
// - A chain is only compared on the items we KNOW a price for there. A chain
//   with 4 of 6 items is never totalled against the full list: its row says
//   «4 από τα 6» and compares those 4 with what the same 4 cost on the list.
// - «Όλη η λίστα» is claimed only for a chain with a price for EVERY item.
// - An item whose offer has ended is left out: its price can no longer be paid.

export type BasketItem = {
  id: string;
  chain: string | null;
  // The price the list shows for one unit (what the shopper saw when adding).
  price: number;
  quantity: number;
};

export type ChainPrice = {
  chain: string;
  price: number;
  // 'offer' = a live offer at that chain; 'shelf' = its regular price.
  kind: 'offer' | 'shelf';
  offerId?: string | null;
};

// Per list item, from the server (lib/list-prices).
export type ItemPrices = {
  chain: string | null;
  price: number;
  live: boolean;
  elsewhere: ChainPrice[];
  // The last moment of a live offer's price (ISO), only when the store itself says it
  // (added 2027-01-01: the list did not say that a price ends before the shopping).
  until?: string;
};

/**
 * What a list item costs today. The list keeps the price of the day it was added,
 * and a store changes the price of a running offer; the server sends the new one.
 * No answer (no signal) or an ended offer: the price it was added at.
 */
export function priceNow(added: number, now: Pick<ItemPrices, 'price' | 'live'> | undefined): number {
  return now?.live && now.price > 0 ? now.price : added;
}

export type ChainBasket = {
  chain: string;
  // List items with a known price at this chain (its own items included).
  found: number;
  // What those items cost at this chain, quantities included.
  cost: number;
  // What the same items cost on the list as it is now.
  listCost: number;
  // How many of them sit on the list at ANOTHER chain now.
  moved: number;
  // Which items those are, with one unit's price there (added 2026-12-22: «4
  // από τα 11» did not say which four, and a tester could not check the sums).
  lines: { id: string; price: number }[];
};

export type BasketComparison = {
  // Items compared (still on offer, priced).
  items: number;
  // Items on the list that no number here holds: the offer has ended, or no
  // price came for it. While there is one, nothing is «όλη η λίστα».
  left: number;
  // Of those, how many have a price at another chain.
  compared: number;
  listTotal: number;
  // Chains with a price for at least one item that is on the list elsewhere —
  // all items first, then most items, then the biggest saving.
  chains: ChainBasket[];
  // The cheapest chain with a price for EVERY item, if another chain than the
  // list's only one has them all (otherwise there is nothing to compare).
  whole: ChainBasket | null;
  // Every chain with a price for EVERY item (the list's own included), cheapest
  // first — what the one-line «Όλη η λίστα φθηνότερα» reads (owner 12-13).
  complete: ChainBasket[];
};

const CENT = 0.005;
// A saving worth a trip: the headline names a cheaper chain, and an item gets
// its «Πιο φθηνά στο …» tag (cheaperElsewhere), only from this much. A smaller
// difference still shows in that chain's row. (The old 10-cent floor of
// actions/get-cheaper-alternatives, which this file replaced on 2026-11-23.)
export const MIN_LIST_SAVING = 0.10;
// One item's «Πιο φθηνά στο …» tag: a difference worth changing store for —
// at least 0,20 € AND 10% of its price (owner 12-07: «not like 5 cents»; on
// a 31,50 € olive oil, 30 cents is not a reason to go elsewhere).
export const MIN_ITEM_SAVING = 0.20;
export const MIN_ITEM_SHARE = 0.10;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function compareBasket(items: BasketItem[], prices: Record<string, ItemPrices | undefined>): BasketComparison {
  const live = items.filter((i) => {
    const p = prices[i.id];
    return p && p.live && Number.isFinite(i.price) && i.price > 0 && i.quantity > 0;
  });

  const byChain = new Map<string, ChainBasket>();
  let compared = 0;
  let listTotal = 0;
  for (const item of live) {
    const p = prices[item.id]!;
    const qty = item.quantity;
    const listCost = item.price * qty;
    listTotal += listCost;

    // One price per chain: the item's own chain at the list price, every
    // other chain at the cheapest row its comparison sheet shows.
    const at = new Map<string, number>();
    if (item.chain) at.set(item.chain, item.price);
    for (const e of p.elsewhere) {
      if (!e.chain || e.chain === item.chain || !Number.isFinite(e.price) || e.price <= 0) continue;
      const prev = at.get(e.chain);
      if (prev == null || e.price < prev) at.set(e.chain, e.price);
    }
    if ([...at.keys()].some((c) => c !== item.chain)) compared++;

    for (const [chain, price] of at) {
      let b = byChain.get(chain);
      if (!b) {
        b = { chain, found: 0, cost: 0, listCost: 0, moved: 0, lines: [] };
        byChain.set(chain, b);
      }
      b.found++;
      b.cost += price * qty;
      b.listCost += listCost;
      if (chain !== item.chain) b.moved++;
      b.lines.push({ id: item.id, price });
    }
  }

  const all = [...byChain.values()].map((b) => ({ ...b, cost: round2(b.cost), listCost: round2(b.listCost) }));
  const n = live.length;
  const chains = all
    .filter((b) => b.moved > 0)
    .sort((a, b) =>
      (Number(b.found === n) - Number(a.found === n)) ||
      (b.found - a.found) ||
      ((a.cost - a.listCost) - (b.cost - b.listCost)) ||
      a.chain.localeCompare(b.chain));

  // «Όλη η λίστα»: among chains with every item, the cheapest — but only when
  // at least one of them is not simply where the whole list already is.
  const complete = all.filter((b) => b.found === n).sort((a, b) => a.cost - b.cost);
  const whole = n > 0 && complete.some((b) => b.moved > 0) ? complete[0] : null;

  return { items: n, left: items.length - n, compared, listTotal: round2(listTotal), chains, whole, complete: n > 0 ? complete : [] };
}

export type CheaperElsewhere = {
  chain: string;
  price: number;
  kind: 'offer' | 'shelf';
  offerId: string | null;
  // Per unit: the list price minus the price there.
  savings: number;
};

// «Πιο φθηνά στο …» on one list item: the cheapest row its comparison sheet
// shows at another chain (offer or regular shelf price), when it saves at
// least MIN_ITEM_SAVING and MIN_ITEM_SHARE of the price, a unit. Same prices as the card above, so the tag on
// an item and the chain rows can never disagree.
export function cheaperElsewhere(item: BasketItem, p: ItemPrices | undefined, min = MIN_ITEM_SAVING, share = MIN_ITEM_SHARE): CheaperElsewhere | null {
  if (!p || !p.live || !Number.isFinite(item.price) || item.price <= 0) return null;
  let best: ChainPrice | null = null;
  for (const e of p.elsewhere) {
    if (!e.chain || e.chain === item.chain || !Number.isFinite(e.price) || e.price <= 0) continue;
    // On a tie, an offer (a page to open) beats a shelf price.
    if (!best || e.price < best.price || (e.price === best.price && e.kind === 'offer' && best.kind === 'shelf')) best = e;
  }
  if (!best) return null;
  const savings = round2(item.price - best.price);
  if (savings < min - CENT || savings < item.price * share - CENT) return null;
  return { chain: best.chain, price: best.price, kind: best.kind, offerId: best.offerId ?? null, savings };
}

// «στον Σκλαβενίτη», «στα Lidl», «στο My Market»: Greek puts an article
// after «σε», and a bare «στο Σκλαβενίτης» reads as machine text.
const AT_CHAIN: Record<string, string> = {
  ab: 'στον ΑΒ',
  sklavenitis: 'στον Σκλαβενίτη',
  masoutis: 'στον Μασούτη',
  kritikos: 'στον Κρητικό',
  galaxias: 'στον Γαλαξία',
  lidl: 'στα Lidl',
};
export const atChain = (chain: string, name: string) => AT_CHAIN[chain] ?? `στο ${name}`;

// Greek sentences, shared by site and app. `fmt` = the caller's price format
// («12,40 €»); `nameOf` = the chain's display name.
export type BasketText = {
  // One plain sentence at the top of the card; null = show no card.
  lead: string | null;
  rows: { chain: string; label: string; detail: string; tone: 'cheaper' | 'dearer' | 'same' }[];
  note: string;
};

export function basketText(
  c: BasketComparison,
  fmt: (n: number) => string,
  nameOf: (chain: string) => string,
  // Lines the shopper typed («ψωμί»): never priced, so «όλη η λίστα» would
  // be untrue (Γιώργος, persona round 7: «Έχει όλη τη λίστα σου» with 4
  // typed items left out).
  unpriced = 0,
): BasketText {
  const without = unpriced > 0 ? 'Χωρίς όσα έγραψες εσύ, η' : 'Όλη η';
  const note = 'Συγκρίνουμε μόνο τα προϊόντα που βρήκαμε σε κάθε κατάστημα, με τις ίδιες ποσότητες.';
  if (c.compared === 0 || c.chains.length === 0) return { lead: null, rows: [], note };

  // An item left out is still on the shopper's list: a store with all the
  // others has «τα 2 από τα 3», not «όλη τη λίστα σου».
  const n = c.items + c.left;
  let lead: string;
  const w = c.left === 0 ? c.whole : null;
  if (w && w.moved > 0 && w.cost <= c.listTotal - MIN_LIST_SAVING + CENT) {
    lead = `${without} λίστα κοστίζει λιγότερο ${atChain(w.chain, nameOf(w.chain))}: ${fmt(w.cost)} αντί ${fmt(c.listTotal)}.`;
  } else if (w && w.moved === 0 && c.chains.filter((b) => b.found === n).every((b) => b.cost > w.cost + CENT)) {
    // Strictly cheaper than every other chain with the whole list — a tie is
    // not «the cheapest».
    lead = `${without} λίστα σου είναι ήδη στο φθηνότερο κατάστημα.`;
  } else if (c.compared === n) {
    lead = n === 1
      ? 'Βρήκαμε το προϊόν σου και σε άλλα καταστήματα.'
      : `Βρήκαμε και τα ${n} προϊόντα σου σε άλλα καταστήματα.`;
  } else {
    lead = `Βρήκαμε ${c.compared} από τα ${n} προϊόντα σου και σε άλλα καταστήματα.`;
  }

  const rows = c.chains.map((b) => {
    const diff = round2(b.cost - b.listCost);
    const tone: 'cheaper' | 'dearer' | 'same' = diff < -CENT ? 'cheaper' : diff > CENT ? 'dearer' : 'same';
    // Both numbers spelled out (persona tests r3+r4: «7 από 12: 15,87 € –
    // 1,96 € περισσότερα από τώρα» made three shoppers work out what was
    // compared with what). Label = what the store has; detail = those items
    // there vs on the list as it is now.
    const what = b.found === n
      ? (n === 1 ? 'Έχει το προϊόν σου' : unpriced > 0 ? 'Έχει όλα τα προϊόντα σου με τιμή' : 'Έχει όλη τη λίστα σου')
      : `Έχει ${b.found === 1 ? 'το' : 'τα'} ${b.found} από τα ${n} προϊόντα σου`;
    const those = b.found === n ? '' : ' αυτά';
    const detail = tone === 'cheaper'
      ? `Εκεί${those} κάνουν ${fmt(b.cost)} αντί ${fmt(b.listCost)}: ${fmt(-diff)} λιγότερα`
      : tone === 'dearer'
        ? `Εκεί${those} κάνουν ${fmt(b.cost)} αντί ${fmt(b.listCost)}: ${fmt(diff)} περισσότερα`
        : `Εκεί${those} κάνουν ${fmt(b.cost)}, όσο και τώρα`;
    return { chain: b.chain, label: what, detail, tone };
  });

  return { lead, rows, note };
}

// One line at the top of the list (owner 12-13): «Όλη η λίστα φθηνότερα:
// Σκλαβενίτης 23,40 €». Only when at least two chains have a price for EVERY
// item and the cheapest is clearly cheaper (two within a cent = no «φθηνότερα»),
// and no line is left out (`unpriced`: a typed line we could not guess, an
// ended offer) — otherwise «όλη η λίστα» would not be true. `approx` = some
// typed lines were priced by their closest match: «περίπου».
export function cheapestLine(
  c: BasketComparison,
  unpriced: number,
  approx: boolean,
  fmt: (n: number) => string,
  nameOf: (chain: string) => string,
): string | null {
  if (unpriced > 0 || c.left > 0 || c.items === 0 || c.complete.length < 2) return null;
  const [best, next] = c.complete;
  if (next.cost - best.cost <= 0.01 + 1e-9) return null;
  return `Όλη η λίστα φθηνότερα: ${nameOf(best.chain)}${approx ? ', περίπου' : ''} ${fmt(best.cost)}`;
}
