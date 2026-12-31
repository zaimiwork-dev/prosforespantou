// How bazaar-online.gr is read: a list page by page, a card, an item's own page, and
// the home page's dates. What is an offer is decided in adapters/bazaar.mjs.
//
// The shop (OpenCart, server-rendered) prints on every card, in every department:
//   data-product-id="10114"      its own code of the item, stable
//   «Κωδικός: 8076802085738»     the barcode (weighed food has a number of 5 digits)
//   .label_proionfuladio         «ΠΡΟΪΟΝ ΦΥΛΛΑΔΙΟΥ»: it is in the leaflet that runs now
//   .label_tag[data-tag]         «Προσφορά», «1+1 ΔΩΡΟ», «Προϊόν Τηλεοπτικού», «Κοπής» …
//   .price-new + .price-old      a crossed-out price; else one price in .price_wrapper
//   .item_price_text             «Τελική τιμή», or «/Κιλό»: the price is of one kilo
//   .priceperkg                  «2,60€/Κιλό», «2,57€/Λίτρο», «1,58€/0.2 Κιλά»
//
// The leaflet's label is as good as a crossed-out price: 1,524 of its 1,765 items show
// one price only. Until 2026-12-24 those were read as regular prices.
//
// The pages of a list are ?page=N, 16 products each. The shop's robots.txt asks
// robots not to use limit=, sort= and order=, so we do not.

import { load as loadHtml } from 'cheerio';
import { parseHeaderDates } from './athens-dates.mjs';
import { normalizeBarcode } from './ingest-offers.mjs';
import { asksIfHuman, envInt, fetchWithBackoff, pace, sleep } from './polite-http.mjs';
import { sharpChainImage } from '../../lib/chain-images.ts';
import { shelfPack } from '../../lib/chain-names.ts';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';

export const SITE = 'https://www.bazaar-online.gr';
// Two entries of the shop's menu that are no departments. Nearly all of their items
// stand in the departments too: 11 of the leaflet's 1,765 did not on 2026-12-24.
/** «Φυλλάδιο»: the items with the leaflet's label. */
export const LEAFLET = 'proionta-fylladioy';
/** «Προσφορές»: those with a crossed-out price, in the leaflet or not. */
export const CROSSED_OUT = 'prosfores';
const COLLECTIONS = new Set([LEAFLET, CROSSED_OUT]);

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  Referer: `${SITE}/`,
};

/** «1,90€» → 1.9, «1.234,50 €» → 1234.5, «1,54€/0.2 Κιλά» → 1.54 */
export function parseEur(text) {
  const m = String(text ?? '').match(/(\d[\d.]*)(?:,(\d{1,2}))?\s*€/);
  return m ? parseFloat(`${m[1].replace(/\./g, '')}.${m[2] ?? '0'}`) : null;
}

const textOf = ($el) => $el.first().text().replace(/\s+/g, ' ').trim();

// «Creta Farms Εν Ελλάδι Πάριζα χωρίς Γλουτένη 200g ~ 10 φέτες», 11,29 € the kilo:
// what ten slices weigh is no pack size.
const SLICES = /[\s,]*\d+\s*(?:gr?|γρ)\.?\s*~\s*\d+\s*φέτες/i;
const GIFT = /^(\d{1,2})\s*\+\s*(\d{1,2})\s*δ[ώω]ρο$/i;

/**
 * One card. `price` is null for weighed food that is cut to order: its price stands
 * on the item's own page (readItemPrice). `labelled`: it wears «Προσφορά», which alone
 * proves nothing (the shop forgets to take it off).
 */
