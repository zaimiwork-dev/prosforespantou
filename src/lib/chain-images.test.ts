import { describe, expect, it } from 'vitest';
import { abPhoto, isOnServerOf, isThumb, photoSource, sharpChainImage } from './chain-images';

const SKL = 'https://www.sklavenitis.gr/images';
const MM = 'https://cdn.mymarket.gr/images/styles';
const ours = 'https://images.prosforespantou.gr/sklavenitis/a.webp';

describe('sharpChainImage: what a card may link', () => {
  it('Σκλαβενίτης: 480 px instead of the list\'s 320, in every form its pages use', () => {
    // As printed on its offer pages, 2026-12-24.
    for (const path of ['1/jpg/files/products/1216434/0.jpg', '1/jpeg/files/products/1489920santa/0.jpeg', '2/jpg/files/products/1096750/1.jpg', 'jpg/files/products/1216434/0.jpg']) {
      expect(sharpChainImage(`${SKL}/320x320/${path}`)).toBe(`${SKL}/480x480/${path}`);
    }
  });

  it('Σκλαβενίτης before December 2026: 450 px instead of 180', () => {
    expect(sharpChainImage('https://s1.sklavenitis.gr/images/Product/files/ProductMedia/Products/1468530/1.jpg'))
      .toBe('https://s1.sklavenitis.gr/images/ProductDetail/files/ProductMedia/Products/1468530/1.jpg');
  });

  it('Bazaar: the original instead of the 264 px copy', () => {
    expect(sharpChainImage('https://www.bazaar-online.gr/image/cache//catalog/product-upload/8008110001803_1-264x264.jpg'))
      .toBe('https://www.bazaar-online.gr/image/catalog/product-upload/8008110001803_1.jpg');
  });

  it('leaves every other address alone, and one that is sharp already', () => {
    for (const url of [`${SKL}/480x480/1/jpg/files/products/1/0.jpg`, `${SKL}/320x320/banners/1.jpg`, ours, 'https://example.com/images/Product/1.jpg', `${MM}/medium/a.jpg`]) {
      expect(sharpChainImage(url)).toBe(url);
    }
    expect(sharpChainImage(null)).toBeNull();
    expect(sharpChainImage(undefined)).toBeNull();
  });
});

describe('photoSource: what our own copy is made from', () => {
  it('Σκλαβενίτης at 960 px, from whichever size the page linked', () => {
    for (const size of ['320x320', '480x480', '1600x1600']) {
      expect(photoSource(`${SKL}/${size}/1/jpg/files/products/1216434/0.jpg`)).toBe(`${SKL}/960x960/1/jpg/files/products/1216434/0.jpg`);
    }
    for (const size of ['Product', 'ProductDetail']) {
      expect(photoSource(`https://s1.sklavenitis.gr/images/${size}/files/ProductMedia/Products/1468530/1.jpg`))
        .toBe('https://s1.sklavenitis.gr/images/1600x1600/files/ProductMedia/Products/1468530/1.jpg');
    }
  });

  it('My Market\'s original style, the same address its offers have used', () => {
    for (const style of ['thumbnail', 'alt_thumbnail', 'medium', 'original']) {
      expect(photoSource(`${MM}/${style}/public/a.jpg`)).toBe(`${MM}/original/public/a.jpg`);
    }
  });

  it('leaves our own copies and the other stores alone', () => {
    for (const url of [ours, 'https://www.ab.gr/medias/sys_master/h31/he0/9837232947230.jpg']) expect(photoSource(url)).toBe(url);
    expect(photoSource(null)).toBeNull();
  });
});

describe('abPhoto', () => {
  it('takes the largest size there is', () => {
    const small = { format: 'respListGrid', url: '/medias/s.jpg' };
    expect(abPhoto([small, { format: 'zoom', url: '/medias/z.jpg' }])).toBe('https://www.ab.gr/medias/z.jpg');
    expect(abPhoto([small])).toBe('https://www.ab.gr/medias/s.jpg');
    expect(abPhoto([{ format: 'other', url: 'https://www.ab.gr/medias/o.jpg' }])).toBe('https://www.ab.gr/medias/o.jpg');
    for (const none of [[], null, undefined, [{ format: 'zoom' }]]) expect(abPhoto(none)).toBeNull();
  });
});

describe('whose photo it is', () => {
  it('knows a thumbnail and the store\'s own server', () => {
    expect(isThumb('https://www.market-in.gr/Images/Products/Thumbs/12_1.jpg')).toBe(true);
    expect(isThumb('https://www.market-in.gr/Images/Products/12_1.jpg')).toBe(false);
    expect(isOnServerOf('marketin', 'https://www.market-in.gr/Images/Products/12_1.jpg')).toBe(true);
    expect(isOnServerOf('ab', 'https://www.market-in.gr/Images/Products/12_1.jpg')).toBe(false);
    expect(isOnServerOf('ab', null)).toBe(false);
    expect(isOnServerOf('discountmarkt', ours)).toBe(false);
  });
});
