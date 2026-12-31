// Product cards on sklavenitis.gr list pages — one parser for the offers
// adapter and the full catalog.
//
// 2026-12 redesign (both runs scraped 0 items from 12-05): `data-productsku`,
// `h4.product__title`, `.product_prices` and `main-price--previous` are gone.
// A card is now `div.product`:
//   a.product__title           href «/katigories/<dept>/<sub>/…/<slug>-<SKU>/», name as text
//   .product__img img          «/images/320x320/1/jpg/files/products/<SKU>/0.jpg»
//   .priceProduct [data-price] the price paid («Τελική τιμή»); class offerPrice on an offer
//                              its .suffix says what the price is for: «/κιλό», «/τεμ.», «/συσκ.»
//   .priceContainer__detail    on an offer: «Βασική Τιμή: 4,20€» (the regular price)
//                              and «Χαμηλότερη Τιμή 30 ημερών: 2,35€»
//   …__price--init             the other way it prints the regular price: «Αρχική τιμή 0,90€»
//                              struck through before the new one (all fresh food; missed
//                              until 2026-12-22, so 113 offers showed no «before» price)
//   .priceAnagogis             price per kilo / litre / piece (may hold an «Αρχική» too)
//   .product__description      «1 συσκευασία = περίπου 1,2kg», «1kg = περίπου 3τεμ»
// The SKU is the same number as before (checked 12-07: all 30 on the offers
// page were codes we already held). The old layout is still read as a fallback.
import { load as loadHtml } from 'cheerio';
import { PER_KILO_NOTE, PER_PIECE_NOTE, statesSize } from '../../lib/offer-unit.ts';
import { euros } from './greek-number.mjs';