function readCard($card) {
  const chainItemcode = $card.attr('data-product-id');
  const $link = $card.find('h4 a').first();
  const shown = textOf($link);
  if (!chainItemcode || !shown) return null;

  const crossed = $card.find('.price-new').length > 0;
  const price = parseEur(textOf(crossed ? $card.find('.price-new') : $card.find('.price_wrapper')));
  const was = crossed ? parseEur(textOf($card.find('.price-old'))) : null;
  const weighed = $card.attr('data-zigizomeno') === '1';
  const perKilo = /κιλ/i.test(textOf($card.find('.item_price_text')));

  const tags = $card.find('.label_tag').get().map((el) => String(el.attribs?.['data-tag'] ?? '').trim());
  const inLeaflet = $card.find('.label_proionfuladio').length > 0;
  const gift = tags.map((t) => t.match(GIFT)).find(Boolean);

  let imageUrl = $card.find('.image img').first().attr('src') || $card.find('.image img').first().attr('data-src') || null;
  if (imageUrl?.startsWith('//')) imageUrl = `https:${imageUrl}`;
  // The shop's «no photo» picture is not a product photo (51 products showed it, 2026-12-02).
  if (imageUrl && /no[-_ ]?image|noimage|placeholder/i.test(imageUrl)) imageUrl = null;
  // The barcode is printed on the card; where it is not, the photo's file is named after it.
  const digits = [textOf($card.find('.knns-model-value')), imageUrl?.split('/').pop() ?? ''].map((t) => t.match(/(?<!\d)\d{8,14}(?!\d)/)?.[0]).find(Boolean);

  return {
    chainItemcode: String(chainItemcode),
    url: $link.attr('href') || null,
    // A pack the way the other stores write it: «7Up 330mlx6» → «7Up 6x330ml»,
    // proven by the card's own «2,57€/Λίτρο».
    name: weighed ? shown.replace(SLICES, '').trim() || shown : shelfPack(shown, price, parseEur(textOf($card.find('.priceperkg')))),
    brand: textOf($card.find('.manufacturer_link')) || null,
    price: price > 0 ? price : null,
    // Guard against a crossed-out price that is not higher.
    originalPrice: price > 0 && was > price ? was : null,
    perKilo,
    weighed,
    gift: gift ? `${gift[1]}+${gift[2]} Δώρο` : null,
    inLeaflet,
    /** One of the week's «τηλεοπτικές προσφορές»: they end before the leaflet does. */
    onTv: tags.includes('Προϊόν Τηλεοπτικού'),
    labelled: tags.includes('Προσφορά'),
    barcode: normalizeBarcode(digits),
    // The 1200 px original, not the 264 px copy (lib/chain-images).
    imageUrl: sharpChainImage(imageUrl),
  };
}

