// A truthful price timeline for one product AT ONE CHAIN (SRV-01, 2026-11-11).
//
// price_snapshots are written only when a price CHANGES, and nothing is written
// when an offer ENDS (the shelf price did not change). So the old chart, which
// pooled every kind into one staircase, showed a two-week promo as a permanent
// price. This keeps the two things apart:
//   - SHELF  = the chain's regular price, from `normal` snapshots: true steps.
//   - PROMOS = offer prices (`mono` / `strikethrough` / legacy null): POINTS in
//     time with an end we only know when the data says so, never invented.
//
// No «% off» is computed here on purpose: the guarded «κανονικά ~X €» baseline
// lives in lib/baseline-price.ts and on DealCard.baseline; a second, unguarded
// number would contradict it.
//
// Pure + strip-safe (no enums/namespaces; no prisma; `now` is injectable) so
// node scripts can import it and the app can import its types.

import { NEW_NORMAL_DAYS, usualShelfPrice } from './baseline-price.ts';

// price_snapshots.kind of a price a store showed on that day while nothing tells
// whether it was its regular price or an offer (2026-12-30: until 27-12 Lidl's
// catalogue saved every price as the regular one). The chart shows it with its date
// and without a name; it is no offer, no regular price, and no import extends it.
export const PRICE_SEEN = 'seen';
// Read twice at the same price within this many days = it held in between.
const SEEN_HELD_DAYS = 14;
// The same price saved as an offer this close to it: the offer already says it.
const SAME_OFFER_DAYS = 7;

export type TimelineSnapshot = {
  price: number;
  kind: string | null;
  recordedAt: string | Date;
  // When the pipeline last still saw this price (SRV-02). Old rows have none:
  // their promo's end stays unknown (`until: null`).
  lastSeenAt?: string | Date | null;
  // The chain SKU the row was recorded for; null on rows older than SRV-02.
  chainItemcode?: string | null;
};

// Per-SKU history (SRV-02). Snapshots hang off the product, so several SKUs of
// one chain interleave. When the offer on screen has an itemcode AND at least one
// snapshot carries it, the history is that SKU's own rows - plus the older
// itemcode-less rows only when the product has a single mapping at the chain
// (then they can only be this SKU's). Otherwise nothing changes: all rows, and
// the caller keeps its `mappings > 1` mixed-pack verdict.
export function selectTimelineSnapshots<T extends { chainItemcode?: string | null }>(input: {
  rows: T[];
  offerItemcode: string | null | undefined;
  mappingCount: number;
}): { rows: T[]; perSku: boolean } {
  const code = input.offerItemcode;
  if (!code || !input.rows.some((r) => r.chainItemcode === code)) return { rows: input.rows, perSku: false };
  const keepLegacy = input.mappingCount === 1;
  return {
    rows: input.rows.filter((r) => r.chainItemcode === code || (keepLegacy && (r.chainItemcode ?? null) === null)),
    perSku: true,
  };
}

export type TimelineInput = {
  snapshots: TimelineSnapshot[]; // this product AT THIS CHAIN, any order, any age
  // The offer on screen; `struck`: the store's own crossed-out price beside it.
  offer: { price: number; firstSeenAt: string | Date; active: boolean; struck?: number | null } | null;
  shelfFeedAliveAt: string | Date | null; // last successful catalogue run for the chain; null = feed not alive
  // Several SKUs of THIS chain are mapped to this one product record (other pack
  // sizes, or plain mis-mappings). Snapshots hang off the product, not the SKU,
  // so the series then mixes packs and nothing drawn from it can be trusted.
  mixedSkus?: boolean;
  now?: Date;
};

