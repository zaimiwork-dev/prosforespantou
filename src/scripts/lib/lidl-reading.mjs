// What Lidl's own data says about a product at one moment. Pure: no network, no
// database. Used by adapters/lidl.mjs (offers) and lidl-catalog.mjs (all products).
//
// Lidl writes the exact seconds of a product's days in the shops (storeStartDate,
// storeEndDate; stockAvailability.badgeInfoV2 also has the next period) and of its
// prices (regionsPrices: currentPrice, futurePrices). Those decide here.
//
// The TYPE of the badge does not. Lidl works it out when it last redraws the
// product: …TODAY… is only written on the first day, …PAST… means «began before
// today» (and still runs), …FUTURE… stays on a product that began this morning.
// Going by the type we missed 83 of ~400 running offers on 2026-12-24, brought new
// ones a day late, and showed 15 that had not begun.

import { athensTime } from './athens-dates.mjs';
import { packOf } from './lidl-pack.mjs';

const DAY = 864e5;
const HALF_A_YEAR = 182 * DAY;

export function collectBadges(p) {
  const out = [];
  for (const g of badgeGroups(p)) if (Array.isArray(g?.badges)) out.push(...g.badges.filter(Boolean));
  return out;
}

function badgeGroups(p) {
  const sa = p?.stockAvailability ?? {};
  return ['badgeInfoV2', 'badgeInfo'].flatMap((key) => {
    const v = sa[key];
    return Array.isArray(v) ? v.filter(Boolean) : v && typeof v === 'object' ? [v] : [];
  });
}

/**
 * «μόνο στο κατάστημα 17.12. - 05.01.», «από 28.12.», «έως 24.12.», «στις 27.12.»
 * → { from, until } in Greek days (null = Lidl does not say). No year is printed:
 * it is the one that puts the period nearest to `now`, so on 1 January «28.12. -
 * 03.01.» began last year.
 */
export function badgePeriod(text, now) {
  const days = [...String(text ?? '').matchAll(/(\d{1,2})\.(\d{1,2})\./g)].map((m) => [Number(m[2]), Number(m[1])]);
  if (days.length === 0) return null;
  const until = /έως|εως|μέχρι|μεχρι/i.test(text);
  const from = /από|απο/i.test(text);
  const [first, last] = days.length >= 2 ? [days[0], days[1]] : from ? [days[0], null] : until ? [null, days[0]] : [days[0], days[0]];
  const starting = (year) => ({
    from: first ? athensTime(year, first[0], first[1]) : null,
    until: last ? athensTime(year + (first && last[0] < first[0] ? 1 : 0), last[0], last[1], 23, 59, 59) : null,
  });
  const year = now.getUTCFullYear();
  const distance = (y) => {
    const { from: a, until: b } = starting(y);
    return Math.max((a ?? b) - now, now - (b ?? a), 0);
  };
  const period = starting([year, year - 1, year + 1].reduce((best, y) => (distance(y) < distance(best) ? y : best)));
  const times = [period.from, period.until].filter(Boolean).map((d) => d.getTime());
  if (times.some(Number.isNaN) || (times.length === 2 && (times[1] < times[0] || times[1] - times[0] > HALF_A_YEAR))) return null;
  return period;
}

const seconds = (s) => (Number.isFinite(s) && s > 0 ? new Date(s * 1000) : null);

/** Every period in which Lidl says the product is in its shops. Empty = it says nothing. */
export function shopPeriods(p, now) {
  const exact = [
    { from: seconds(p.storeStartDate), until: seconds(p.storeEndDate) },
    ...badgeGroups(p).map((g) => ({ from: seconds(g.validFrom), until: seconds(g.validUntil) })),
  ].filter((x) => x.from || x.until);
  if (exact.length) return exact;
  return collectBadges(p).map((b) => badgePeriod(b.text || b.label, now)).filter(Boolean);
}

const covers = (period, now) => (!period.from || period.from <= now) && (!period.until || now <= period.until);

// The prices of the default region (all four have had the same one so far),
// oldest first: what is asked now and what follows. `plus`: with Lidl's free app.
function pricePeriods(p, plus = false) {
  const regions = Object.values(p.regionsV2 ?? {});
  const id = (regions.find((r) => r?.isDefault) ?? regions[0])?.regionPriceId;
  const region = p.regionsPrices?.[id] ?? Object.values(p.regionsPrices ?? {})[0];
  if (!region) return [];
  const prices = plus
    ? [region.currentLidlPlusPrice?.price, ...(region.futureLidlPlusPrices ?? []).map((f) => f?.price?.price)]
    : [region.currentPrice, ...(region.futurePrices ?? []).map((f) => f?.price)];
  return prices
    .filter((x) => x?.price > 0)
    .map((x) => ({ price: x, from: x.startDate ? new Date(x.startDate) : null, until: x.endDate ? new Date(x.endDate) : null }))
    .sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
}

