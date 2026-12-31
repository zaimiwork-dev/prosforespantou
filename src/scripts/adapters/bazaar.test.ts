import { describe, expect, it, vi } from 'vitest';
import { isOffer, isPartial, readShop, toCatalogItem, toOffer } from './bazaar.mjs';
import { cardNote, departmentsOf, parseEur, periodOf, readHome, readItemPrice, readPage, readPeriods, Refused } from '../lib/bazaar-cards.mjs';
import { asksIfHuman } from '../lib/polite-http.mjs';

vi.hoisted(() => { process.env.BLOCK_COOLDOWN_MS = '0'; }); // no waiting before an empty page is asked for again

// Cards as bazaar-online.gr prints them (2026-12-24), without the buttons.
type Card = { name: string; price?: string; was?: string; code?: string; maker?: string; per?: string; unit?: string; tags?: string[]; leaflet?: boolean; weighed?: boolean; photo?: string };
const card = (id: number, c: Card) => `
  <div class="product-thumb unified-cart " data-product-id="${id}" data-minimum="1.0000" data-zigizomeno="${c.weighed ? 1 : 0}" data-has-options="0">
    <div class="image"><a href="https://www.bazaar-online.gr/i${id}"><img src="https://www.bazaar-online.gr/image/cache//catalog/product-upload/${c.photo ?? `${c.code ?? id}_1`}-264x264.jpg"></a>
      <div class="labels_container">${c.leaflet ? '<div class="label_proionfuladio"><span>ΠΡΟΪΟΝ<br>ΦΥΛΛΑΔΙΟΥ</span></div>' : ''}${(c.tags ?? []).map((t) => `<div class="label_tag" data-tag="${t}">${t}</div>`).join('')}</div>
    </div>
    <div class="caption"><div class="manufacturer_link"><a href="/m">${c.maker ?? ''}</a></div>
      <h4><a href="https://www.bazaar-online.gr/i${id}"> ${c.name}</a></h4>
      <div class="knns-model"><div class="knns-model-text">Κωδικός:</div> <div class="knns-model-value">${c.code ?? ''}</div></div>
      <div class="pricing_n_packaging">${c.price ? `<div class="price"><div class="price_wrapper">
        ${c.was ? `<span class="price-new">${c.price}</span> <span class="price-old">${c.was}</span>` : c.price}
        </div><div class="item_price_text">${c.unit ?? 'Τελική τιμή'}</div></div><div class="priceperkg">${c.per ?? ''}</div>` : ''}</div>
    </div>
  </div>`;
const banner = (file: string, href: string) => `<a href="https://www.bazaar-online.gr/${href}"><img src="https://www.bazaar-online.gr/image/cache/catalog/${file.replace(/ /g, '%20')}" alt="banner"></a>`;
const HOME = banner('LURPAK-SLIDER-1318x426.jpg', 'proionta-fylladioy?mfp=manufacturers[4211]')
  + banner('Bazaar Site banners 21.12-27.12.2026-307x520.jpg', 'i6') // «Χοιρινός Λαιμός 4,19 €»
  + banner('Bazaar Site banners 21.12-27.12.20262-307x520.jpg', 'proionta-fylladioy?mfp=1f-tags[5],manufacturers[2166,3186]')
  + banner('FYLLADIO 17. 15.12.2026-05.01.2027 PRODUCTS BANNERS2-1318x237.jpg', 'proionta-fylladioy?mfp=manufacturers[1770,2109,3186]')
  + banner('FYLLADIO 17. 15.12.2026-05.01.2027 PRODUCTS BANNERS MOBILE5-374x270.jpg', 'i7');
const page = (total: number, pages: number, ...cards: string[]) => `<body>${cards.join('')}<div>Εμφάνιση 1 έως ${cards.length} από ${total} (${pages} Σελ.)</div></body>`;
const one = (c: Card) => readPage(page(1, 1, card(7, c))).cards[0];

