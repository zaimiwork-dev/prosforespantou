import { describe, expect, it } from 'vitest';
import { page } from './__fixtures__/dm-leaflet-pages';
import { giftOf, perOf, priceFitsSize, readPage, sizesOf, troublesOf, unitLine } from './dm-leaflet-page.mjs';

type Offer = ReturnType<typeof readPage>['offers'][number];
const words = (o: Offer) => o.lines.map((l: { text: string }) => l.text).join(' ');
const short = (o: Offer) => `${words(o)} | ${o.price} ${o.per}`;
const find = (of: 'new' | 'old', no: number, name: string): Offer => readPage(page(of, no)).offers.find((o: Offer) => words(o).includes(name))!;

describe('readPage, on real pages (every price checked by eye)', () => {
  it('reads what is sold by the kilo, by the piece and only where there is an oven', () => {
    const { offers, left, printed } = readPage(page('new', 4));
    expect(left).toEqual([]);
    expect(printed).toBe(11);
    expect(offers.slice(0, 5).map(short)).toEqual([
      'Τοματίνια • σε συσκευασία 250γρ | 1.59 one', 'Πορτοκάλια • σε συσκευασία περίπου 2 κιλών | 0.79 kilo',
      'Μήλα κόκκινα | 1.49 kilo', 'Μάνγκο | 2.59 kilo', 'Σαλάτα σγουρή | 0.69 one',
    ]);
    expect(offers.filter((o: Offer) => o.onlyIn).map((o: Offer) => o.price)).toEqual([0.69, 0.69, 0.89, 0.99, 1.65, 0.89]);
    expect(find('new', 4, 'Πίτσα').onlyIn).toBe('τα καταστηματα που διαθετουν φουρνο');
  });

  it('gives one name with two prices to both, each with its own line and old price', () => {
    const tartlets = readPage(page('old', 14)).offers.filter((o: Offer) => /tartlets/.test(words(o)));
    expect(tartlets.map(short)).toEqual(['McVITIES tartlets μπισκότα 100γρ • λεμόνι | 0.89 one', 'McVITIES tartlets μπισκότα 100γρ • σοκολάτα | 0.99 one']);
    expect(tartlets.map((o: Offer) => o.oldPrice)).toEqual([1.17, 1.27]);
    expect(find('old', 14, 'MILKA').unit).toEqual({ per: 'kilo', value: 15.44, of: '90γρ' });
  });

  it('reads the cards of the household pages', () => {
    const { offers, left } = readPage(page('new', 16));
    expect(left).toEqual([]);
    expect(offers).toHaveLength(15);
    expect(offers.every((o: Offer) => o.card)).toBe(true);
    expect(offers.filter((o: Offer) => /^Νεσεσέρ • /.test(words(o))).map(short)).toEqual(['Νεσεσέρ • 30x12x20cm | 3.99 one', 'Νεσεσέρ • 25x9x14cm | 2.99 one']);
    expect(find('new', 16, 'ζυγαριά')).toMatchObject({ price: 3.99 }); // its second line comes later in the file
    expect(words(find('new', 16, 'ζυγαριά'))).toBe('Ψηφιακή ζυγαριά αποσκευών');
  });

  it('reads gifts and the price per litre or wash', () => {
    expect(find('old', 23, 'PILS HELLAS')).toMatchObject({ price: 6.99, gift: { pay: 9, free: 3 }, unit: { per: 'litre', value: 1.77 } });
    expect(find('old', 23, 'CAJOLINE').unit).toMatchObject({ per: 'wash', value: 0.05 });
    expect(find('old', 23, 'PEPSI')).toMatchObject({ price: 0.99, gift: null });
  });

  it('reads the days at the top of a page: a span, a row of days, two single days', () => {
    expect(readPage(page('new', 3)).days).toEqual({ range: true, days: [{ day: 'κυριακη', date: '27/12' }, { day: 'πεμπτη', date: '31/12' }] });
    expect(readPage(page('new', 19)).days).toMatchObject({ range: false, days: [{ date: '29/12' }, { date: '30/12' }, { date: '31/12' }] });
    expect(readPage(page('old', 24)).days).toMatchObject({ range: false, days: [{ date: '19/12' }, { date: '24/12' }] });
    expect(readPage(page('old', 23)).days).toBeNull();
  });

  it('proves nearly every price with the printed price per kilo, and finds the misprint', () => {
    const proofs = (['new', 'old'] as const).flatMap((of) => [3, 4, 16, 19, 14, 22, 23, 24].flatMap((no) => { try { return readPage(page(of, no)).offers; } catch { return []; } }))
      .map((o: Offer) => ({ o, fits: priceFitsSize(o) }));
    expect(proofs.filter((p) => p.fits).length).toBeGreaterThan(30);
    expect(proofs.filter((p) => p.fits === false).map((p) => short(p.o))).toEqual(['Μπριζόλα χοιρινή άνευ οστού μαριναρισμένη 400γρ | 5.35 one']); // it prints 13,83 a kilo
  });

  it('reports a price it has no name for, and does not guess one', () => {
    const p = page('old', 24);
    const without = { ...p, runs: p.runs.filter((r) => !/πανσέτες|Χοιρινές/.test(r.text)) };
    const { offers, left } = readPage(without);
    expect(offers).toHaveLength(8);
    expect(left).toEqual([{ page: 24, price: 4.99, why: 'no name is printed beside the price' }]);
  });
});