/**
 * The price a shopper without the Lidl Plus app pays now, and until when; null when
 * there is none. A product Lidl has not redrawn since yesterday still has yesterday's
 * price at the top (`p.price`), so the dated ones come first.
 */
export function priceNow(p, now) {
  const prices = pricePeriods(p);
  if (prices.length === 0) return p.price?.price > 0 ? { price: p.price, until: null } : null;
  return priceAt(prices, now);
}

function priceAt(prices, now) {
  const at = prices.findIndex((x) => covers(x, now));
  if (at < 0) return null;
  const { price } = prices[at];
  // The same price written again for next week is one offer, not two.
  let { until } = prices[at];
  for (const next of prices.slice(at + 1)) {
    const follows = until && next.from && next.from - until <= 2000;
    if (!follows || next.price.price !== price.price || (next.price.oldPrice ?? null) !== (price.oldPrice ?? null)) break;
    until = next.until;
  }
  return { price, until };
}

const earliest = (...dates) => dates.filter(Boolean).sort((a, b) => a - b)[0] ?? null;

/**
 * The offer at Lidl now, else null: { price, originalPrice, offerType, validFrom,
 * validUntil, note }. An offer is a product Lidl puts in its shops for some days, or
 * one with a crossed-out price or a promotion text. A date Lidl does not give is
 * null: we show no date then, never one of our own.
 */
export function offerNow(p, now = new Date()) {
  const periods = shopPeriods(p, now);
  const running = periods.find((x) => covers(x, now));
  if (periods.length && !running) return null; // not begun, or over
  const current = priceNow(p, now);
  if (!current) return plusOfferNow(p, now, running);
  const { price } = current;
  const struck = price.oldPrice > price.price;
  if (!running && !struck && !price.discount?.discountText) return null; // an ordinary product
  return {
    price: Number(price.price),
    originalPrice: struck ? Number(price.oldPrice) : null,
    offerType: struck ? 'strikethrough' : 'mono',
    validFrom: running?.from ?? null,
    // A price that ends before the product leaves the shops ends the offer. With no
    // days in the shops the price has only a bookkeeping end («28.02.2027»).
    validUntil: running ? earliest(running.until, current.until) : null,
    note: null,
    size: packOf(price),
  };
}

// A price only with Lidl's free app, on a product that has none for everyone (73 of
// 486 offers on 2026-12-24: «Έως 7 Kg με Lidl Plus» potatoes 0,59 €, without it
// 0,88 €). Shown with those words beside the price (lib/sticker priceCondition), and
// only when Lidl states what the others pay.
function plusOfferNow(p, now, running) {
  const current = priceAt(pricePeriods(p, true), now);
  const without = current && ordinaryUnderPlus(current.price);
  if (!running || !without) return null;
  const limit = current.price.prefix?.trim();
  return {
    price: Number(current.price.price),
    originalPrice: without,
    offerType: 'member',
    validFrom: running.from,
    validUntil: earliest(running.until, current.until),
    note: `Με Lidl Plus${limit ? `, ${limit.charAt(0).toLocaleLowerCase('el')}${limit.slice(1)}` : ''}`,
    size: packOf(current.price),
  };
}

// The price Lidl crosses out beside a Lidl Plus one is what the product costs without
// the app: where a product has both, they are the same (14 of 15 on 2026-12-24; the
// 15th was on another offer too).
function ordinaryUnderPlus(price) {
  const without = Number(price.discount?.deletedPrice ?? price.oldPrice);
  return without > price.price ? without : null;
}

/**
 * Lidl's ordinary price now, else null. Not an offer's, and not that of a product
 * before or after its days in the shops: that is a promotion's price too. A product
 * reduced only with Lidl Plus costs the others its ordinary price.
 */
export function shelfPriceNow(p, now = new Date()) {
  const offer = offerNow(p, now);
  if (offer) return offer.offerType === 'member' ? offer.originalPrice : null;
  if (shopPeriods(p, now).length) return null;
  return Number(priceNow(p, now)?.price.price) || null;
}

/** Every price Lidl has for the product, for any day, with its app or without. */
export const allPrices = (p) => [...new Set([p.price?.price, ...[...pricePeriods(p), ...pricePeriods(p, true)].map((x) => x.price.price)].filter((x) => x > 0).map(Number))];

/** Any price of the product, for the record the catalogue keeps of it. */
export const anyPrice = (p, now = new Date()) =>
  priceNow(p, now)?.price ?? (p.price?.price > 0 ? p.price : null)
  ?? [...pricePeriods(p), ...pricePeriods(p, true)][0]?.price ?? null;
