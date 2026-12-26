// The barcode Lidl writes on a product's own page. Its search data has none, so
// until 2026-12-24 no Lidl product was compared with another store. Of 626 pages
// 220 state exactly one universal barcode, and 59 of those are products other
// stores sell too (Lavazza 250 g, Ζαγόρι 6x1,5 L; all 59 pairs read by eye).
//
// Several barcodes on one page are flavours, or an old and a new pack: none of them
// is THE product's, so none is kept (118 pages).
//
// A page is read once and asked again after a month. What was read when stands in
// scraper_state «lidl.page-codes»; a barcode found goes to item_barcodes (source
// «lidl»), where the nightly links and folds pick it up.
import { isUniversalGtin } from '../../lib/gtin.ts';
import { recordItemBarcodes } from './item-barcodes.mjs';
import { ORIGIN, UA, productId } from './lidl-eshop.mjs';
import { fetchWithBackoff, pace } from './polite-http.mjs';

const KEY = 'lidl.page-codes';
export const PAGES_PER_RUN = 300;
export const ASK_AGAIN_DAYS = 30;
const FORGET_DAYS = 120; // a product Lidl no longer lists
const FAILURES_TO_STOP = 5;

/** The universal barcodes the page states for this product (schema.org Product with its number as sku). */
export function barcodesOnPage(html, id) {
  const codes = new Set();
  for (const [, text] of String(html ?? '').matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(text); } catch { continue; }
    for (const block of [data].flat()) {
      if (block?.['@type'] !== 'Product' || String(block.sku) !== String(id)) continue;
      for (const code of [block.gtin13 ?? block.gtin ?? []].flat()) if (isUniversalGtin(code)) codes.add(String(code));
    }
  }
  return [...codes];
}

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** The pages to read now: never read ones first, then those read longest ago. `read`: product → day. */
export function pagesToRead(ids, read, today, max = PAGES_PER_RUN) {
  return ids
    .filter((id) => !read[id] || daysBetween(read[id], today) >= ASK_AGAIN_DAYS)
    .sort((a, b) => (read[a] ?? '').localeCompare(read[b] ?? ''))
    .slice(0, max);
}

async function fetchPage(product) {
  const res = await fetchWithBackoff(ORIGIN + product.canonicalPath, { headers: { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9' } }, { label: `Lidl page ${productId(product)}`, retries: 1 });
  if (res.status === 404) return ''; // gone: read, nothing on it
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/**
 * Reads the pages that are due. Returns { found: product → its one barcode, read:
 * the new memory, stats }. A failure is not remembered; five in a row end it, and
 * the next run goes on from there.
 */
export async function readPageCodes(products, read, today, { page = fetchPage, wait = () => pace(400), max = PAGES_PER_RUN } = {}) {
  const byId = new Map(products.filter((p) => String(p.canonicalPath ?? '').startsWith('/p/')).map((p) => [String(productId(p)), p]));
  const memory = Object.fromEntries(Object.entries(read).filter(([, day]) => daysBetween(day, today) < FORGET_DAYS));
  const found = new Map();
  const stats = { due: 0, read: 0, one: 0, several: 0, none: 0, failed: 0, stopped: null };
  const due = pagesToRead([...byId.keys()], memory, today, max);
  stats.due = due.length;
  let inARow = 0;
  for (const id of due) {
    try {
      const codes = barcodesOnPage(await page(byId.get(id)), id);
      memory[id] = today;
      stats.read++;
      stats[codes.length === 1 ? 'one' : codes.length ? 'several' : 'none']++;
      if (codes.length === 1) found.set(id, codes[0]);
      inARow = 0;
    } catch (e) {
      stats.failed++;
      if (++inARow >= FAILURES_TO_STOP) { stats.stopped = e.message; break; }
    }
    await wait();
  }
  return { found, memory, stats };
}

/** The memory of earlier runs: { product: «2026-12-24» }. */
export async function loadPagesRead(prisma) {
  const row = await prisma.scraperState.findUnique({ where: { key: KEY } });
  try { return JSON.parse(row?.value ?? '{}') ?? {}; } catch { return {}; }
}

/** Saves what the pages said, first the barcodes: a run that dies between the two reads those pages again. */
export async function savePageCodes(prisma, { found, memory, stats }, nameOf) {
  const saved = await recordItemBarcodes(prisma, [...found].map(([id, barcode]) => ({
    source: 'lidl', chain: 'lidl', sourceItemId: id, name: nameOf(id), barcode, chainItemcode: id, matchedVia: 'source',
  })));
  const value = JSON.stringify(memory);
  const note = stats.stopped ? `stopped: ${stats.stopped}` : null;
  await prisma.scraperState.upsert({ where: { key: KEY }, update: { value, note }, create: { key: KEY, value, note } });
  return saved.rows;
}
