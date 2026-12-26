import { describe, expect, it } from 'vitest';
import { cardsOf, leafletsOf, linksOf, listedPages, makerOf, makersOf, ownProducts, pairCards, pdfOf } from './dm-site.mjs';

// As the site writes them on 2026-12-24.
const article = (id: number, name: string, days: string, price: string, extra = '') => `<article id="brand-product-${id}" class="[ brand-product ]"><span class="[ bold color-black ]"> ${days} </span>
  <div class="[ featured-image ] [ x ]"><img src="https://discountmarkt.gr/wp-content/uploads/${id}.webp" srcset="https://discountmarkt.gr/wp-content/uploads/${id}-300x300.webp 300w, https://discountmarkt.gr/wp-content/uploads/${id}-big.webp 800w"/></div>
  <h2 class="[ title ] [ y ]">${name}</h2>${price}${extra}</article>`;
const priceOf = (whole: string, cents: string, before = '') => `<span class="[ the-price ] [ z ]"><span class="[ normal-price has-discount ]"><span class="[ price ]">${before}</span></span><span class="[ discounted-price ]"><span class="[ integer ]">${whole}</span><span class="[ comma ]">,</span><span class="[ decimal ]">${cents}<span class="[ euro-symbol ]">&nbsp;&euro;</span></span></span></span>`;
const perLitre = '<div class="[ the-unit-price ] [ q ]"><span>*1</span><span>Λίτρο:</span><span><span>μόνο 9,06<span>&euro;</span></span></span></div>';

describe('the pages of the store', () => {
  it('list the leaflets with their days', () => {
    const html = '<a href="/brochure-viewer?id=935"><img></a><a href="/brochure-viewer?id=935">Από 27/12 έως 31/12</a><a href="/brochure-viewer?id=679">Από 17/12 έως 24/12</a><a href="/other">x</a>';
    expect(leafletsOf(html.replace('<img>', 'Από 27/12 έως 31/12'))).toEqual([{ id: '935', title: 'Από 27/12 έως 31/12', from: '27/12', until: '31/12' }, { id: '679', title: 'Από 17/12 έως 24/12', from: '17/12', until: '24/12' }]);
    expect(leafletsOf('<p>Προσεχώς</p>')).toEqual([]);
  });

  it('name the PDF behind the flip book', () => {
    expect(pdfOf('{"data":{"guid":"http:\\/\\/discountmarkt.gr\\/wp-content\\/uploads\\/2026\\/12\\/leaflet.pdf"}}')).toBe('https://discountmarkt.gr/wp-content/uploads/2026/12/leaflet.pdf');
    expect(pdfOf('0')).toBeNull();
  });

  it('link to offer and brand pages; other sites do not count', () => {
    const html = '<a href="/offer/kreas/">1</a><a href="https://discountmarkt.gr/offer/kreas/#top">2</a><a href="https://example.com/offer/x/">3</a><a href="/brand/eklekto/">4</a>';
    expect(linksOf(html, 'offer')).toEqual(['https://discountmarkt.gr/offer/kreas/']);
    expect(linksOf(html, 'brand')).toEqual(['https://discountmarkt.gr/brand/eklekto/']);
  });

  it('are also in the lists the store publishes; an offer page only when it is of these weeks', () => {
    const list = (part: string, rows: [string, string][]) => `<?xml version="1.0"?><urlset>${rows.map(([page, day]) => `<url><loc>https://discountmarkt.gr/${part}/${page}/</loc><lastmod>${day}T09:20:00+00:00</lastmod></url>`).join('')}</urlset>`;
    const now = new Date('2026-12-24T19:00:00Z');
    expect(listedPages(list('offer', [['fresh-day', '2026-12-24'], ['fresh-day-fil12', '2025-12-24']]), 'offer', now)).toEqual(['https://discountmarkt.gr/offer/fresh-day/']);
    expect(listedPages(list('brand', [['delicien', '2026-09-18']]), 'brand', now)).toEqual(['https://discountmarkt.gr/brand/delicien/']);
    expect(listedPages('<html><body>404</body></html>', 'brand', now)).toEqual([]);
  });

  it('show a card with its name, prices, days and largest photo', () => {
    const [ultrex, apples] = cardsOf(article(3758, 'ULTREX αντιπιτυριδικό σαμπουάν 330ml', '21.12 – 24.12', priceOf('2', '99', '3,49 €'), perLitre)
      + article(4, '@1005 Μήλα κόκκινα', '17.12 – 24.12', priceOf('1', '49'), '<div class="[ the-unit-price ]"><span>Το</span> <span>κιλό</span></div>'));
    expect(ultrex).toEqual({
      id: '3758', name: 'ULTREX αντιπιτυριδικό σαμπουάν 330ml', maker: 'ULTREX', price: 2.99, oldPrice: 3.49, per: 'one',
      unit: { per: 'litre', value: 9.06, of: null }, from: '21/12', until: '24/12', photo: 'https://discountmarkt.gr/wp-content/uploads/3758-big.webp', tab: null,
    });
    expect(apples).toMatchObject({ name: 'Μήλα κόκκινα', maker: null, price: 1.49, oldPrice: null, per: 'kilo' });
  });

  it('give a brand its aisles: the tabs, each product once and without a price', () => {
    const card = (id: number, name: string) => article(id, name, '', '');
    const html = `<a role="tab">Όλα</a><a role="tab">Λευκά Τυριά</a><a role="tab">Βούτυρα</a>
      <section role="tabpanel">${card(1, 'ΧΩΡΙΑΝΟ φέτα 400γρ')}${card(2, 'ΧΩΡΙΑΝΟ βούτυρο 250γρ')}</section>
      <section role="tabpanel">${card(1, 'ΧΩΡΙΑΝΟ φέτα 400γρ')}</section><section role="tabpanel">${card(2, 'ΧΩΡΙΑΝΟ βούτυρο 250γρ')}</section>`;
    expect(cardsOf(html).map((c) => [c.name, c.tab, c.price, c.from])).toEqual([['ΧΩΡΙΑΝΟ φέτα 400γρ', 'Λευκά Τυριά', null, null], ['ΧΩΡΙΑΝΟ βούτυρο 250γρ', 'Βούτυρα', null, null]]);
  });
});