// A code may end in letters: one product sold in several designs gets
// «1489920santa», «1489920penguin», «1222608blue» … — each is its own item, and
// our mappings already store them that way. Dropping the letters lost them
// (6 of 30 cards on one offers page, 2026-12-07).
const SKU_IN_HREF = /-(\d{4,}[a-z]*)\/?(?:[?#].*)?$/;
const SKU_IN_IMAGE = /\/files\/products\/(\d{4,}[a-z]*)\//;

const FRESH = /\/(?:freska-froyta-lachanika|fresko-kreas|fresko-psari-thalassina)\//;

/**
 * What a card's price is for, when its name does not say: «Το κιλό», «Το
 * τεμάχιο», «Συσκ. ~1,2kg». Only from what the store prints; a pack's weight
 * also has to agree with the store's own price per kilo. Null = nothing to add.
 */
export function saleNote({ name, price, per, unit, about, href }) {
  if (per === 'κιλό') return PER_KILO_NOTE;
  if (statesSize(name)) return null;
  const pack = about?.match(/^1\s*(?:συσκευασία|συσκ\.?|τεμάχιο|τεμ\.?)\s*=\s*περίπου\s*(\d+(?:,\d+)?)\s*(kg|g|κιλά|κιλό)$/i);
  if (pack && /€\/κιλό$/.test(unit ?? '')) {
    const kilos = parseFloat(pack[1].replace(',', '.')) / (pack[2] === 'g' ? 1000 : 1);
    const perKilo = euros(unit);
    if (kilos > 0 && Math.abs(price / kilos - perKilo) <= 0.05 * perKilo) return `Συσκ. ~${pack[1]}${pack[2] === 'g' ? 'g' : 'kg'}`;
  }
  // Said only where it is a real question: a lettuce, not a toothbrush.
  return per === 'τεμ.' && FRESH.test(href ?? '') ? PER_PIECE_NOTE : null;
}

// The prices, the same on a card and on the item's own page; null without a price.
function readPrices($, $box) {
  const $price = $box.find('.priceProduct [data-price]').first();
  const price = euros($price.attr('data-price') || $price.text());
  if (!price || price <= 0) return null;
  let basePrice = null;
  let lowest30 = null;
  $box.find('.priceContainer__detail').each((__, d) => {
    const t = $(d).text().replace(/\s+/g, ' ');
    if (/Βασική\s+Τιμή/i.test(t)) basePrice = euros(t.split(':').pop());
    else if (/Χαμηλότερη\s+Τιμή/i.test(t)) lowest30 = euros(t.split(':').pop());
  });
  if (basePrice == null) {
    const $was = $box.find('.priceProduct .priceContainer__price--init').first();
    if (/Αρχική\s+τιμή/i.test($was.text())) basePrice = euros($was.text().replace(/Αρχική\s+τιμή/i, ''));
  }
  return {
    price,
    per: $price.find('.suffix').text().replace(/[/\s]+/g, '') || null,
    basePrice: basePrice != null && basePrice > price ? basePrice : null,
    lowest30,
    unit: $box.find('.priceAnagogis .priceContainer__price:not(.priceContainer__price--init)').first().text()
      .replace(/Τιμή αναγωγής/i, '').replace(/\s+/g, ' ').trim() || null,
    onOffer: $price.hasClass('offerPrice') || basePrice != null,
  };
}

/**
 * The item's own page: its prices, soldOut and code; null when this is no page of an item.
 * A sold-out item leaves every list and keeps its page, price and offer
 * (22 of 22 read on 2026-12-31: lib/off-the-list).
 */
export function parseSklavenitisPage(html) {
  const $ = loadHtml(html);
  const sku = $('link[rel="canonical"]').attr('href')?.match(SKU_IN_HREF)?.[1];
  const prices = readPrices($, $('.productPage__info').first());
  return sku && prices ? { sku, ...prices, soldOut: html.includes('schema.org/OutOfStock') } : null;
}

/**
 * [{ sku, name, href, price, per, basePrice, lowest30, unit, about, imageUrl, onOffer }]
 * per is what the price is for, as printed («κιλό», «τεμ.», «συσκ.»). imageUrl is as the page gives it (absolute when site is passed); the
 * callers pick their own size. basePrice is only set when it is above price.
 */
export function parseSklavenitisCards(html, { site = '' } = {}) {
  const $ = loadHtml(html);
  const out = [];
  const absolute = (u) => {
    if (!u) return null;
    if (u.startsWith('//')) return `https:${u}`;
    if (u.startsWith('/') && site) return site + u;
    return u;
  };

  // New layout.
  $('a.product__title').each((_, a) => {
    const $a = $(a);
    const $card = $a.closest('div.product');
    if (!$card.length) return;
    const name = $a.text().replace(/\s+/g, ' ').trim();
    const href = $a.attr('href') || '';
    const $img = $card.find('.product__img img').first();
    const rawImg = $img.attr('src') || $img.attr('data-src') || null;
    const sku = href.match(SKU_IN_HREF)?.[1] ?? rawImg?.match(SKU_IN_IMAGE)?.[1] ?? null;
    const prices = readPrices($, $card);
    if (!name || !sku || !prices) return;
    const about = $card.find('.product__description').first().text().replace(/\s+/g, ' ').trim() || null;
    let imageUrl = absolute(rawImg);
    if (imageUrl && imageUrl.includes('hourglass')) imageUrl = null; // lazy-load placeholder
    out.push({ sku: String(sku), name, href, about, imageUrl, ...prices });
  });

  // Old layout (before 2026-12): the wishlist icon carried data-productsku.
  if (out.length === 0) {
    $('[data-productsku]').each((_, el) => {
      const $el = $(el);
      const sku = $el.attr('data-productsku');
      if (!sku) return;
      let $root = null;
      $el.parentsUntil('body').each((__, p) => {
        const $p = $(p);
        if ($p.find('h4.product__title').length === 1 && $p.find('.product_prices').length >= 1) { $root = $p; return false; }
        return undefined;
      });
      if (!$root) return;
      const $a = $root.find('h4.product__title a').first();
      const name = $a.text().trim();
      const $price = $root.find('.product_prices .price').first();
      const price = euros($price.attr('data-price') || $price.text());
      if (!name || !price || price <= 0) return;
      const $img = $root.find('.product__figure img').first();
      let imageUrl = absolute($img.attr('src') || $img.attr('data-src') || null);
      if (imageUrl && imageUrl.includes('hourglass')) imageUrl = null;
      out.push({
        sku: String(sku), name, href: $a.attr('href') || '', price, per: null, about: null, basePrice: null, lowest30: null,
        unit: $root.find('.priceKil').first().text().replace(/\s+/g, ' ').trim() || null,
        imageUrl, onOffer: $root.find('.main-price--previous').length > 0,
      });
    });
  }

  const bySku = new Map();
  for (const it of out) if (!bySku.has(it.sku)) bySku.set(it.sku, it);
  return [...bySku.values()];
}
