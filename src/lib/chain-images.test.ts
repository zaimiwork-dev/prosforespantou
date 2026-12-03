import { describe, expect, it } from 'vitest';
import { sharpChainImage, sklavenitisOriginal } from './chain-images';

describe('sharpChainImage', () => {
  it('turns a Σκλαβενίτης 180 px list picture into the 450 px one', () => {
    expect(sharpChainImage('https://s1.sklavenitis.gr/images/Product/files/ProductMedia/Products/1468530/1.jpg'))
      .toBe('https://s1.sklavenitis.gr/images/ProductDetail/files/ProductMedia/Products/1468530/1.jpg');
  });

  it('turns a Bazaar 264 px cache copy into the original', () => {
    expect(sharpChainImage('https://www.bazaar-online.gr/image/cache//catalog/product-upload/8008110001803_1-264x264.jpg'))
      .toBe('https://www.bazaar-online.gr/image/catalog/product-upload/8008110001803_1.jpg');
  });

  it('leaves every other URL alone, and an already sharp one', () => {
    const big = 'https://s1.sklavenitis.gr/images/ProductDetail/files/ProductMedia/Products/1/1.jpg';
    expect(sharpChainImage(big)).toBe(big);
    expect(sharpChainImage('https://images.prosforespantou.gr/ab/1.webp')).toBe('https://images.prosforespantou.gr/ab/1.webp');
    expect(sharpChainImage('https://example.com/images/Product/1.jpg')).toBe('https://example.com/images/Product/1.jpg');
    expect(sharpChainImage(null)).toBeNull();
    expect(sharpChainImage(undefined)).toBeNull();
  });
});

describe('sklavenitisOriginal', () => {
  it('points the mirror at the 1600 px original', () => {
    for (const size of ['Product', 'ProductDetail']) {
      expect(sklavenitisOriginal(`https://s1.sklavenitis.gr/images/${size}/files/ProductMedia/Products/1468530/1.jpg`))
        .toBe('https://s1.sklavenitis.gr/images/1600x1600/files/ProductMedia/Products/1468530/1.jpg');
    }
    expect(sklavenitisOriginal('https://images.prosforespantou.gr/sklavenitis/a.webp')).toBe('https://images.prosforespantou.gr/sklavenitis/a.webp');
    expect(sklavenitisOriginal(null)).toBeNull();
  });
});
