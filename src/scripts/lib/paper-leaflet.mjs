// Which picture leaflets a store has now, and whether what was read of one can be trusted
// (Μασούτης, 2026-12-31). Pure: no database, no internet.
import { athensTime } from './athens-dates.mjs';

const VERSION = 2; // a new way of reading gets a new number: every current leaflet is read again
const day = (text) => { const [, d, m, y] = String(text ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})/) ?? []; return y ? `${y}-${m}-${d}` : null; };

/**
 * The store's own list (GetAllPromoWithImages) → its leaflets, not its magazines:
 * [{ id, title, url, from, to }], days as yyyy-mm-dd. What is already over is left out, what
 * begins later is in: it can be read before its first day.
 */
export function leafletsOf(rows, today) {
  if (!Array.isArray(rows)) throw new Error(`no list of leaflets but ${JSON.stringify(rows).slice(0, 200)}`);
  return rows.filter((r) => /φυλλ[άα]διο/i.test(r.PromoType ?? '')).map((r) => {
    const [, book, id] = String(r.FileName ?? '').match(/^https:\/\/online\.pubhtml5\.com\/([a-z0-9]+)\/([a-z0-9]+)\/?$/) ?? [];
    return { id, title: String(r.Descr ?? '').trim(), url: `https://online.pubhtml5.com/${book}/${id}/`, from: day(r.FromDate), to: day(r.ToDate) };
  }).filter((l) => l.id && l.from && l.to && l.from <= l.to && l.to >= today);
}

export const leafletPage = (leaflet, n) => `${leaflet.url}files/large/${n}.jpg`;
export const leafletSettings = (js) => ({ pages: Number(js.match(/"pageCount"\s*:\s*(\d{1,3})\b/)?.[1] ?? 0) });
/** Where the result is kept. Its days are not in it: the store may change them, the pictures stay. */
export const readKey = (leaflet) => `masoutis/paper/${leaflet.id}-v${VERSION}.json`;

const pad = (n) => String(n).padStart(2, '0');
/** yyyy-mm-dd (first and last day) → the moments an offer begins and ends in Athens. */
export const daysToTimes = (from, to) => {
  const [a, b] = [from, to].map((d) => d.split('-').map(Number));
  return { validFrom: athensTime(a[0], a[1], a[2]), validUntil: athensTime(b[0], b[1], b[2], 23, 59, 59) };
};
export const athensDay = (now = new Date()) => { const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now).split('-').map(Number); return `${y}-${pad(m)}-${pad(d)}`; };

/**
 * A leaflet that only shows things («Χριστουγεννιάτικη Κάβα 2026»: names and photos, no price).
 * It was read, there is a lot of print in it, and hardly an amount anywhere: nothing to import. A
 * reader that failed sees no words either, and that is a trouble, not this.
 */
export const withoutPrices = ({ pages }) => {
  const sum = (key) => pages.reduce((n, p) => n + p[key], 0);
  return !pages.some((p) => p.items.length) && sum('words') >= 100 * pages.length && sum('amounts') < pages.length;
};

/**
 * Why nothing of this leaflet may be used, [] when it read cleanly. A leaflet is judged as a
 * whole by its own arithmetic: prices ÷ sizes against the printed prices per kilo, the two
 * readers against each other, prices per kilo that stand under no price.
 */
export function troublesIn({ pages }) {
  const items = pages.flatMap((p) => p.items); const out = [];
  if (withoutPrices({ pages })) return out;
  const share = (n, of) => n / Math.max(1, of);
  if (items.length < 20) out.push(`only ${items.length} prices found`);
  const checked = items.filter((i) => i.proof != null); const wrong = checked.filter((i) => !i.proof);
  if (checked.length < 10) out.push(`only ${checked.length} prices can be checked against a price per kilo`);
  else if (share(wrong.length, checked.length) > 0.05) out.push(`${wrong.length} of ${checked.length} prices do not fit their price per kilo`);
  const both = items.filter((i) => i.english != null); const apart = both.filter((i) => !i.english);
  if (share(both.length, items.length) < 0.5) out.push(`the second reader saw only ${both.length} of ${items.length} prices`);
  else if (share(apart.length, both.length) > 0.06) out.push(`the two readers differ on ${apart.length} of ${both.length} prices`);
  const orphans = pages.reduce((n, p) => n + p.orphans, 0);
  if (share(orphans, items.length) > 0.05) out.push(`${orphans} prices per kilo stand under no price`);
  const named = items.filter((i) => i.name !== null && i.text && !i.unsure.length);
  if (share(named.length, items.length) < 0.75) out.push(`only ${named.length} of ${items.length} names are certain`);
  return out;
}

/** What was read of a leaflet, or an error that says why its offers cannot be used. file(): its bytes. */
export async function readingOf(leaflet, file) {
  let bytes;
  try { bytes = await file(); } catch (e) { throw new Error(`it has not been read yet (${e.message})`); }
  if (!Buffer.isBuffer(bytes)) throw new Error('what is kept of it is no file');
  const read = JSON.parse(bytes.toString('utf8'));
  if (read.troubles.length) throw new Error(`it was not read cleanly: ${read.troubles.join('; ')}`);
  // The days are the store's of today, not those of the day it was read.
  return { ...read, ...leaflet };
}
