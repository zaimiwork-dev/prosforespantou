// What the readers of paper leaflets share (ΑΒ, Lidl, Discount Markt): boxes on a page,
// which name belongs to which price, and when a leaflet was not really read. How a store
// lays out its page is its own file (lib/ab-leaflet, lib/lidl-leaflet, lib/dm-leaflet-page).
//
// Pure. A box is [x0, y0, x1, y1], y downwards (lib/pdf-page).

/** The box around several. */
export const around = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];

/** The empty space between two boxes; 0 when they touch. */
export const gap = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));

const NOBODY = 90; // what it costs to leave a price without a name
/**
 * Which name belongs to which price, so that all of them together stand closest.
 * `cost(price, block)` is Infinity for a pair that cannot be. → Map price → block.
 */
export function pairUp(prices, blocks, cost) {
  const pairs = new Map();
  const open = new Set(prices);
  while (open.size) {
    // Prices that want the same names are solved together, apart from the rest.
    const group = [open.values().next().value];
    const names = new Set();
    for (const p of group) {
      open.delete(p);
      for (const b of blocks) if (cost(p, b) < Infinity) names.add(b);
      for (const o of open) if ([...names].some((b) => cost(o, b) < Infinity) && !group.includes(o)) group.push(o);
    }
    const wanted = group.map((p) => [p, [...names].filter((b) => cost(p, b) < Infinity).sort((a, b) => cost(p, a) - cost(p, b))]);
    // The least that the prices from i on still cost: what cannot win is not tried. Ten
    // alike took 1,2 seconds without it, and every further one twelve times as long.
    const rest = Array(wanted.length + 1).fill(0);
    for (let i = wanted.length - 1; i >= 0; i--) {
      const [p, [nearest]] = wanted[i];
      rest[i] = rest[i + 1] + (nearest === undefined ? NOBODY : Math.min(NOBODY, cost(p, nearest)));
    }
    let best = { sum: Infinity, picks: [] };
    const taken = new Set();
    const picks = [];
    const search = (i, sum) => {
      if (sum + rest[i] >= best.sum - 1e-9) return;
      if (i === wanted.length) { best = { sum, picks: [...picks] }; return; }
      const [p, options] = wanted[i];
      for (const b of options) {
        if (taken.has(b)) continue;
        taken.add(b);
        picks.push([p, b]);
        search(i + 1, sum + cost(p, b));
        picks.pop();
        taken.delete(b);
      }
      search(i + 1, sum + NOBODY);
    };
    search(0, 0);
    for (const [p, b] of best.picks) pairs.set(p, b);
  }
  return pairs;
}

/**
 * Was this leaflet really read? → what is wrong with it, in words; [] when all is well. A
 * store can change its design any week: then none of its offers may reach a shopper, and
 * none that is missing may be ended.
 *   pages    of the PDF
 *   offers   everything read, `sold` the ones that count as offers
 *   fits     does an offer's price ÷ size agree with the price per kilo printed beside it?
 *            true, false, or null when there is nothing to compare
 *   left     prices that could not be read, `unread` how many, `printed` all there are
 *   fewest   offers a leaflet has at least
 *   proven   the share of them that the price per kilo has to prove
 */
export function troublesIn({ pages, offers, sold = offers, fits, left, unread = left.length, printed = offers.length + unread, fewest, proven }) {
  const proofs = offers.map(fits).filter((p) => p !== null);
  const right = proofs.filter(Boolean).length;
  const wordless = pages.filter((p) => p.runs.length < 5).length;
  // Prices in letters the reader does not know leave no trace but a page without one. Six
  // leaflets of December 2026 have 0 to 14 % of such pages (covers, recipes, advertisements).
  const priced = new Set([...offers, ...left].map((o) => o.page));
  const priceless = pages.filter((p) => p.runs.length >= 5 && !priced.has(p.no)).length;
  return [
    wordless > pages.length / 4 && `${wordless} of ${pages.length} pages have no words`,
    priceless > pages.length / 4 && `${priceless} of ${pages.length} pages have words but no price`,
    sold.length < fewest && `only ${sold.length} offers`,
    right < sold.length * proven && `only ${right} of ${sold.length} prices could be checked against the price per kilo`,
    proofs.length - right > proofs.length * 0.1 && `${proofs.length - right} of ${proofs.length} prices do not agree with the price per kilo`,
    unread > printed * 0.15 && `${unread} of ${printed} prices could not be read`,
  ].filter(Boolean);
}
