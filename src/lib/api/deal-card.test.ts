import { describe, it, expect } from 'vitest';
import { toDealCard, resolveImage, SITE_ORIGIN } from './deal-card';

const base = {
  id: 'd1',
  productId: 'p1',
  supermarket: 'masoutis',
  productName: 'Γάλα Φρέσκο ΔΕΛΤΑ 1lt',
  category: 'Γαλακτοκομικά',
  discountedPrice: 1.5,
  originalPrice: null,
  discountPercent: null,
  validFrom: new Date('2026-10-15T00:00:00Z'),
  validUntil: new Date('2026-10-29T00:00:00Z'),
  updatedAt: new Date('2026-10-20T03:00:00Z'),
  source: 'web',
};

describe('toDealCard', () => {
  it('passes the chain sticker text through, but not a long description', () => {
    expect(toDealCard({ ...base, description: ' SUPER ΤΙΜΗ ' }).sticker).toBe('SUPER ΤΙΜΗ');
    expect(toDealCard({ ...base, description: 'x'.repeat(25) }).sticker).toBeNull();
    expect(toDealCard({ ...base, description: null }).sticker).toBeNull();
  });

  it('says first, on the line under the name, that only members pay the price', () => {
    const c = toDealCard({ ...base, supermarket: 'lidl', productName: 'GOLDEN SUN Ρύζι Thai Jasmine 1kg', discountedPrice: 1.39, originalPrice: 1.99, offerType: 'member', description: 'Με Lidl Plus, έως 3 συσκευασίες · 1kg' });
    expect(c).toMatchObject({ condition: 'Με Lidl Plus', title: 'GOLDEN SUN Ρύζι Thai Jasmine', size: 'Με Lidl Plus · 1kg', points: false, unit: { per: 'κιλό', value: 1.39 } });
    expect(toDealCard(base).condition).toBeNull();
  });

  it('says when the «offer» is the price the item always has at this store', () => {
    const row = { ...base, originalPrice: null, description: null, offerType: 'mono', discountedPrice: 16.25, priceVerdict: 'usual', baselinePrice: 16.25 };
    expect(toDealCard(row)).toMatchObject({ atUsual: true, verdict: null });
    // Lowered since the nightly pass, a gift, points: an offer again.
    expect(toDealCard({ ...row, discountedPrice: 13.49 }).atUsual).toBe(false);
    expect(toDealCard({ ...row, description: '1+1' }).atUsual).toBe(false);
    expect(toDealCard({ ...row, offerType: 'points' }).atUsual).toBe(false);
    expect(toDealCard({ ...row, priceVerdict: null }).atUsual).toBe(false);
  });

  it('splits name and size, and prices per litre like the shelf label', () => {
    const c = toDealCard(base);
    expect(c.name).toBe('Γάλα Φρέσκο ΔΕΛΤΑ 1lt');
    expect(c.size).not.toBeNull();
    expect(c.unit).toEqual({ per: 'λίτρο', value: 1.5 });
  });

  it('sold by the kilo: the whole name, «Το κιλό» under it, the price as the kilo price', () => {
    const c = toDealCard({ ...base, productName: 'Πατάτες Νευροκοπίου 3kg', discountedPrice: 1.05, description: 'SUPER ΤΙΜΗ · Το κιλό' });
    expect(c).toMatchObject({ title: 'Πατάτες Νευροκοπίου 3kg', size: 'Το κιλό', unit: { per: 'κιλό', value: 1.05 }, piece: null, sticker: 'SUPER ΤΙΜΗ' });
  });

  it('goes by the product\'s shelf, not by the store\'s own label; the label only without a shelf', () => {
    const cereal = { ...base, productName: 'Δημητριακά με Μήλο 375g', category: 'Φρούτα & Λαχανικά' };
    expect(toDealCard({ ...cereal, product: { browseCat: 'bakery', browseSub: 'cereal' } }).category).toBe('Πρωινό & Ροφήματα');
    expect(toDealCard(cereal).category).toBe('Φρούτα & Λαχανικά');
  });

  it('one space between the words of a name', () => {
    expect(toDealCard({ ...base, productName: '- Knorr Κύβος  Κότας  3lt ' })).toMatchObject({ name: 'Knorr Κύβος Κότας 3lt', title: 'Knorr Κύβος Κότας' });
    expect(toDealCard({ ...base, productName: 'TENA Pants Plus | Εσώρουχα ακράτειας' }).name).toBe('TENA Pants Plus Εσώρουχα ακράτειας');
  });

  it('derives the percent from a published was-price when none is stored', () => {
    const c = toDealCard({ ...base, originalPrice: 2, discountedPrice: 1.5 });
    expect(c.percent).toBe(25);
    expect(c.originalPrice).toBe(2);
  });

  it('never shows a baseline next to a chain-published was-price', () => {
    const c = toDealCard({ ...base, originalPrice: 2, baselinePrice: 2.2, impliedPercent: 30 });
    expect(c.baseline).toBeNull();
  });

  it('shows the «κανονικά» baseline for a ΜΟΝΟ offer inside the band', () => {
    const c = toDealCard({ ...base, baselinePrice: 2, impliedPercent: 25, baselineAt: new Date('2026-10-10T00:00:00Z') });
    expect(c.baseline).toEqual({ price: 2, percent: 25, checkedAt: '2026-10-10T00:00:00.000Z' });
  });

  it('passes only positive verdicts', () => {
    expect(toDealCard({ ...base, priceVerdict: 'lowest' }).verdict).toBe('lowest');
    expect(toDealCard({ ...base, priceVerdict: 'good' }).verdict).toBe('good');
    expect(toDealCard({ ...base, priceVerdict: 'high' }).verdict).toBeNull();
    expect(toDealCard({ ...base, priceVerdict: null }).verdict).toBeNull();
  });

  it('counts the stores with a price shown, this one included', () => {
    expect(toDealCard(base).compareChains).toBe(1);
    expect(toDealCard({ ...base, comparisonCount: 3 }).compareChains).toBe(4);
  });

  it('hides the internal wolt collection label', () => {
    expect(toDealCard({ ...base, source: 'wolt' }).sources).toEqual([]);
    expect(toDealCard({ ...base, sources: ['web', 'leaflet', 'wolt'] }).sources).toEqual(['web', 'leaflet']);
    // Read from the pictures of the printed leaflet: a leaflet's offer like any other, once.
    expect(toDealCard({ ...base, source: 'paper' }).sources).toEqual(['leaflet']);
    expect(toDealCard({ ...base, sources: ['leaflet', 'paper'] }).sources).toEqual(['leaflet']);
  });

  it('sends dates as ISO strings and leaves expiry wording to the app', () => {
    const c = toDealCard(base);
    expect(c.validUntil).toBe('2026-10-29T00:00:00.000Z');
    expect(c).not.toHaveProperty('chip');
  });

  it('falls back to validFrom when a query did not select updatedAt', () => {
    const { updatedAt: _u, ...noUpdated } = base;
    expect(toDealCard(noUpdated).updatedAt).toBe('2026-10-15T00:00:00.000Z');
  });

  it('labels a sponsored slot and carries the weekly-essential tag', () => {
    const c = toDealCard({ ...base, isFeatured: true, essential: { id: 'milk', label: 'Γάλα', chainCount: 4 } });
    expect(c.featured).toEqual({ label: 'Χορηγούμενο' });
    expect(c.essential).toEqual({ id: 'milk', label: 'Γάλα', chainCount: 4 });
  });
});

describe('resolveImage', () => {
  it('prefers the offer image over the catalogue one', () => {
    expect(resolveImage({ imageUrl: 'https://a/x.webp', product: { imageUrl: 'https://b/y.webp' } })).toBe('https://a/x.webp');
    expect(resolveImage({ imageUrl: null, product: { imageUrl: 'https://b/y.webp' } })).toBe('https://b/y.webp');
  });

  it('makes site-relative and bare legacy names absolute', () => {
    expect(resolveImage({ imageUrl: '/placeholder.png' })).toBe(`${SITE_ORIGIN}/placeholder.png`);
    expect(resolveImage({ imageUrl: 'old/dir/123.jpg' })).toBe(`${SITE_ORIGIN}/wolt_images/123.jpg`);
  });

  it('returns null when there is no image at all', () => {
    expect(resolveImage({ imageUrl: null, product: null })).toBeNull();
  });
});
