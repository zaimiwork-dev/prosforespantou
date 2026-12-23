// The photos on a My Market product page that can show a barcode: every one of
// the gallery but the front (_E1) and the glamour shot (_EH). The back of the
// pack is _EB. Measured 2026-12-23: 19 of 22 packaged products have one, and
// 25 of 64 with a barcode we already knew gave a code: 21 the same, 2 the unit
// inside a double pack (lib/photo-barcode-rules holds those), 2 another code of
// the same product.
import { load as loadHtml } from 'cheerio';

const FRONT = /_(E1|EH)\.\w+$/i;

/** → { code, photos } — code: the item the page sells, the same as on its card. */
export function parseMyMarketPhotos(html) {
  const $ = loadHtml(html);
  const code = $('[data-add-to-cart-variant-value]').first().attr('data-add-to-cart-variant-value')?.trim() || null;
  const urls = $('[data-controller~="photoswipe"] a[href*="/images/styles/original/"]').map((_, a) => $(a).attr('href')).get()
    .map((u) => (u.startsWith('//') ? `https:${u}` : u));
  const back = (u) => (/_EB\.\w+$/i.test(u) ? 0 : 1);
  return { code, photos: [...new Set(urls)].filter((u) => !FRONT.test(u)).sort((a, b) => back(a) - back(b)) };
}
