// What an offer page tells Google and the link previews (Viber, Facebook). They
// keep it for weeks, so it follows the page's own rules: no percent the store did
// not give, no end date we made up, and nothing on sale once the offer has ended.
import { formatPrice } from '@/lib/format-price';
import { formatFullDate, expiryInfo, isEnded } from '@/lib/expiry-label';
import { nameWithNote } from '@/lib/sticker';
import { offerCategory } from '@/lib/display-category';
import { isPaidAtTheTill } from '@/lib/offer-kinds';

export function offerDescription(offer, storeName, nowMs = Date.now()) {
  const title = `${nameWithNote(offer.productName, offer.description)} στα ${storeName}.`;
  if (isEnded(offer, nowMs)) return `${title} Η προσφορά έχει λήξει.`;
  const percent = offer.discountPercent > 0 ? ` (${offer.discountPercent}% έκπτωση)` : '';
  // Only an end date the store published.
  const until = offer.datesFromSource && offer.validUntil ? ` έως ${formatFullDate(offer.validUntil)}` : '';
  return `${title} Τιμή: ${formatPrice(offer.discountedPrice)}${percent}${until}.`;
}

/**
 * schema.org Product with the price anyone can pay in the store today, or null:
 * an ended offer, one that has not started, and a price for members or the e-shop
 * alone are not «in stock at this price».
 */
export function offerJsonLd(offer, storeName, url, nowMs = Date.now()) {
  if (isEnded(offer, nowMs) || expiryInfo(offer, nowMs).upcoming || !isPaidAtTheTill(offer.offerType)) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: nameWithNote(offer.productName, offer.description),
    description: offer.description || undefined,
    image: offer.imageUrl ? [offer.imageUrl] : undefined,
    category: offerCategory(offer),
    offers: {
      '@type': 'Offer',
      price: offer.discountedPrice,
      priceCurrency: 'EUR',
      availability: 'https://schema.org/InStock',
      priceValidUntil: offer.datesFromSource && offer.validUntil ? new Date(offer.validUntil).toISOString() : undefined,
      seller: { '@type': 'Organization', name: storeName },
      url,
    },
  };
}

/** JSON for a <script> tag: a store's text with «</script>» in it must not close the tag. */
export const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
