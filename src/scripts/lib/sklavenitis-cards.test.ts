import { describe, expect, it } from 'vitest';
import { parseSklavenitisCards, saleNote } from './sklavenitis-cards.mjs';

// Trimmed from the real 2026-12 markup (offers page and a category page).
const NEW_OFFER = `
<div class="product extras-container"><div class="product__inner">
  <div class="product__img"><figure><picture>
    <img src="/images/320x320/jpg/files/products/1657937/0.jpg" alt="BABYCARE 99% Water Μωρομάντιλα 3x72τεμ" loading="lazy" />
  </picture></figure></div>
  <div class="product__more"><div class="product__detailsWrap"><div class="product__titleWrap">
    <a href="/katigories/chartika-panes-servietes/vrefikes-paidikes-panes-moromantila/moromantila/babycare-99-water-moromantila-3x72tem-1657937/" class="product__title"> BABYCARE 99% Water Μωρομάντιλα 3x72τεμ </a>
  </div></div>
  <div class="priceContainer priceContainer--details">
    <div class="priceContainer__details">
      <p class="priceContainer__detail">Χαμηλότερη Τιμή 30 ημερών: 2,35€</p>
      <p class="priceContainer__detail">Βασική Τιμή: 4,20€</p>
    </div>
    <div class="priceAnagogis"><p class="priceContainer__price"><span class="visually-hidden">Τιμή αναγωγής</span> 0,01€<span class="suffix">/τεμ.</span></p></div>
    <div class="priceProduct"><p class="priceContainer__price offerPrice" data-price="2,73"><span class="visually-hidden">Τελική τιμή</span> 2,73€<span class="suffix">/συσκ.</span></p></div>
  </div></div>
</div></div>`;

const NEW_PLAIN = `
<div class="product extras-container"><div class="product__inner">
  <div class="product__img"><img src="/images/320x320/jpg/files/products/1221767/0.jpg" alt="" /></div>
  <a href="/katigories/allantika/salamia/salamia-aeros/buenas-salami-aeros-se-fetes-200gr-1221767/" class="product__title">BUENAS Σαλάμι Αέρος σε φέτες 200g</a>
  <div class="priceContainer ">
    <div class="priceAnagogis"><p class="priceContainer__price"><span class="visually-hidden">Τιμή αναγωγής</span> 10,50€<span class="suffix">/κιλό</span></p></div>
    <div class="priceProduct"><p class="priceContainer__price " data-price="2,10"><span class="visually-hidden">Τελική τιμή</span> 2,10€</p></div>
  </div>
</div></div>`;

const OLD = `
<div class="product"><div class="wish" data-productsku="1003456"></div>
  <h4 class="product__title"><a href="/galaktokomika/gala/delta-1lt/">ΔΕΛΤΑ Γάλα 1lt</a></h4>
  <div class="product_prices"><div class="price main-price--previous" data-price="1,39">1,39 €</div></div>
  <div class="product__figure"><img src="//s1.sklavenitis.gr/x/1003456.jpg" /></div>
</div>`;

// Fresh food prints its regular price as «Αρχική τιμή», struck through (offers page, 2026-12-19).
const BY_WEIGHT = `
<div class="product extras-container"><div class="product__inner">
  <a href="/katigories/freska-froyta-lachanika/lachanika/patates-glykopatates-kolokasia-giam/patates-ellinikes-238554-8430001/" class="product__title">Πατάτες Εγχώριες</a>
  <p class="product__description">1kg = περίπου 3τεμ</p>
  <div class="priceContainer"><div class="priceAnagogis"></div><div class="priceProduct">
    <p class="priceContainer__price priceContainer__price--init"><span class="visually-hidden">Αρχική τιμή</span> 0,90€</p>
    <p class="priceContainer__price offerPrice" data-price="0,65"><span class="visually-hidden">Τελική τιμή</span> 0,65€<span class="suffix">/κιλό</span></p>
  </div></div>
</div></div>`;