const BARILLA: Card = { name: 'Barilla Penne Rigate 500gr', maker: 'BARILLA', price: '1,30€', was: '1,74€', code: '8076802085738', per: '2,60€/Κιλό', leaflet: true, tags: ['Προσφορά'] };
const PEPSI: Card = { name: 'Pepsi Cola 1,5lt', price: '0,99€', code: '5201151310014', leaflet: true, tags: ['Προσφορά', 'Προϊόν Τηλεοπτικού'] };
const NACHOS: Card = { name: 'El Sabor Nacho Chips Με BBQ 180gr', price: '1,98€', code: '5202175015482', leaflet: true, tags: ['Προσφορά', '1+1 ΔΩΡΟ'] };
const PORK: Card = { name: 'Χοιρινός Λαιμός Με Οστό Βελγίου', price: '4,19€', unit: '/Κιλό', per: '2,10€/0.5 Κιλά', code: '18734', weighed: true, leaflet: true, tags: ['Προσφορά'] };
const GOUDA: Card = { name: 'Paladin Γκούντα Καπνιστή Εσθονίας, 200gr ~ 10 φέτες', code: '11033', weighed: true, leaflet: true, tags: ['Προσφορά', 'Κοπής', 'FoodService'] };
const COTTAGE: Card = { name: 'Dairly Τυρί Cottage 200gr', price: '1,59€', code: '5900531001512', tags: ['FoodService'] };
const STELLA: Card = { name: 'Stella Artois Μπύρα 330mlx6', price: '5,79€', code: '5410228265283', per: '2,92€/Λίτρο', tags: ['Προσφορά'] };
const NO_DAYS = readPeriods('');
const OWN_PAGE = '<div class="bottom_panel"><div class="price_section"><div class="new_price">1,00€</div></div></div><div class="product_sidebar"><div class="price_section"><div class="no_special"><div class="new_price">7,70€</div><div class="product_item_price_text">/Κιλό</div></div><div class="priceperkg">1,54€/0.2 Κιλά</div></div></div>';