describe('the maker', () => {
  it('is what the site writes first, in capitals', () => {
    expect(['ΑΜΒΡΟΣΙΑΔΗΣ ρολό κοτόπουλο', 'HEAD & SHOULDERS σαμπουάν', 'PEPSI / PEPSI ZERO 1,5lt', 'Μήλα κόκκινα', 'McVITIES tartlets', '7DAYS κέικ'].map(makerOf)).toEqual(['ΑΜΒΡΟΣΙΑΔΗΣ', 'HEAD & SHOULDERS', 'PEPSI / PEPSI ZERO', null, null, null]);
  });
  it('is known once, with the ways the leaflet misspells it', () => {
    expect(makersOf([{ maker: 'ΕΚΛΕΚΤΟ' }, { maker: 'ΕΚΛΕΚΤΟ' }, { maker: null }], ['ΜΕΛΙΣΣΑ', null])).toEqual([{ name: 'ΕΚΛΕΚΤΟ', also: ['εκλεκτό Μακεδονίας'] }, { name: 'Σοκοτρέλα', also: [] }, { name: 'ΜΕΛΙΣΣΑ', also: [] }]);
  });
});

describe('pairCards', () => {
  const offer = (text: string, price: number, title = text) => ({ text, price, title });
  const card = (name: string, price: number) => ({ id: name, name, maker: makerOf(name), price });
  const pair = (offers: ReturnType<typeof offer>[], ...cards: ReturnType<typeof card>[]) => {
    const { pairs, alone, clash, renamed } = pairCards(offers, cards);
    return { pairs: [...pairs].map(([o, list]) => [o.text, list.map((c: { name: string }) => c.name)]), alone: alone.length, clash: clash.length, renamed: renamed.length };
  };
  it('finds the printed offer of a card by price, size and words', () => {
    const offers = [offer('Βούτυρο αγελάδος 250γρ', 2.99), offer('Τυρί φέτα 400γρ', 2.99), offer('Βούτυρο αγελάδος 500γρ', 2.99)];
    expect(pair(offers, card('ΧΩΡΙΑΝΟ βούτυρο αγελάδος 250γρ', 2.99)).pairs).toEqual([['Βούτυρο αγελάδος 250γρ', ['ΧΩΡΙΑΝΟ βούτυρο αγελάδος 250γρ']]]);
  });
  it('does not choose between two that are as like, nor between two makers', () => {
    expect(pair([offer('Πατατάκια ρίγανη 140γρ', 1.39, 'a'), offer('Πατατάκια αλάτι 140γρ', 1.39, 'b')], card('LAY πατατάκια 140γρ', 1.39))).toEqual({ pairs: [], alone: 1, clash: 0, renamed: 0 });
    expect(pair([offer('BARILLA μακαρόνια 500γρ', 0.99)], card('ΜΕΛΙΣΣΑ κριθαράκι 500γρ', 0.99)).alone).toBe(1);
  });
  it('sees one product with two prices, and one offer under two makers', () => {
    expect(pair([offer('CONDITO τζατζίκι 900γρ', 2.79)], card('CONDITO τζατζίκι 900γρ', 2.49))).toEqual({ pairs: [], alone: 1, clash: 1, renamed: 0 });
    expect(pair([offer('HEAD & SHOULDERS αντιπιτυριδικό σαμπουάν 330ml', 2.99)], card('ULTREX αντιπιτυριδικό σαμπουάν 330ml', 2.99))).toEqual({ pairs: [], alone: 0, clash: 0, renamed: 1 });
  });
});

