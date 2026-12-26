// Product cards on mymarket.gr list pages: one reader for the offers adapter
// and the full catalog.
//
// Rewritten 2026-12-22 after a comparison with the live pages. The two readers
// before it had four mistakes:
//   - Every card holds a hidden <dialog> with the OTHER products of its
//     promotion. Prices and codes were read from inside it: feta, bacon and
//     ΦΑΓΕ Τρικαλινό all became one Gouda and were dropped as duplicates.
//   - Food sold by weight on SUPER ΤΙΜΗ (meat, cheese, fruit) has no
//     `is-on-offer` row, so it was skipped (47 of 350 cards on ten pages).
//   - «Βασική τιμή», the regular price the store prints on nearly every SUPER
//     ΤΙΜΗ card, was not read: 5,427 of 5,976 offers had no «before» price.
//   - On «1+1» the price of the whole set («3,14€ Αρχ. τιμή σετ») was taken as
//     the item's «before» price: «1,57 € from 3,14 €».
// And the catalog took the price from the analytics field, which for food by
// weight is the price of the first step (250 g), not of the kilo.
//
// A card:
//   .selling-unit-row .teaser-display-price   the big price; per KILO for food by weight
//   .measure-label-wrapper                    «3,98€ Βασική τιμή», «11,16€ Τιμή κιλού»,
//                                             «10,25€ Αρχ. τιμή κιλού», «8,20€ Τελ. τιμή κιλού»,
//                                             «2,42€ Αρχ. τιμή», «3,14€ Αρχ. τιμή σετ (1,57€ X 2)»,
//                                             «2,79€ Χαμηλότερη τιμή 30 ημερών»
//   .offer-note                               «SUPER ΤΙΜΗ», «-20%», «1+1 Δώρο», «ΠΡΟΣΦΟΡΑ»
//   .teaser-badge--web-only                   «WEB ONLY»: sold by the e-shop, on no shelf (3 of 782 offers, 2026-12-24)
import { load as loadHtml } from 'cheerio';
import { giftOffer, packFromStorePrice, statesSize } from '../../lib/offer-unit.ts';
import { euros } from './greek-number.mjs';

const same = (a, b) => a != null && b != null && Math.abs(a - b) < 0.006;
const PER_KILO_NAME = /τιμ[ήη]\s+κιλο[ύυ]/i;
const OFFER_NOTE = /super|μ[όο]νο|δ[ώω]ρ|προσφ|χαμηλ|%|\d\s*\+\s*\d/i;

function readLabels($, $art) {
  const l = {};
  $art.find('.measure-label-wrapper').each((_, w) => {
    const t = $(w).text().replace(/\s+/g, ' ').trim();
    const v = euros(t);
    if (v == null || v <= 0) return;
    if (/Βασική τιμή/i.test(t)) l.base = v;
    else if (/Χαμηλότερη τιμή/i.test(t)) l.lowest30 = v;
    else if (/Αρχ\. τιμή σετ/i.test(t)) l.setWas = v;
    else if (/Τελ\. τιμή σετ/i.test(t)) l.setNow = v;
    else if (/Αρχ\. τιμή\s*$/i.test(t)) l.was = v;
    else if (/Τελ\. τιμή\s*$/i.test(t)) l.now = v;
    else if (/Αρχ\. τιμή κιλού/i.test(t)) l.kiloWas = v;
    else if (/(?:Τελ\. )?τιμή κιλού/i.test(t)) l.kiloNow = v;
    else if (/(?:Τελ\. )?τιμή λίτρου/i.test(t) && !/Αρχ\./i.test(t)) l.litreNow = v;
  });
  return l;
}

// The regular price the store prints beside the price paid, or null.
function readBasePrice($, $art, price, l, perKilo) {
  const struck = euros($art.find('span.line-through').first().text());
  const printed = l.base
    ?? (l.was != null && same(l.now, price) ? l.was : null)
    ?? (perKilo ? l.kiloWas : null)
    ?? struck;
  // Under 2 % is rounding, over 95 % a misread.
  return printed != null && printed > price * 1.01 && price > printed * 0.05 ? printed : null;
}