export type PriceTimeline = {
  since: string | null; // first observation of any kind
  daysTracked: number;
  shelf: { from: string; to: string; price: number }[]; // regular price as true steps
  promos: {
    at: string;
    until: string | null;
    price: number;
    kind: 'mono' | 'strikethrough' | 'legacy';
    ongoing: boolean;
  }[];
  // Prices seen on these days, offer or regular unknown (PRICE_SEEN). Only when
  // there are any; apps before 12-30 do not know the field and leave them out.
  seen?: { from: string; to: string; price: number }[];
  stats: {
    shelfNow: number | null;
    // The price this chain usually charges (lib/baseline-price usualShelfPrice):
    // what «Κανονική τιμή» and the card's «κανονικά ~X €» both say. Optional
    // for older clients; shelfNow stays the latest step on the chart.
    shelfUsual: number | null;
    shelfFirst: number | null;
    shelfChangePct: number | null;
    shelfChanges: number;
    lowest: { price: number; at: string } | null;
    highest: { price: number; at: string } | null;
    promoCount: number;
    currentPrice: number | null;
    currentIsLowest: boolean;
    suspect: boolean;
  };
  quality: 'none' | 'thin' | 'ok'; // none: nothing observed; thin: one observation; ok: two or more
  // False when the series cannot be shown as THIS item's history: mixed SKUs, a
  // suspect shelf jump, or a shelf price more than 3x away from the price on
  // screen. Measured 2026-11-12: 11 % of live offers sit on a product shared by
  // several SKUs of one chain — a chicken fillet at 7,49 € showed «lowest 2,99 €»
  // from another pack. The app draws no chart and makes no claim when false.
  reliable: boolean;
};

// A shelf change by more than this factor (either direction) is far more likely
// a pack-size or product-mapping change than a price move.
export const SUSPECT_JUMP_RATIO = 3;

const DAY_MS = 86400000;
const EPS = 0.005; // half a cent: prices are stored as floats

type Promo = PriceTimeline['promos'][number];

function ms(v: string | Date | null | undefined): number | null {
  if (v == null) return null;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
}
const iso = (t: number) => new Date(t).toISOString();
const validPrice = (p: unknown): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0;

function promoKind(kind: string | null): Promo['kind'] {
  // null = legacy April-June rows, all written by offer pipelines (unknown type).
  // Any other unrecognised kind is also an offer of unknown type.
  return kind === 'mono' || kind === 'strikethrough' ? kind : 'legacy';
}

type Snap = { price: number; kind: string | null; at: number; seen: number | null };
const isOffer = (s: Snap) => s.kind !== 'normal' && s.kind !== PRICE_SEEN;

// How long a dip of the catalogue's price may last and still be an offer.
const DIP_DAYS = 45;

/**
 * Offers called offers and regular prices regular, where the store's two lists mix them up
 * (persona test r11, 2027-01-01: «Σε προσφορά» drawn at 12,30 € and «Κανονική τιμή» at 9,85 €).
 * Of 18,053 live offers 1,022 had the first and 2,448 the second.
 *
 *  - The offers list holds an item that is not cheaper («+20% δωρεάν» at its usual price): an
 *    «offer» at the higher of the regular prices around it is the regular price.
 *  - The catalogue gives the price of the day, so during an offer it says the offer's price. A dip
 *    is an offer only when it is over within DIP_DAYS, the price went up again (or it is the offer
 *    on screen), and the store itself listed that very price as an offer some time. Never the
 *    price it had most of the time (usualShelfPrice), which the page calls «συνήθως».
 *
 * The prices and their days stay as they were read; only their name changes.
 */
function named(snaps: Snap[], onScreen: number | null, usual: number | null, nowMs: number): Snap[] {
  const same = (p: number, q: number) => Math.abs(p - q) < EPS;
  const normals = snaps.filter((s) => s.kind === 'normal');
  if (normals.length === 0) return snaps;
  const around = (at: number) => {
    let before: Snap | undefined;
    for (const s of normals) { if (s.at > at) return [before, s]; before = s; }
    return [before, undefined];
  };
  const first = snaps.map((s) => {
    if (!isOffer(s) || (onScreen != null && same(s.price, onScreen))) return s;
    const [before, next] = around(s.at);
    const regular = [before, next && next.at - s.at <= DIP_DAYS * DAY_MS ? next : undefined];
    return regular.some((n) => n && same(n.price, s.price)) && s.price >= Math.max(before?.price ?? 0, next?.price ?? 0) - EPS
      ? { ...s, kind: 'normal', seen: null } : s;
  });
  const offerPrices = first.filter(isOffer).map((s) => s.price);
  if (onScreen != null) offerPrices.push(onScreen);

  const steps: { price: number; from: number; to: number; rows: Snap[] }[] = [];
  for (const s of first) {
    if (s.kind !== 'normal') continue;
    const last = steps[steps.length - 1];
    if (last && same(last.price, s.price)) { last.rows.push(s); continue; }
    if (last) last.to = s.at;
    steps.push({ price: s.price, from: s.at, to: nowMs, rows: [s] });
  }
  const gone = new Set<Snap>();
  const added: Snap[] = [];
  steps.forEach((step, i) => {
    const next = steps[i + 1];
    const over = next ? next.price > step.price + EPS : i > 0 && steps[i - 1].price > step.price + EPS && onScreen != null && same(step.price, onScreen);
    if (!over || (usual != null && same(step.price, usual)) || step.to - step.from > DIP_DAYS * DAY_MS || !offerPrices.some((p) => same(p, step.price))) return;
    step.rows.forEach((s) => gone.add(s));
    // One offer, read by both lists: the days of the two together.
    const twins = first.filter((s) => isOffer(s) && !gone.has(s) && same(s.price, step.price)
      && s.at <= step.to && (s.seen ?? s.at) >= step.from - SAME_OFFER_DAYS * DAY_MS);
    twins.forEach((s) => gone.add(s));
    added.push({
      price: step.price, kind: twins[0]?.kind ?? 'mono',
      at: Math.min(step.from, ...twins.map((s) => s.at)), seen: Math.max(step.to, ...twins.map((s) => s.seen ?? s.at)),
    });
  });
  return gone.size ? [...first.filter((s) => !gone.has(s)), ...added].sort((a, b) => a.at - b.at) : first;
}

