import { describe, expect, it } from 'vitest';
import { page } from './__fixtures__/dm-leaflet-pages';
import { cardHolds, displayName, facingPage, itemCode, knownItems, pagesOf, partsOf, periodsOf, splitMaker, toItems } from './dm-leaflet-items.mjs';
import { readPage } from './dm-leaflet-page.mjs';

const NOW = new Date('2026-12-24T08:00:00Z');
type Result = ReturnType<typeof toItems>;
type Item = Result['items'][number];
const named = (r: Result, name: string): Item => r.items.find((i: Item) => i.name.includes(name))!;

// The leaflet 17–24/12 of 24 pages, with only the pages we saved.
const blank = { offers: [], left: [], days: null };
const span = { range: true, days: [{ day: 'πεμπτη', date: '17/12' }, { day: 'πεμπτη', date: '24/12' }] };
const leaflet = (of: 'new' | 'old', nos: number[]) => Array.from({ length: 24 }, (_, i) => (nos.includes(i + 1) ? readPage(page(of, i + 1)) : i === 14 ? { ...blank, days: span } : blank));
const old = leaflet('old', [14, 22, 23, 24]);

describe('periodsOf', () => {
  const days = (...list: string[]) => list.map((d) => { const [day, date] = d.split(' '); return { day, date }; });
  it('makes one period of a span and of days in a row, two of two days apart, in Greek time', () => {
    expect(periodsOf({ range: true, days: days('κυριακη 27/12', 'πεμπτη 31/12') }, NOW)).toEqual([{ validFrom: '2026-12-26T22:00:00.000Z', validUntil: '2026-12-31T21:59:59.000Z' }]);
    expect(periodsOf({ range: false, days: days('τριτη 29/12', 'τεταρτη 30/12', 'πεμπτη 31/12') }, NOW)).toHaveLength(1);
    expect(periodsOf({ range: false, days: days('σαββατο 19/12', 'πεμπτη 24/12') }, NOW)!.map((p) => p.validUntil)).toEqual(['2026-12-19T21:59:59.000Z', '2026-12-24T21:59:59.000Z']);
  });
  it('goes over the new year and into summer time', () => {
    expect(periodsOf({ range: true, days: days('δευτερα 28/12', 'σαββατο 2/1') }, NOW)![0].validUntil).toBe('2027-01-02T21:59:59.000Z');
    expect(periodsOf({ range: true, days: days('δευτερα 21/6', 'σαββατο 26/6') }, new Date('2027-06-22T09:00:00Z'))![0].validFrom).toBe('2027-06-20T21:00:00.000Z');
  });
  it('is not clear with a wrong weekday, a day that does not exist or no days', () => {
    expect(periodsOf({ range: true, days: days('δευτερα 27/12', 'πεμπτη 31/12') }, NOW)).toBeNull();
    expect(periodsOf({ range: false, days: days('τριτη 31/11') }, NOW)).toBeNull();
    expect(periodsOf(null, NOW)).toBeNull();
  });
});

it('knows which two pages lie open together', () => {
  expect([1, 2, 3, 22, 23, 24].map((no) => facingPage(no, 24))).toEqual([null, 3, 2, 23, 22, null]);
});

