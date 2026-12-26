import { describe, expect, it } from 'vitest';
import { offerDescription, offerJsonLd, scriptJson } from './offer-seo';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const offer = {
  id: 'o1', productName: 'Φέτα ΠΟΠ 400g', description: null, category: 'Dairy & Eggs', offerType: null,
  discountedPrice: 3.2, originalPrice: 4, discountPercent: 20, isActive: true, datesFromSource: true,
  // The last moment of 31/12 in Athens.
  validFrom: '2026-12-20T22:00:00Z', validUntil: '2026-12-31T21:59:59Z', imageUrl: null,
};
const jsonLd = (o) => offerJsonLd({ ...offer, ...o }, 'ΑΒ', 'https://x/offer/o1', NOW);

describe('offerDescription', () => {
  it('says the price, the store’s percent and its end date', () => {
    expect(offerDescription(offer, 'ΑΒ', NOW).replace(/\u00a0/g, ' ')).toBe('Φέτα ΠΟΠ 400g στα ΑΒ. Τιμή: 3,20 € (20% έκπτωση) έως 31/12/2026.');
  });

  it('a «ΜΟΝΟ» offer has no percent: never «null% έκπτωση»', () => {
    const text = offerDescription({ ...offer, discountPercent: null, originalPrice: null, datesFromSource: false }, 'ΑΒ', NOW);
    expect(text.replace(/\u00a0/g, ' ')).toBe('Φέτα ΠΟΠ 400g στα ΑΒ. Τιμή: 3,20 €.');
  });

  it('counts days in Athens, not on the server (UTC)', () => {
    expect(offerDescription({ ...offer, validUntil: '2026-12-30T22:30:00Z' }, 'ΑΒ', NOW)).toContain('έως 31/12/2026');
  });

  it('an ended offer says so and shows no price', () => {
    for (const over of [{ isActive: false }, { validUntil: '2026-12-24T21:59:59Z' }]) {
      const text = offerDescription({ ...offer, ...over }, 'ΑΒ', NOW);
      expect(text).toBe('Φέτα ΠΟΠ 400g στα ΑΒ. Η προσφορά έχει λήξει.');
    }
  });
});

describe('offerJsonLd', () => {
  it('a live offer: price, in stock, until the store’s own date', () => {
    expect(jsonLd().offers).toMatchObject({ price: 3.2, availability: 'https://schema.org/InStock', priceValidUntil: '2026-12-31T21:59:59.000Z' });
    expect(jsonLd({ datesFromSource: false }).offers.priceValidUntil).toBeUndefined();
  });

  it('nothing is on sale when it ended, has not started, or is for members or the e-shop only', () => {
    expect(jsonLd({ isActive: false })).toBeNull();
    expect(jsonLd({ validUntil: '2026-12-24T21:59:59Z' })).toBeNull();
    expect(jsonLd({ validFrom: '2026-12-28T22:00:00Z' })).toBeNull();
    expect(jsonLd({ offerType: 'member' })).toBeNull();
    expect(jsonLd({ offerType: 'online' })).toBeNull();
    // A points offer is at the regular price: true for everybody.
    expect(jsonLd({ offerType: 'points' }).offers.price).toBe(3.2);
  });
});

it('scriptJson keeps a store’s text inside its script tag', () => {
  const out = scriptJson({ name: 'x</script><script>alert(1)</script>' });
  expect(out).not.toContain('<');
  expect(JSON.parse(out).name).toBe('x</script><script>alert(1)</script>');
});