export function buildPriceTimeline(input: TimelineInput): PriceTimeline {
  const nowMs = (input.now ?? new Date()).getTime();

  // Normalise: drop unusable rows, sort oldest first. A snapshot "from the
  // future" is clock skew, not evidence: clamp it to now.
  const read: Snap[] = input.snapshots
    .map((s) => ({ price: s.price, kind: s.kind ?? null, at: ms(s.recordedAt), seen: ms(s.lastSeenAt) }))
    .filter((s): s is Snap => s.at != null && validPrice(s.price))
    .map((s) => ({ ...s, at: Math.min(s.at, nowMs) }))
    .sort((a, b) => a.at - b.at);
  // From the prices as they were read, like the card's «κανονικά ~X €».
  const readNormals = read.filter((s) => s.kind === 'normal');
  const mostly = readNormals.length
    ? usualShelfPrice(readNormals.map((n) => ({ supermarket: null, price: n.price, recordedAt: new Date(n.at) })), new Date(nowMs))
    : null;
  const snaps = named(read, input.offer?.active && validPrice(input.offer.price) ? input.offer.price : null, mostly, nowMs);

  // ---- Shelf: only `normal` snapshots; each holds until the next one. ----
  const normals = snaps.filter((s) => s.kind === 'normal');
  const aliveAt = ms(input.shelfFeedAliveAt);
  const shelf: PriceTimeline['shelf'] = [];
  for (const s of normals) {
    const last = shelf[shelf.length - 1];
    // Consecutive equal prices merge into one step (the later row repeats it).
    if (last && Math.abs(last.price - s.price) < EPS) continue;
    if (last) last.to = iso(s.at); // the previous step ends where this one starts
    shelf.push({ from: iso(s.at), to: iso(s.at), price: s.price });
  }
  if (shelf.length > 0) {
    const lastNormalAt = normals[normals.length - 1].at;
    // Catalogue still being read after the last write => no change means same
    // price, so it holds until that run. A dead/unknown feed proves nothing past
    // the row's own timestamp.
    const end = aliveAt != null && aliveAt > lastNormalAt ? Math.min(aliveAt, nowMs) : lastNormalAt;
    shelf[shelf.length - 1].to = iso(end);
  }
  // Another price seen while a step ran: from that day on we cannot say it still held.
  const sightings = snaps.filter((s) => s.kind === PRICE_SEEN);
  for (const step of shelf) {
    const other = sightings.find((s) => s.at > Date.parse(step.from) && s.at < Date.parse(step.to) && Math.abs(s.price - step.price) >= EPS);
    if (other) step.to = iso(other.at);
  }

  // ---- Promos: every non-normal snapshot, a point with an unknown end. ----
  const promos: Promo[] = snaps
    .filter((s) => s.kind !== 'normal' && s.kind !== PRICE_SEEN)
    .map((s) => ({
      at: iso(s.at),
      // Only the data may close a promo; never stretch it to the next snapshot
      // (an offer's end writes nothing, so the next row says nothing about it).
      until: s.seen != null && s.seen >= s.at ? iso(Math.min(s.seen, nowMs)) : null,
      price: s.price,
      kind: promoKind(s.kind),
      ongoing: false,
    }));

  // ---- Foreign points ----
  // A promo more than 3x away from the shelf price in force at that moment is
  // not a deep discount, it is another product: mappings were re-pointed over
  // the months and old snapshots stayed on the product they were first filed
  // under (measured 2026-11-12: «lowest 2,99 €» on a 9,95 €/kg chicken fillet).
  // Without any shelf price the reference is the price on screen.
  const shelfAt = (t: number): number | null => {
    if (shelf.length === 0) return null;
    let price = shelf[0].price; // before the first step: the earliest shelf price we know
    for (const s of shelf) if (Date.parse(s.from) <= t) price = s.price;
    return price;
  };
  const screenPrice = input.offer != null && validPrice(input.offer.price) ? input.offer.price : null;
  const foreign = (price: number, at: number) => {
    const ref = shelfAt(at) ?? screenPrice;
    return ref != null && (price / ref > SUSPECT_JUMP_RATIO || price / ref < 1 / SUSPECT_JUMP_RATIO);
  };
  for (let i = promos.length - 1; i >= 0; i--) {
    if (foreign(promos[i].price, Date.parse(promos[i].at))) promos.splice(i, 1);
  }

  // ---- Prices seen, offer or regular unknown ----
  const seen: NonNullable<PriceTimeline['seen']> = [];
  for (const s of sightings) {
    if (foreign(s.price, s.at)) continue;
    const last = s.seen != null && s.seen > s.at ? Math.min(s.seen, nowMs) : s.at;
    const known = promos.some((p) => Math.abs(p.price - s.price) < EPS
      && Date.parse(p.at) - SAME_OFFER_DAYS * DAY_MS <= s.at && s.at <= Date.parse(p.until ?? p.at) + SAME_OFFER_DAYS * DAY_MS);
    if (known) continue;
    const day = (at: number) => seen.push({ from: iso(at), to: iso(Math.min(at + DAY_MS, nowMs)), price: s.price });
    if (last - s.at <= SEEN_HELD_DAYS * DAY_MS) seen.push({ from: iso(s.at), to: iso(Math.min(Math.max(last, s.at + DAY_MS), nowMs)), price: s.price });
    else { day(s.at); day(last); }
  }
  seen.sort((a, b) => a.from.localeCompare(b.from));

  // ---- The offer on screen: the chart must end at the price the shopper sees. ----
  const offerOk = input.offer != null && validPrice(input.offer.price);
  const activeOffer = offerOk && input.offer!.active ? input.offer! : null;
  let synthesised = false;
  if (activeOffer) {
    let idx = -1;
    for (let i = promos.length - 1; i >= 0; i--) {
      if (Math.abs(promos[i].price - activeOffer.price) < EPS) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      promos[idx].ongoing = true;
      promos[idx].until = iso(nowMs);
    } else {
      // No snapshot carries this price (a write is skipped when the price equals
      // the previous snapshot), so draw it from when the offer first appeared.
      const first = ms(activeOffer.firstSeenAt);
      const at = first != null ? Math.min(first, nowMs) : nowMs;
      promos.push({ at: iso(at), until: iso(nowMs), price: activeOffer.price, kind: 'legacy', ongoing: true });
      promos.sort((a, b) => a.at.localeCompare(b.at));
      synthesised = true;
    }
  }

  // ---- Provenance ----
  const times = [...snaps.map((s) => s.at), ...promos.map((p) => Date.parse(p.at))];
  const sinceMs = times.length ? Math.min(...times) : null;
  const observations = read.length + (synthesised ? 1 : 0);
  const quality: PriceTimeline['quality'] = observations === 0 ? 'none' : observations === 1 ? 'thin' : 'ok';

  // ---- Suspect jumps ----
  // A shelf step by more than 3x either way: keep the steps (they are what we
  // hold) but do not call it a price move.
  let lastJumpIdx = -1;
  for (let i = 1; i < shelf.length; i++) {
    const r = shelf[i].price / shelf[i - 1].price;
    if (r > SUSPECT_JUMP_RATIO || r < 1 / SUSPECT_JUMP_RATIO) lastJumpIdx = i;
  }
  const suspect = lastJumpIdx >= 0;

  // ---- Stats ----
  const shelfNow = shelf.length ? shelf[shelf.length - 1].price : null;
  // Lowered since: the price the store crosses out today is the regular one, or the page said
  // «11,45 €» above and «Κανονική τιμή 12,49 €» below (243 offers, 2027-01-01). Not when it was
  // raised: then the lower price it had most of the time is what the shopper should know.
  const struck = input.offer?.struck;
  const shelfUsual = struck != null && shelfNow != null && mostly != null && Math.abs(struck - shelfNow) < EPS && mostly > struck ? struck : mostly;
  const shelfFirst = shelf.length ? shelf[0].price : null;
  // «Η κανονική τιμή ανέβηκε 33 %» is said only of two regular prices: each held
  // a month (as in usualShelfPrice) and none came back. Some catalogues report
  // the offer price as the regular one, so 3,72 € that dips to 2,79 € at every
  // offer read as a rise from 2,79 € (262 of 828 such sentences, 2026-12-22).
  const distinctShelf = new Set(shelf.map((s) => s.price.toFixed(2))).size;
  const heldAMonth = (s: PriceTimeline['shelf'][number]) => Date.parse(s.to) - Date.parse(s.from) >= NEW_NORMAL_DAYS * DAY_MS;
  const startedOnOffer = activeOffer != null && shelfFirst != null && Math.abs(shelfFirst - activeOffer.price) < EPS;
  const moved = shelf.length >= 2 && distinctShelf === shelf.length && !startedOnOffer && heldAMonth(shelf[0]) && heldAMonth(shelf[shelf.length - 1]);
  const shelfChangePct =
    !suspect && moved && shelfFirst != null && shelfNow != null
      ? Math.round(((shelfNow - shelfFirst) / shelfFirst) * 1000) / 10
      : null;

  // lowest/highest: over every observation plus the current offer price. After a
  // suspect jump the observations BEFORE the last jump belong to a different
  // pack/product (shelf steps and promos alike), so they are excluded and the
  // extremes describe only the regime the shopper faces today.
  const cutoff = lastJumpIdx >= 0 ? Date.parse(shelf[lastJumpIdx].from) : -Infinity;
  const obs: { price: number; at: number }[] = [
    ...shelf.map((s) => ({ price: s.price, at: Date.parse(s.from) })),
    ...promos.map((p) => ({ price: p.price, at: Date.parse(p.at) })),
    ...seen.map((s) => ({ price: s.price, at: Date.parse(s.from) })),
  ].filter((o) => o.at >= cutoff);
  let lowest: { price: number; at: string } | null = null;
  let highest: { price: number; at: string } | null = null;
  // Strict comparisons + chronological order => ties report the earliest date.
  obs.sort((a, b) => a.at - b.at);
  for (const o of obs) {
    if (!lowest || o.price < lowest.price - EPS) lowest = { price: o.price, at: iso(o.at) };
    if (!highest || o.price > highest.price + EPS) highest = { price: o.price, at: iso(o.at) };
  }

  const currentPrice = activeOffer ? activeOffer.price : shelfNow;
  // An offer at a third of the shelf price (or three times it) is the same
  // signal as a 3x shelf jump: two different things under one product record.
  const shelfGap = shelfNow != null && currentPrice != null ? shelfNow / currentPrice : 1;
  const reliable = !input.mixedSkus && !suspect && shelfGap <= SUSPECT_JUMP_RATIO && shelfGap >= 1 / SUSPECT_JUMP_RATIO;
  // «Lowest» is only a claim when there is history to be lowest in, and prices
  // actually differ (a flat line is not a record low).
  const currentIsLowest =
    reliable &&
    quality === 'ok' &&
    currentPrice != null &&
    lowest != null &&
    highest != null &&
    highest.price - lowest.price >= EPS &&
    currentPrice <= lowest.price + EPS;

  return {
    since: sinceMs != null ? iso(sinceMs) : null,
    daysTracked: sinceMs != null ? Math.max(0, Math.floor((nowMs - sinceMs) / DAY_MS)) : 0,
    shelf,
    promos,
    ...(seen.length ? { seen } : {}),
    stats: {
      shelfNow,
      shelfUsual,
      shelfFirst,
      shelfChangePct,
      shelfChanges: Math.max(0, shelf.length - 1),
      lowest,
      highest,
      promoCount: promos.length,
      currentPrice,
      currentIsLowest,
      suspect,
    },
    quality,
    reliable,
  };
}