describe('a card of Bazaar\'s shop', () => {
  it('crossed-out price, maker, barcode and the sharp photo', () => {
    expect(one(BARILLA)).toMatchObject({
      name: 'Barilla Penne Rigate 500gr', brand: 'BARILLA', price: 1.3, originalPrice: 1.74, inLeaflet: true, barcode: '8076802085738',
      imageUrl: 'https://www.bazaar-online.gr/image/catalog/product-upload/8076802085738_1.jpg',
    });
  });

  it('one price and the label «ΠΡΟΪΟΝ ΦΥΛΛΑΔΙΟΥ» is an offer; one price alone is the regular price', () => {
    expect(toOffer(one(PEPSI), NO_DAYS)).toMatchObject({ price: 0.99, originalPrice: null, offerType: 'mono', description: null });
    expect(isOffer(one(PEPSI), NO_DAYS)).toBe(true);
    expect(isOffer(one({ ...PEPSI, leaflet: false, tags: [] }), NO_DAYS)).toBe(false);
    expect(isOffer(one(COTTAGE), NO_DAYS)).toBe(false); // «FoodService» is no offer
    expect(isOffer(one({ ...COTTAGE, was: '1,99€' }), NO_DAYS)).toBe(true);
    expect([toCatalogItem(one(PEPSI), true).baseline, toCatalogItem(one(COTTAGE), false).baseline]).toEqual([false, true]);
  });

  it('the label «Προσφορά» alone counts when the item cost more until some day of the last month', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    const stella = one(STELLA);
    expect(isOffer(stella, NO_DAYS)).toBe(false); // nothing but a label
    expect(isOffer(stella, NO_DAYS, { price: 7.99, until: '2026-12-14T08:00:00Z' }, now)).toBe(true);
    expect(isOffer(stella, NO_DAYS, { price: 7.99, until: '2026-11-20T08:00:00Z' }, now)).toBe(false); // a month: that is its price now
    expect(isOffer(stella, NO_DAYS, { price: 4.99, until: '2026-12-14T08:00:00Z' }, now)).toBe(false); // it became dearer
    expect(isOffer({ ...stella, labelled: false }, NO_DAYS, { price: 7.99, until: '2026-12-14T08:00:00Z' }, now)).toBe(false); // the shop says nothing
  });

  it('«1+1 ΔΩΡΟ» is said beside the price', () => {
    expect(toOffer(one(NACHOS), NO_DAYS)).toMatchObject({ price: 1.98, offerType: 'mono', description: '1+1 Δώρο' });
    expect(cardNote({ gift: '1+1 Δώρο', perKilo: true })).toBe('1+1 Δώρο · Το κιλό');
  });

  it('food by weight: the price is of one kilo, its number no barcode, ten slices no pack', () => {
    expect(one(PORK)).toMatchObject({ price: 4.19, perKilo: true, barcode: null });
    expect(toOffer(one(PORK), NO_DAYS).description).toBe('Το κιλό');
    expect(toCatalogItem(one(PORK), true)).toMatchObject({ unitInfo: 'Το κιλό', unitStated: true });
    expect(one(GOUDA)).toMatchObject({ name: 'Paladin Γκούντα Καπνιστή Εσθονίας', price: null, inLeaflet: true });
    expect(readItemPrice(OWN_PAGE)).toEqual({ price: 7.7, originalPrice: null, perKilo: true });
    // ΦΑΓΕ Τρικαλινό, cut to order and on offer (24/12).
    const special = OWN_PAGE.replace(/<div class="no_special.*$/, '<div class="yes_special"><div class="new_n_old_price"><div class="new_price">12,75€</div><div class="old_price"><span style="text-decoration: line-through;">17,00€</span></div></div><div class="product_item_price_text">/Κιλό</div></div></div></div>');
    expect(readItemPrice(special)).toEqual({ price: 12.75, originalPrice: 17, perKilo: true });
  });

  it('writes a pack the usual way round, by the card\'s own price per litre', () => {
    expect(one({ name: '7Up Γκαζόζα 330mlx6', price: '5,09€', per: '2,57€/Λίτρο' }).name).toBe('7Up Γκαζόζα 6x330ml');
  });

  it('the shop\'s «no photo» picture is no photo; the barcode is also in the photo\'s name', () => {
    expect(one({ ...PEPSI, photo: 'no_image' })).toMatchObject({ imageUrl: null, barcode: '5201151310014' });
    expect(one({ ...PEPSI, code: '', photo: '5201151310014_1' }).barcode).toBe('5201151310014');
  });

  it('prices of a thousand and more', () => {
    expect([parseEur('1.234,50 €'), parseEur('1,54€/0.2 Κιλά'), parseEur('12€'), parseEur('-25 %'), parseEur('')]).toEqual([1234.5, 1.54, 12, null, null]);
  });
});