describe('ownProducts', () => {
  const find = ownProducts(['ΧΩΡΙΑΝΟ αγελαδινό τυρί ελαφρύ 400γρ', 'ΧΩΡΙΑΝΟ φέτα 400γρ', 'ΧΩΡΙΑΝΟ φέτα 200γρ', 'ΕΚΛΕΚΤΟ ελιές πράσινες 400γρ', 'ΕΚΛΕΚΤΟ ελιές Καλαμών 400γρ', 'BELO χυμός 1λιτ'].map((name) => ({ id: name, name, maker: makerOf(name) })));
  const name = (...args: [string, (string | null)?]) => find(...args)?.name ?? null;
  it('finds a product of the store by its words, with or without the maker', () => {
    expect(name('ΧΩΡΙΑΝΟ φέτα 400γρ', 'ΧΩΡΙΑΝΟ')).toBe('ΧΩΡΙΑΝΟ φέτα 400γρ');
    expect(name('Φέτα 200 γρ')).toBe('ΧΩΡΙΑΝΟ φέτα 200γρ');
    expect(name('BELO χυμός 1lt', 'BELO')).toBe('BELO χυμός 1λιτ');
  });
  it('accepts a shorter name of the same maker and size, when only one answers', () => {
    expect(name('ΧΩΡΙΑΝΟ αγελαδινό ελαφρύ 400γρ', 'ΧΩΡΙΑΝΟ')).toBe('ΧΩΡΙΑΝΟ αγελαδινό τυρί ελαφρύ 400γρ');
    expect(name('ΕΚΛΕΚΤΟ ελιές 400γρ', 'ΕΚΛΕΚΤΟ')).toBeNull();
    expect(name('Αγελαδινό ελαφρύ 400γρ')).toBeNull();
    expect(name('ΧΩΡΙΑΝΟ φέτα 1κιλ', 'ΧΩΡΙΑΝΟ')).toBeNull();
  });
});