describe('the name on the card', () => {
  const name = (lines: string[], more = {}) => {
    const parts = partsOf({ lines: lines.map((text) => ({ text, kind: text.startsWith('•') })), price: 1, per: 'one', unit: null, gift: null, ...more });
    return displayName(parts, { per: (more as { per?: string }).per ?? 'one' });
  };
  it('has the kinds before the size, and the gift last', () => {
    expect(name(['7DAYS κέικ 80γρ', '• κακάο / βανίλια'])).toBe('7DAYS κέικ κακάο / βανίλια 80γρ');
    expect(name(['PILS HELLAS μπύρα 330ml', '9+3 Δώρο'], { gift: { pay: 9, free: 3 } })).toBe('PILS HELLAS μπύρα 330ml 9+3 Δώρο');
    expect(name(['QUAKER granola • κλασικά 230γρ / Protein 180γρ'].flatMap((t) => { const [a, b] = t.split(' • '); return [a, `• ${b}`]; }))).toBe('QUAKER granola κλασικά / Protein 180-230γρ');
  });
  it('says when the price is for a kilo or a portion', () => {
    expect(name(['Μήλα κόκκινα'], { per: 'kilo' })).toBe('Μήλα κόκκινα (το κιλό)');
    expect(name(['Παστίτσιο'], { per: 'portion' })).toBe('Παστίτσιο (η μερίδα)');
  });
  it('counts packs with the printed price per kilo, and leaves them when it does not say', () => {
    const packs = { price: 2.19, unit: { per: 'kilo', value: 3.24, of: null } };
    expect(name(['ΑΛΛΑΤΙΝΗ πτι μπερ 225γρ 3τεμ'], packs)).toBe('ΑΛΛΑΤΙΝΗ πτι μπερ 3x225γρ');
    expect(name(['ΑΛΛΑΤΙΝΗ πτι μπερ 225γρ 3τεμ'])).toBe('ΑΛΛΑΤΙΝΗ πτι μπερ 225γρ 3τεμ');
  });
  it('joins a word cut at the end of a line, and writes litres as the app reads them', () => {
    expect(name(['SCHWA­', 'RZKOPF βαφή 60ml'])).toBe('SCHWARZKOPF βαφή 60ml');
    expect(name(['PEPSI 1,5λιτ'])).toBe('PEPSI 1,5lt');
  });
});

describe('an item we know', () => {
  const makers = [{ name: 'ΦΟΥΡΝΙΣΤΟ', also: [] }, { name: 'ΕΚΛΕΚΤΟ', also: ['εκλεκτό Μακεδονίας'] }];
  const parts = (name: string, size = '') => ({ name, kinds: [], details: [], size, gift: null, printed: `${name} ${size}` });
  it('has its maker in front, however it is written', () => {
    expect(splitMaker('φουρνιστό Μπουγάτσα', makers)).toEqual({ maker: 'ΦΟΥΡΝΙΣΤΟ', rest: 'Μπουγάτσα' });
    expect(splitMaker('Εκλεκτό Μακεδονίας κεφτεδάκια', makers)).toEqual({ maker: 'ΕΚΛΕΚΤΟ', rest: 'κεφτεδάκια' });
    expect(splitMaker('Μπουγάτσα', makers)).toEqual({ maker: null, rest: 'Μπουγάτσα' });
  });
  it('is found by its words, with or without the maker the leaflet prints as a picture', () => {
    const find = knownItems([{ code: 'dm-1', name: 'ΦΟΥΡΝΙΣΤΟ Μπουγάτσα κρέμα 850γρ' }, { code: 'dm-2', name: 'Τοματίνια 250γρ' }], makers);
    expect(find(parts('Μπουγάτσα κρέμα', '850γρ'))).toMatchObject({ code: 'dm-1', brand: 'ΦΟΥΡΝΙΣΤΟ' });
    expect(find(parts('ΤΟΜΑΤΊΝΙΑ', '250γρ'))).toMatchObject({ code: 'dm-2' });
    expect(find(parts('Μπουγάτσα κρέμα', '500γρ'))).toBeNull();
  });
  it('is not guessed between two makers', () => {
    const find = knownItems([{ code: 'dm-1', name: 'ΦΟΥΡΝΙΣΤΟ Βούτυρο 250γρ' }, { code: 'dm-2', name: 'ΕΚΛΕΚΤΟ Βούτυρο 250γρ' }], makers);
    expect(find(parts('Βούτυρο', '250γρ'))).toBeNull();
    expect(find(parts('Βούτυρο', '250γρ'), 'ΕΚΛΕΚΤΟ')).toMatchObject({ code: 'dm-2' });
  });
  it('is the one last seen, when an AI once wrote it down twice', () => {
    const find = knownItems([{ code: 'dm-1', name: 'Τοματίνια 250γρ', seen: '2026-11-20' }, { code: 'dm-2', name: 'Τοματίνια 250 gr', seen: '2026-12-23' }], makers, NOW);
    expect(find(parts('Τοματίνια', '250γρ'))).toMatchObject({ code: 'dm-2' });
  });
  it('keeps the maker it had yesterday, while its offer runs at the same price', () => {
    const known = [{ code: 'dm-1', name: 'Μπουγάτσα κρέμα 850γρ', seen: '2026-11-20' }, { code: 'dm-2', name: 'ΦΟΥΡΝΙΣΤΟ μπουγάτσα κρέμα 850γρ', price: 2.99, until: '2026-12-24T21:59:59Z', seen: '2026-12-23' }];
    const find = knownItems(known, makers, NOW);
    expect(find(parts('Μπουγάτσα κρέμα', '850γρ'), null, 2.99)).toMatchObject({ code: 'dm-2', brand: 'ΦΟΥΡΝΙΣΤΟ' });
    expect(find(parts('Μπουγάτσα κρέμα', '850γρ'), null, 3.49)).toMatchObject({ code: 'dm-1', brand: null });
  });
  it('keeps the code it has always had', () => {
    expect(itemCode({ name: 'McVITIES tartlets μπισκότα', variants: 'λεμόνι', size: '100γρ' })).toBe('dm-60e0de1c264e');
    expect(itemCode({ name: 'McVities  Tartlets ΜΠΙΣΚΟΤΑ', variants: 'Λεμόνι', size: '100 γρ' })).toBe('dm-60e0de1c264e');
  });
});