describe('the days of an offer', () => {
  const at = (day: string) => new Date(`${day}T10:00:00Z`);
  const LEAFLET_DAYS = { validFrom: '2026-12-14T22:00:00.000Z', validUntil: '2027-01-05T21:59:59.000Z' };
  const TV_DAYS = { validFrom: '2026-12-20T22:00:00.000Z', validUntil: '2026-12-27T21:59:59.000Z' };

  it('stand in the file names of the home page\'s banners', () => {
    expect(readPeriods(HOME, at('2026-12-24'))).toEqual({ leaflet: LEAFLET_DAYS, tv: TV_DAYS, tvItems: new Set(['i6']) });
    // Older ones: a counter glued to the date, no year.
    const old = banner('Bazaar Site banners 08.09-13.0910-307x520.jpg', 'x') + banner('FYLLADIO 11. 04.09-23.09.2025 PRODUCTS BANNERS4-1318x237.jpg', 'x');
    expect(readPeriods(old, at('2025-09-12'))).toMatchObject({ leaflet: { validUntil: '2025-09-23T20:59:59.000Z' }, tv: { validUntil: '2025-09-13T20:59:59.000Z' } });
  });

  it('a banner whose days are over, or have not begun, says nothing', () => {
    expect(readPeriods(HOME, at('2026-12-28'))).toMatchObject({ leaflet: LEAFLET_DAYS, tv: null });
    expect(readPeriods(HOME, at('2027-01-06'))).toMatchObject({ leaflet: null, tv: null });
    expect(readPeriods(HOME, at('2026-12-14'))).toMatchObject({ leaflet: null, tv: null });
    expect(readPeriods('<body>no banners</body>', at('2026-12-24'))).toMatchObject({ leaflet: null, tv: null });
  });

  it('TV offers end with their week, the leaflet\'s items with the leaflet, the others show no end', () => {
    const days = readPeriods(HOME, at('2026-12-24'));
    const of = (id: number, c: Card) => periodOf(readPage(page(1, 1, card(id, c))).cards[0], days);
    expect(of(2, PEPSI)).toEqual(TV_DAYS); // the label «Προϊόν Τηλεοπτικού»
    expect(of(6, PORK)).toEqual(TV_DAYS); // no label, but a TV banner opens it
    expect(of(1, BARILLA)).toEqual(LEAFLET_DAYS);
    expect(of(4, { ...COTTAGE, was: '1,99€' })).toBeNull();
    // The week is over and the shop has not changed the label yet: no date rather than a wrong one.
    expect(periodOf(readPage(page(1, 1, card(2, PEPSI))).cards[0], readPeriods(HOME, at('2026-12-28')))).toBeNull();
  });
});

