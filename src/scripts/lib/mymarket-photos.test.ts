import { describe, expect, it } from 'vitest';
import { parseMyMarketPhotos } from './mymarket-photos.mjs';

// The gallery of a real product page (mymarket.gr, 2026-12-23), photo names shortened.
const slide = (photo: string) => `<div><a href="https://cdn.mymarket.gr/images/styles/original/${photo}">
  <picture><source srcset="https://cdn.mymarket.gr/images/styles/medium/${photo}"><img src="https://cdn.mymarket.gr/images/styles/large/${photo}"></picture></a></div>`;
const page = (code: string, photos: string[], more = '') => `<main>
  <div data-controller="product-zoom"><div data-controller="photoswipe"><div data-controller="carousel google-analytics">${photos.map(slide).join('')}</div></div></div>
  <form data-add-to-cart-variant-value="${code}"></form>${more}</main>`;

describe('parseMyMarketPhotos', () => {
  it('keeps the back of the pack first and leaves out the front and the glamour shot', () => {
    expect(parseMyMarketPhotos(page('169193', ['01/a_EH.jpg', '01/b_E1.jpg', '01/d_EO.jpg', '01/c_EB.jpg']))).toEqual({
      code: '169193',
      photos: ['https://cdn.mymarket.gr/images/styles/original/01/c_EB.jpg', 'https://cdn.mymarket.gr/images/styles/original/01/d_EO.jpg'],
    });
  });

  it('never takes the photo of another product on the page', () => {
    const related = `<section data-controller="carousel">${slide('01/other_EB.jpg')}</section>`;
    expect(parseMyMarketPhotos(page('32563', ['01/a_E1.jpg'], related))).toEqual({ code: '32563', photos: [] });
  });

  it('gives no code for a page that sells nothing', () => {
    expect(parseMyMarketPhotos('<html><body>404</body></html>')).toEqual({ code: null, photos: [] });
  });
});