/** The cards of one page of a list, how many products the list holds and on how many pages. */
export function readPage(html) {
  const $ = loadHtml(html);
  const cards = $('.product-thumb[data-product-id]').get().map((el) => readCard($(el))).filter(Boolean);
  // «Εμφάνιση 17 έως 32 από 1.765 (111 Σελ.)»
  const m = $('body').text().replace(/\s+/g, ' ').match(/Εμφάνιση [\d.]+ έως [\d.]+ από ([\d.]+) \((\d+) Σελ/);
  return { cards, total: m ? parseInt(m[1].replace(/\./g, ''), 10) : null, pages: m ? parseInt(m[2], 10) : null };
}

// No card has a date. The shop writes them into the file names of its home page's
// banners, the same ones the pictures print, and has done so since 2024 (web archive):
//   «FYLLADIO 17. 15.12.2026-05.01.2027 PRODUCTS BANNERS2-1318x237.jpg»  «ΤΕΥΧΟΣ 17 / 2026, 15 ΔΕΚ - 05 ΙΑΝ»
//   «Bazaar Site banners 21.12-27.12.20262-307x520.jpg»                  «τηλεοπτικές προσφορές 21-27 Δεκεμβρίου»
const DAYS = /(\d{2})\.(\d{2})(?:\.(\d{4}))?\s*-\s*(\d{2})\.(\d{2})(?:\.(\d{4}))?/;
const slugOf = (url) => String(url ?? '').split(/[?#]/)[0].split('/').pop();

/**
 * The days that run now, by the home page: { leaflet, tv } as { validFrom, validUntil }
 * or null (no such banner, not begun, over), and `tvItems`, the items a TV banner
 * opens. Of two that both run now the one that ends first counts.
 */
export function readPeriods(html, now = new Date()) {
  const $ = loadHtml(html);
  const found = { leaflet: null, tv: null, tvItems: new Set() };
  $('img').each((_, img) => {
    const src = ($(img).attr('data-src') || $(img).attr('src') || '').replace(/%20/g, ' ');
    const name = src.split('/').pop();
    const kind = /^FYLLADIO\b/i.test(name) ? 'leaflet' : /^Bazaar Site banners\b/i.test(name) ? 'tv' : null;
    const m = kind && name.match(DAYS);
    if (!m) return;
    const day = (d, mm, y) => `${d}/${mm}${y ? `/${y}` : ''}`;
    const days = parseHeaderDates(`${day(m[1], m[2], m[3])} - ${day(m[4], m[5], m[6])}`, now);
    if (!days || new Date(days.validFrom) > now || new Date(days.validUntil) < now) return;
    if (!found[kind] || days.validUntil < found[kind].validUntil) found[kind] = days;
    const slug = slugOf($(img).closest('a').attr('href'));
    if (kind === 'tv' && slug && !COLLECTIONS.has(slug)) found.tvItems.add(slug);
  });
  return found;
}

/** Does a TV banner that runs now open this item's own page? */
export const onTvBanner = (card, { tvItems }) => tvItems.has(slugOf(card.url));

/** The days of one card's offer, or null: a TV offer has the week's, the leaflet's items the leaflet's. */
export function periodOf(card, periods) {
  if (card.onTv || onTvBanner(card, periods)) return periods.tv;
  return card.inLeaflet ? periods.leaflet : null;
}

/** The departments in the home page's menu. */
export function departmentsOf(html) {
  const slugs = [...html.matchAll(/<li class="dropdown level-1"[^>]*>\s*<a href="https:\/\/www\.bazaar-online\.gr\/([a-z0-9-]+)"/g)].map((m) => m[1]);
  return [...new Set(slugs)].filter((slug) => !COLLECTIONS.has(slug));
}

/** The price on an item's own page, «7,70€ /Κιλό», for the cards that show none. */
export function readItemPrice(html) {
  const $ = loadHtml(html);
  const $section = $('.product_sidebar .price_section').first();
  const price = parseEur(textOf($section.find('.new_price')));
  if (!(price > 0)) return null;
  const was = parseEur(textOf($section.find('.old_price')));
  return { price, originalPrice: was > price ? was : null, perKilo: /κιλ/i.test(textOf($section.find('.product_item_price_text'))) };
}

/** What the card says beside its price: «1+1 Δώρο», «Το κιλό», both or nothing. */
export const cardNote = ({ gift, perKilo }) => (perKilo ? withUnitNote(gift, PER_KILO_NOTE) : gift);

/** The shop asked «are you a robot» (polite-http asksIfHuman): the whole reading ends. */
export class Refused extends Error {}

export async function fetchPage(url, label) {
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label: `Bazaar ${label}`, retries: 1 });
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const html = await res.text();
  if (asksIfHuman(html)) throw new Refused(`${label}: the shop asks «are you a robot»`);
  return html;
}

// Too many requests in a row and the shop answers with a page without products:
// wait and ask again, never take it for the end of the list.
const BLOCK_COOLDOWN_MS = envInt('BLOCK_COOLDOWN_MS', 30000);
const BLOCK_RETRIES = envInt('BLOCK_RETRIES', 4);

class StayedEmpty extends Error {}

/** The home page with its menu. It too can come back empty (30 and 31/12/2026, both at 04:22): then it is asked again. */
export async function readHome(fetcher = fetchPage, { waitMs = BLOCK_COOLDOWN_MS, retries = BLOCK_RETRIES } = {}) {
  for (let attempt = 1; ; attempt++) {
    const html = await fetcher(`${SITE}/`, 'home page');
    if (departmentsOf(html).length) return html;
    const got = `${html.length} letters, «${html.match(/<title>([^<]*)/)?.[1].trim() ?? 'no title'}»`;
    if (attempt > retries) throw new Error(`No Bazaar departments found in the menu (${got})`);
    console.log(`   home page without a menu (${got}), asking again in ${waitMs / 1000}s (${attempt}/${retries})`);
    await sleep(waitMs);
  }
}

async function readListPage(slug, page, fetcher) {
  const url = page === 1 ? `${SITE}/${slug}` : `${SITE}/${slug}?page=${page}`;
  for (let attempt = 1; ; attempt++) {
    const read = readPage(await fetcher(url, `${slug} page ${page}`));
    if (read.cards.length) return read;
    if (attempt > BLOCK_RETRIES) throw new StayedEmpty(`${slug} page ${page} stayed empty`);
    console.log(`\n   ${slug} page ${page}: no products, asking again in ${BLOCK_COOLDOWN_MS / 1000}s (${attempt}/${BLOCK_RETRIES})`);
    await sleep(BLOCK_COOLDOWN_MS);
  }
}

/**
 * Every card of one department, page by page. It never throws: what was read until a
 * page failed is returned with `problem` saying why it is not everything. `refused`:
 * no other list should be asked for. `empty`: the shop shows nothing on it at all.
 * No problem = we saw at least 95 % of the products the shop says the list holds
 * (they change places while we read). Without the shop's count that is unknown.
 */
export async function walkList(slug, { paceMs = 1500, jitterMs = 800, maxPages = 400, limit = Infinity, fetcher = fetchPage } = {}) {
  const cards = new Map();
  let total = null;
  try {
    for (let page = 1, pages = 1; page <= pages; page++) {
      if (page > maxPages) throw new Error(`${slug} has ${pages} pages, ${maxPages} were read`);
      if (page > 1) await pace(paceMs, jitterMs);
      const read = await readListPage(slug, page, fetcher);
      // The list may grow or shrink while we read it: the newest count stands.
      total = read.total ?? total;
      pages = read.pages ?? pages;
      for (const c of read.cards) if (!cards.has(c.chainItemcode)) cards.set(c.chainItemcode, c);
      process.stdout.write(`\r   ${slug} page ${page}/${pages}: ${cards.size} of ${total ?? '?'}   `);
      if (cards.size >= limit) throw new Error(`${slug}: stopped at ${cards.size} products (LIMIT)`);
    }
    if (total == null) throw new Error(`${slug}: the shop's own count is not on the page`);
    if (cards.size < total * 0.95) throw new Error(`${slug}: ${cards.size} of ${total} products`);
    console.log('');
    return { cards: [...cards.values()], total, problem: null, refused: false, empty: false };
  } catch (e) {
    console.log(`\n   ⚠️ ${e.message}`);
    return { cards: [...cards.values()], total, problem: e.message, refused: e instanceof Refused, empty: e instanceof StayedEmpty && !cards.size };
  }
}

/**
 * The cards that show no price (food cut to order) with the one of their own page.
 * What has none there either is left out. `problem`: a page could not be read.
 */
export async function withPrices(cards, { paceMs = 1500, jitterMs = 800, fetcher = fetchPage } = {}) {
  const priced = cards.filter((c) => c.price);
  const open = cards.filter((c) => !c.price && c.url);
  let found = 0;
  let problem = null;
  for (const card of open) {
    try {
      await pace(paceMs, jitterMs);
      const own = readItemPrice(await fetcher(card.url, `item ${card.chainItemcode}`));
      if (!own) continue;
      priced.push({ ...card, ...own });
      found++;
    } catch (e) {
      problem = e.message;
      console.log(`   ⚠️ ${e.message}`);
      if (e instanceof Refused) break;
    }
  }
  if (open.length) console.log(`   ${open.length} items show their price only on their own page (cut to order), read for ${found}`);
  return { cards: priced, problem };
}