describe('reading the shop', () => {
  const how = { paceMs: 0, jitterMs: 0, now: new Date('2026-12-24T10:00:00Z') };
  const shop = (pages: Record<string, string | Error>) => async (url: string) => {
    const found = pages[url.replace('https://www.bazaar-online.gr/', '')];
    if (found instanceof Error) throw found;
    if (found == null) throw new Error(`HTTP 404 ${url}`);
    return found;
  };
  const menu = ['proionta-fylladioy', 'prosfores', 'pantopoleio', 'tyria', 'pantopoleio'].map((s) => `<li class="dropdown level-1"><a href="https://www.bazaar-online.gr/${s}">x</a>`).join('') + HOME;
  const SHOP = {
    '': menu,
    pantopoleio: page(3, 2, card(1, BARILLA), card(2, PEPSI)),
    'pantopoleio?page=2': page(3, 2, card(8, STELLA)),
    tyria: page(2, 1, card(3, GOUDA), card(5, COTTAGE)),
    i3: OWN_PAGE,
    'proionta-fylladioy': page(3, 1, card(1, BARILLA), card(2, PEPSI), card(3, GOUDA)),
    prosfores: page(1, 1, card(1, BARILLA)),
  };

  it('every department of the menu, each item once, and the price of what is cut to order from its own page', async () => {
    expect(departmentsOf(menu)).toEqual(['pantopoleio', 'tyria']);
    const { cards, seen, problems } = await readShop({ ...how, fetcher: shop(SHOP) });
    expect([seen, problems]).toEqual([5, []]);
    expect(cards.map((c) => [c.chainItemcode, c.department, c.price, isOffer(c, NO_DAYS)])).toEqual([
      ['1', 'pantopoleio', 1.3, true], ['2', 'pantopoleio', 0.99, true], ['8', 'pantopoleio', 5.79, false], ['5', 'tyria', 1.59, false], ['3', 'tyria', 7.7, true],
    ]);
  });

  it('a home page that comes back empty at night is asked again; one that stays empty is a failure that says what came', async () => {
    const answers = ['<title>Bazaar</title>', menu];
    expect(await readHome(async () => answers.shift()!, { waitMs: 0, retries: 2 })).toBe(menu);
    await expect(readHome(async () => '<title>Bazaar</title>', { waitMs: 0, retries: 2 })).rejects.toThrow('No Bazaar departments found in the menu (21 letters, «Bazaar»)');
  });

  it('the daily data check reads the two lists of offers and nothing else', async () => {
    const asked: string[] = [];
    const answer = shop(SHOP);
    const { cards, problems } = await readShop({ ...how, offersOnly: true, fetcher: (url) => { asked.push(url.split('.gr/')[1]); return answer(url); } });
    expect(problems).toEqual([]);
    expect(asked).toEqual(['', 'proionta-fylladioy', 'prosfores', 'i3']);
    expect(cards.map((c) => c.chainItemcode)).toEqual(['1', '2', '3']);
  });

  it('a page that failed, a short department or a robot check: what was read, and why it is not everything', async () => {
    const broken = await readShop({ ...how, fetcher: shop({ ...SHOP, 'pantopoleio?page=2': new Error('page 2: HTTP 500') }) });
    expect([broken.cards.length, broken.problems]).toEqual([4, ['page 2: HTTP 500']]);
    const short = await readShop({ ...how, fetcher: shop({ ...SHOP, tyria: page(20, 1, card(5, COTTAGE)) }) });
    expect(short.problems).toEqual(['tyria: 1 of 20 products']);
    const refused = await readShop({ ...how, fetcher: shop({ '': menu, pantopoleio: SHOP.pantopoleio, 'pantopoleio?page=2': new Refused('are you a robot') }) });
    expect([refused.cards.length, refused.problems]).toEqual([2, ['are you a robot']]); // the next department was not even asked for
  });

  it('the shop\'s own list of the leaflet: what stands in no department, and what its label does not say', async () => {
    const fairy = { ...PEPSI, name: 'Fairy Κάψουλες Πλυντηρίου Πιάτων 45τμχ', price: '13,80€', code: '8001090954015', per: undefined };
    const { cards, problems } = await readShop({ ...how, fetcher: shop({ ...SHOP, 'proionta-fylladioy': page(3, 1, card(1, BARILLA), card(8, { ...STELLA }), card(9, { ...fairy, leaflet: false })) }) });
    expect(problems).toEqual([]);
    expect(cards.filter((c) => c.inLeaflet).map((c) => [c.chainItemcode, c.department])).toEqual([['1', 'pantopoleio'], ['2', 'pantopoleio'], ['8', 'pantopoleio'], ['9', null], ['3', 'tyria']]);
  });

  it('between two leaflets both lists are empty; a leaflet that still runs with nothing in it is a mistake of ours', async () => {
    const plain = { ...SHOP, pantopoleio: page(1, 1, card(5, COTTAGE)), tyria: page(1, 1, card(4, COTTAGE)), 'proionta-fylladioy': page(0, 1), prosfores: page(0, 1) };
    expect((await readShop({ ...how, fetcher: shop({ ...plain, '': menu.replaceAll('FYLLADIO', 'XMAS') }) })).problems).toEqual([]);
    expect((await readShop({ ...how, fetcher: shop(plain) })).problems).toEqual(['the leaflet runs until 2027-01-05, but no card is marked as in it']);
    // The crossed-out prices of the cards can no longer be read.
    const eight = Array.from({ length: 8 }, (_, i) => card(20 + i, COTTAGE));
    expect((await readShop({ ...how, fetcher: shop({ ...SHOP, prosfores: page(8, 1, ...eight) }) })).problems).toEqual(['prosfores: 8 of 8 items show no crossed-out price']);
  });

  it('a shop that shows a third of its products ends no offer, however whole its lists look', () => {
    const whole = { offersOnly: false, problems: [], catalog: { healthOk: true } };
    expect(isPartial(whole)).toBe(false);
    expect(isPartial({ ...whole, catalog: { healthOk: false } })).toBe(true);
    expect(isPartial({ ...whole, problems: ['pet-shop page 1 stayed empty'] })).toBe(true);
    expect(isPartial({ ...whole, offersOnly: true, catalog: null })).toBe(true);
  });

  it('knows the page that asks «are you a robot» from a page of offers', () => {
    expect(asksIfHuman('<html><head>\n    <title>Bot Verification</title>')).toBe(true);
    expect(asksIfHuman('<title>Προσφορές</title>' + card(1, BARILLA))).toBe(false);
  });

});