describe('parseSklavenitisCards', () => {
  it('reads the regular price of fresh food and what the price is for', () => {
    const [c] = parseSklavenitisCards(BY_WEIGHT);
    expect(c).toMatchObject({ sku: '8430001', price: 0.65, basePrice: 0.9, per: 'κιλό', about: '1kg = περίπου 3τεμ', onOffer: true, unit: null });
    expect(saleNote(c)).toBe('Το κιλό');
    expect(saleNote(parseSklavenitisCards(NEW_OFFER)[0])).toBeNull();
  });

  it('a price above a thousand is not one euro', () => {
    const dear = NEW_OFFER.replace('data-price="2,73"', 'data-price="1.234,56"').replace('Βασική Τιμή: 4,20€', 'Βασική Τιμή: 1.499,00€');
    expect(parseSklavenitisCards(dear)[0]).toMatchObject({ price: 1234.56, basePrice: 1499 });
  });

  it('reads an offer card of the 2026-12 layout: SKU from the link, price paid, regular price', () => {
    const [c] = parseSklavenitisCards(NEW_OFFER, { site: 'https://www.sklavenitis.gr' });
    expect(c).toMatchObject({
      sku: '1657937', name: 'BABYCARE 99% Water Μωρομάντιλα 3x72τεμ',
      price: 2.73, basePrice: 4.2, lowest30: 2.35, unit: '0,01€/τεμ.', onOffer: true,
      imageUrl: 'https://www.sklavenitis.gr/images/320x320/jpg/files/products/1657937/0.jpg',
    });
  });

  it('reads a card that is not on offer', () => {
    const [c] = parseSklavenitisCards(NEW_PLAIN);
    expect(c).toMatchObject({ sku: '1221767', price: 2.1, basePrice: null, onOffer: false, unit: '10,50€/κιλό' });
  });

  it('still reads the old layout', () => {
    const [c] = parseSklavenitisCards(OLD);
    expect(c).toMatchObject({ sku: '1003456', name: 'ΔΕΛΤΑ Γάλα 1lt', price: 1.39, onOffer: true, imageUrl: 'https://s1.sklavenitis.gr/x/1003456.jpg' });
  });

  it('keeps the letters of a design code («1489920santa»)', () => {
    const html = NEW_PLAIN
      .replace('buenas-salami-aeros-se-fetes-200gr-1221767/', 'kinder-imerologio-agios-vasilis-184g-1489920santa/')
      .replace('/files/products/1221767/', '/files/products/1489920santa/');
    expect(parseSklavenitisCards(html)[0].sku).toBe('1489920santa');
  });

  it('reads each card once', () => {
    expect(parseSklavenitisCards(NEW_OFFER + NEW_OFFER + NEW_PLAIN)).toHaveLength(2);
  });
});

describe('saleNote', () => {
  const bananas = { name: 'Μπανάνες DOLE Εισαγωγής', price: 2.03, per: 'συσκ.', unit: '1,69€/κιλό', about: '1 συσκευασία = περίπου 1,2kg', href: '/katigories/freska-froyta-lachanika/froyta/x-1/' };
  it('a pack of about 1,2 kg, only when the kilo price agrees', () => {
    expect(saleNote(bananas)).toBe('Συσκ. ~1,2kg');
    expect(saleNote({ ...bananas, unit: '3,00€/κιλό' })).toBeNull();
    expect(saleNote({ ...bananas, name: 'Μπανάνες 1,2kg' })).toBeNull();
  });
  it('«Το τεμάχιο» for a lettuce, not for a toothbrush', () => {
    expect(saleNote({ name: 'Μαρούλι', price: 0.6, per: 'τεμ.', unit: null, about: null, href: '/katigories/freska-froyta-lachanika/lachanika/x-2/' })).toBe('Το τεμάχιο');
    expect(saleNote({ name: 'Οδοντόβουρτσα', price: 2, per: 'τεμ.', unit: null, about: null, href: '/katigories/kallyntika/x-3/' })).toBeNull();
  });
});