describe('toItems', () => {
  it('shows the offers of today with their own days', () => {
    const r = toItems([old], { now: NOW });
    expect([r.items.length, r.later, r.over, r.left]).toEqual([42, 0, 0, []]);
    expect(named(r, 'σοκολάτα 100γρ')).toMatchObject({ name: 'McVITIES tartlets μπισκότα σοκολάτα 100γρ', price: 0.99, originalPrice: 1.27, offerType: 'strikethrough', validFrom: '2026-12-16T22:00:00.000Z', validUntil: '2026-12-24T21:59:59.000Z' }); // the days of the page beside
    expect(named(r, 'CAJOLINE').validFrom).toBe('2026-12-20T22:00:00.000Z');
    expect(named(r, 'Κρεμμύδια')).toMatchObject({ name: 'Κρεμμύδια (το κιλό)', price: 0.59, description: 'Το κιλό', validFrom: '2026-12-23T22:00:00.000Z' });
    expect(named(r, 'Κουλούρι γεμιστό').description).toBe('Καταστήματα με φούρνο');
  });

  it('counts what begins later and what is over, and does not show it', () => {
    const early = toItems([old], { now: new Date('2026-12-18T08:00:00Z') });
    expect([early.items.length, early.later, early.starts]).toEqual([14, 28, '2026-12-18T22:00:00.000Z']);
    expect(early.items.every((i: Item) => i.printed.page === 14)).toBe(true);
    const after = toItems([old], { now: new Date('2026-12-25T08:00:00Z') });
    expect([after.items.length, after.over]).toEqual([0, 42]);
  });

  it('leaves out a misprint, and what no page gives days for', () => {
    const r = toItems([leaflet('new', [3, 16])], { now: new Date('2026-12-27T08:00:00Z') });
    expect(r.left).toHaveLength(16);
    expect(r.left[0]).toEqual({ page: 3, price: 5.35, name: 'Μπριζόλα χοιρινή άνευ οστού μαριναρισμένη 400γρ', why: 'price ÷ size is not the printed 13.83 per kilo' });
    expect(r.left[1].why).toBe('it is not clear on which days it holds');
  });

  const card = (name: string, price: number, more = {}) => ({ id: name, name, maker: null as string | null, price, oldPrice: null, per: 'one', unit: null, from: '21/12', until: '24/12', photo: null, tab: null, ...more });
  it("takes the website's word for the maker: the leaflet shows a logo, or once the wrong name", () => {
    const cards = [
      card('ULTREX αντιπιτυριδικό σαμπουάν 330ml', 2.99, { maker: 'ULTREX' }),
      card('ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ προφιτερόλ 180γρ', 1.69, { maker: 'ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ', oldPrice: 2.1 }),
      card('ΑΛΛΟ πράγμα 100γρ', 7.77, { maker: 'ΑΛΛΟ' }),
      card('ΑΥΡΙΟ προφιτερόλ 180γρ', 1.69, { maker: 'ΑΥΡΙΟ', from: '27/12', until: '31/12' }),
    ];
    const r = toItems([old], { now: NOW, cards });
    expect(named(r, 'σαμπουάν')).toMatchObject({ name: 'ULTREX αντιπιτυριδικό σαμπουάν 330ml', price: 2.99 });
    expect(named(r, 'προφιτερόλ')).toMatchObject({ name: 'ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ προφιτερόλ 180γρ', originalPrice: 2.1 });
    expect(r.alone.map((c: { name: string }) => c.name)).toEqual(['ΑΛΛΟ πράγμα 100γρ']);
    expect(r.items).toHaveLength(42);
  });

  it('leaves out what the website has at another price', () => {
    const r = toItems([old], { now: NOW, cards: [card('CONDITO τζατζίκι 900γρ', 2.49, { maker: 'CONDITO' })] });
    expect(r.left).toEqual([{ page: 22, price: 2.79, name: 'CONDITO τζατζίκι 900γρ', why: "the store's site has it for 2.49" }]);
  });

  it('keeps the code and the maker of an item we have', () => {
    const r = toItems([old], { now: NOW, known: [{ code: 'dm-old', name: 'ΔΙΚΟ ΜΑΣ Παριζάκι Mega Pack 800γρ' }], makers: [{ name: 'ΔΙΚΟ ΜΑΣ', also: [] }] });
    expect(named(r, 'αριζάκι')).toMatchObject({ chainItemcode: 'dm-old', name: 'ΔΙΚΟ ΜΑΣ παριζάκι Mega Pack 800γρ', printed: { known: true, brand: 'ΔΙΚΟ ΜΑΣ' } });
  });

  it('finds tomorrow what it wrote today: the same codes and names', () => {
    const cards = [card('ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ προφιτερόλ 180γρ', 1.69, { maker: 'ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ' }), card('ΕΠΙΛΟΓΕΣ ρετσίνα 3λιτ', 3.99, { maker: 'ΕΠΙΛΟΓΕΣ' })];
    // Written down three times by an AI, with other words each time.
    const before = ['Τοματίνια σε συσκευασία 250γρ', 'Τοματίνια 250γρ 250γρ', 'Προφιτερόλ 180γρ'].map((name, i) => ({ code: `dm-${i}`, name, seen: '2026-11-20' }));
    const first = toItems([old], { now: NOW, cards, known: before });
    const today = first.items.map((i: Item) => ({ code: i.chainItemcode, name: i.name, price: i.price, until: i.validUntil, seen: NOW }));
    const known = [...before.filter((b) => !today.some((t: { code: string }) => t.code === b.code)), ...today];
    const makers = ['ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ', 'ΕΠΙΛΟΓΕΣ'].map((name) => ({ name, also: [] }));
    const said = (r: Result) => r.items.map((i: Item) => `${i.chainItemcode} ${i.name}`);
    expect(said(toItems([old], { now: NOW, cards, known, makers }))).toEqual(said(first));
    expect(said(toItems([old], { now: NOW, known, makers }))).toEqual(said(first)); // and with the website down
  });

  it('shows an offer once, and not at all when it is printed with two prices', () => {
    const cover = (price: number) => ({ ...blank, days: span, offers: old[21].offers.filter((o: { price: number }) => o.price === 2.79).map((o: object) => ({ ...o, page: 1, price, unit: null })) });
    expect(toItems([[cover(2.79), ...old.slice(1)]], { now: NOW }).items).toHaveLength(42);
    const r = toItems([[cover(2.99), ...old.slice(1)]], { now: NOW });
    expect(r.items).toHaveLength(41);
    expect(r.left[0].why).toBe('printed twice with two prices');
  });

  it("lets the website's cards stand in for a leaflet that cannot be read", () => {
    const cards = [card('CONDITO τζατζίκι 900γρ', 2.79, { maker: 'CONDITO' }), card('Μήλα', 1.49, { per: 'kilo' })];
    expect(cards.every((c) => cardHolds(c, NOW))).toBe(true);
    const r = toItems([[], pagesOf(cards)], { now: NOW, cards });
    expect(r.items.map((i: Item) => [i.name, i.price, i.validUntil])).toEqual([['CONDITO τζατζίκι 900γρ', 2.79, '2026-12-24T21:59:59.000Z'], ['Μήλα (το κιλό)', 1.49, '2026-12-24T21:59:59.000Z']]);
  });
});