/**
 * [{ sku, name, brand, category, price, perKilo, pack, basePrice, lowest30, note, isSet, onOffer, webOnly, imageUrl, url }]
 * price is the big price of the card (per kilo when perKilo). basePrice is null
 * on «1+1»: one piece costs what it always did, the offer is the free one.
 * pack: «4x35gr» when the printed kilo price proves what the name leaves open.
 */
export function parseMyMarketCards(html) {
  const $ = loadHtml(html);
  const bySku = new Map();
  $('article[data-google-analytics-item-value]').each((_, el) => {
    const $art = $(el);
    let analytics;
    try {
      analytics = JSON.parse($art.attr('data-google-analytics-item-value') || '');
    } catch {
      return;
    }
    const name = String(analytics?.name ?? '').replace(/\s+/g, ' ').trim();
    if (!name) return;
    $art.find('dialog').remove();

    // The id of the cart form stays the same between page draws.
    const sku = $art.find('[data-add-to-cart-variant-value]').first().attr('data-add-to-cart-variant-value')
      || $art.attr('data-id') || String(analytics.id ?? '');
    if (!sku || bySku.has(sku)) return;

    const l = readLabels($, $art);
    const $price = $art.find('.selling-unit-row .teaser-display-price').first();
    const whole = $price.find('.teaser-display-price-whole').first().text().trim();
    const frac = $price.find('.teaser-display-price-fraction').first().text().trim();
    let price = whole ? euros(`${whole},${frac || '00'}`) : null;
    const saysKilo = PER_KILO_NAME.test(name);
    if (saysKilo && l.kiloNow != null) price = l.kiloNow;
    // The analytics price only where it can be nothing but the pack's.
    if (!(price > 0) && !saysKilo && statesSize(name)) price = euros(analytics.price);
    if (!(price > 0)) return;

    const perKilo = same(l.kiloNow, price) && (saysKilo || !statesSize(name));
    const $note = $art.find('.offer-note').filter((__, n) => !($(n).attr('class') || '').includes('placeholder')).first();
    const note = $note.text().replace(/\s+/g, ' ').trim() || null;
    const isSet = l.setNow != null || /\d\s*\+\s*\d/.test(note ?? '');
    const basePrice = isSet ? null : readBasePrice($, $art, price, l, perKilo);

    // On «1+1» the printed kilo price is that of the set.
    const gift = giftOffer(name, note);
    const printed = l.kiloNow != null ? { per: 'κιλό', value: l.kiloNow } : l.litreNow != null ? { per: 'λίτρο', value: l.litreNow } : null;
    const pack = perKilo ? null : packFromStorePrice(name, gift ? (price * gift.pay) / gift.take : price, printed);

    let imageUrl = $art.find('picture img').first().attr('src')
      || $art.find('picture source').first().attr('srcset')?.split(/\s+/)[0]
      || $art.find('img').first().attr('src') || null;
    if (imageUrl?.startsWith('//')) imageUrl = `https:${imageUrl}`;

    bySku.set(String(sku), {
      sku: String(sku),
      name,
      brand: analytics.brand?.trim() || null,
      category: (analytics.category3 || analytics.category2 || analytics.category || '').trim() || null,
      price, perKilo, pack, basePrice, lowest30: l.lowest30 ?? null, note, isSet,
      onOffer: basePrice != null || isSet || OFFER_NOTE.test(note ?? '')
        || $art.find('.selling-unit-row.is-on-offer').length > 0,
      webOnly: $art.find('.teaser-badge--web-only').length > 0,
      imageUrl,
      url: $art.find('a[href]').first().attr('href') || null, // the product page
    });
  });
  return [...bySku.values()];
}
