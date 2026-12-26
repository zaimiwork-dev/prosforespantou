// Lidl's printed leaflets as its website publishes them (2026-12-24): a list with a
// link to each, and of each a record with its days, its PDF and a picture of every
// page. The site's own leaflet viewer reads the same record.
//
// Only the weekly ones are read. The Christmas booklets hold for six weeks, name no days
// and are printed long before: on 24 December the gratin was 3,59 € there and 2,95 € in
// the shops, the honey cookies 7,49 € and 6,65 €.
import { athensTime } from './athens-dates.mjs';
import { ORIGIN, UA } from './lidl-eshop.mjs';
import { fetchWithBackoff, pace } from './polite-http.mjs';

const LIST = `${ORIGIN}/c/fylladio-lidl/s10020481`;
const RECORD = 'https://endpoints.leaflets.schwarz/v4/flyer?region_id=0&region_code=0&flyer_identifier=';
const FILES = /^https:\/\/[\w.-]+\.schwarz\//;

/** One file of Lidl's as bytes; throws when it does not come. */
export async function download(url) {
  if (!url.startsWith(`${ORIGIN}/`) && !FILES.test(url)) throw new Error(`not a file of Lidl's: ${url}`);
  const res = await fetchWithBackoff(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9', Referer: `${ORIGIN}/` } }, { label: url.slice(0, 90), timeoutMs: 90_000 });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The leaflets the list links to: «23-12-lidl-food-nonfood», «noma». */
export const flyerIds = (html) => [...new Set([...html.matchAll(/\/l\/el\/fyladia\/([\w%-]+)\//g)].map((m) => decodeURIComponent(m[1])))];

const WEEKLY = 16 * 864e5; // they hold for 8 to 11 days, the Christmas booklets for 47 and 50
/** A leaflet's record → { from, until, pdf, pictures: [the address of each page's] }; null for one that is not weekly. */
export function weekly(flyer) {
  const day = (text, ...clock) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text ?? '');
    return m && athensTime(Number(m[1]), Number(m[2]), Number(m[3]), ...clock);
  };
  const from = day(flyer?.offerStartDate, 0, 0, 0);
  const until = day(flyer?.offerEndDate, 23, 59, 59);
  if (!from || !until || until < from || until - from > WEEKLY || !flyer.pdfUrl) return null;
  return { from, until, pdf: flyer.pdfUrl, pictures: (flyer.pages ?? []).map((p) => p.zoom ?? null) };
}

/** The weekly leaflets that hold now, [{ name, from, until, pdf, pictures }]. */
export async function flyersNow(now) {
  const ids = flyerIds((await download(LIST)).toString('utf8'));
  if (!ids.length) throw new Error('no leaflet is linked on Lidl\'s list of leaflets');
  const found = [];
  for (const name of ids) {
    const { flyer } = JSON.parse((await download(RECORD + encodeURIComponent(name))).toString('utf8'));
    const leaflet = weekly(flyer);
    if (leaflet && leaflet.from <= now && now <= leaflet.until) found.push({ name, ...leaflet });
    await pace(400);
  }
  return found;
}