describe('priceFitsSize', () => {
  const offer = (text: string, price: number, value: number, more = {}) => ({ lines: [{ text }], price, per: 'one', unit: { per: 'kilo', value, of: null }, gift: null, ...more });
  it('knows packs, gifts and a size of its own', () => {
    expect(priceFitsSize(offer('ζυμαρικά 500γρ', 0.89, 1.78))).toBe(true);
    expect(priceFitsSize(offer('ζυμαρικά 500γρ', 0.98, 1.78))).toBe(false);
    expect(priceFitsSize(offer('μπισκότα 225γρ 3τεμ', 2.19, 3.24))).toBe(true);
    expect(priceFitsSize(offer('καφές 100γρ 1+1 Δώρο', 2, 10, { gift: { pay: 1, free: 1 } }))).toBe(true);
    expect(priceFitsSize(offer('κλασικά 230γρ / Protein 180γρ', 2.85, 15.83, { unit: { per: 'kilo', value: 15.83, of: '180γρ' } }))).toBe(true);
  });
  it('says nothing when there is nothing to compare', () => {
    expect(priceFitsSize(offer('ζυμαρικά', 0.89, 1.78))).toBeNull();
    expect(priceFitsSize(offer('ζυμαρικά 500γρ', 0.89, 1.78, { unit: null }))).toBeNull();
    expect(priceFitsSize(offer('Μήλα', 1.49, 1.49, { per: 'kilo' }))).toBeNull();
  });
});

describe('the small texts', () => {
  it('reads the line under a price', () => {
    expect(unitLine('*1κιλ: μόνο 6,23€')).toEqual({ per: 'kilo', value: 6.23, of: null });
    expect(unitLine('*180γρ: 1κιλ: μόνο 15,83€')).toEqual({ per: 'kilo', value: 15.83, of: '180γρ' });
    expect(unitLine('*1λιτ: από 5,00 – μόνο 3,99€')).toEqual({ per: 'litre', value: 3.99, of: null });
    expect(unitLine('*λειτουργεί με μπαταρίες')).toBeNull();
  });
  it('knows what a price buys, and says so when it does not', () => {
    expect([null, 'ΤΟ ΚΙΛΟ', 'Η ΜΕΡΙΔΑ', 'H ΣΥΣΚ.', 'ΜΕ ΤΗΝ ΚΑΡΤΑ'].map(perOf)).toEqual(['one', 'kilo', 'portion', 'one', null]);
  });
  it('reads sizes and gifts', () => {
    expect(sizesOf('4x500ml')).toEqual([{ kind: 'litre', amount: 2 }]);
    expect(sizesOf('250γρ 3τεμ')).toEqual([{ kind: 'kilo', amount: 0.25 }, { kind: 'piece', amount: 3 }]);
    expect(giftOf('330ml 6+2 Δώρο')).toEqual({ pay: 6, free: 2 });
    expect(giftOf('15W-40')).toBeNull();
  });
});

describe('troublesOf', () => {
  const pages = [page('old', 14), page('old', 22), page('old', 23)];
  it('trusts a leaflet that proves its own prices', () => {
    expect(troublesOf(pages, pages.map(readPage))).toEqual([]);
  });
  it('sees a leaflet that is nothing but pictures', () => {
    const empty = pages.map((p) => ({ ...p, runs: [] }));
    expect(troublesOf(empty, empty.map(readPage))).toEqual(expect.arrayContaining(['3 of 3 pages have no words', 'only 0 offers', 'no page says on which days it holds']));
  });
  it('sees prices that lost their «ΜΟΝΟ», instead of ending their offers', () => {
    const plain = pages.map((p, i) => (i === 2 ? p : { ...p, runs: p.runs.filter((r) => r.text !== 'ΜΟΝΟ') }));
    const read = plain.map(readPage);
    expect(read[0].offers).toEqual([]);
    expect(read[0].left.filter((l: { why: string }) => l.why === 'a price without «ΜΟΝΟ» was not understood')).toHaveLength(readPage(pages[0]).printed);
    expect(troublesOf(plain, read).join()).toMatch(/could not be read/);
  });
  it('sees a new design that is read wrongly', () => {
    const wrong = pages.map(readPage).map((r) => ({ ...r, offers: r.offers.map((o: Offer) => ({ ...o, price: o.price + 1 })) }));
    expect(troublesOf(pages, wrong).join()).toMatch(/do not agree with the price per kilo/);
  });
});
