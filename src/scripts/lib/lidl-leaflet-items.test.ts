import { describe, expect, it } from 'vitest';
import { athensTime } from './athens-dates.mjs';
import { isPackOnly, leafletCode, likeness, nameOf, periodOf, sayingOf, toItems, vocabulary } from './lidl-leaflet-items.mjs';

type Day = { day: number; month: number };
type Days = { from: Day; until: Day | null };
type Print = { page: number; name: string[]; size: string | null; kinds: string[]; limit: string | null; unit: { per: string; value: number; old: number | null } | null; price: number; plus: boolean; plusPrice: number | null; oldPrice: number | null; percent: number | null; less: number | null; gift: string | null; label: string | null; days: Days | null };
type Site = { code: string; name: string; maker: string | null; photo?: string | null; prices: number[]; price: number | null; days: { from: Date | null; until: Date | null } | null; ordinary: boolean };
type Known = { code: string; name: string; price: number | null };

const on = (day: number, month = 12): Days => ({ from: { day, month }, until: null });
const at = (month: number, day: number, ...clock: number[]) => athensTime(month === 1 ? 2027 : 2026, month, day, ...clock);
const WEEK = { from: at(12, 23), until: at(12, 31, 23, 59, 59) };
const LAST = { from: at(12, 17), until: at(12, 24, 23, 59, 59) };
const print = (name: string, size: string | null, price: number, more: Partial<Print> = {}): Print => ({
  page: 1, name: [name], size, kinds: [], limit: null, unit: null, price, plus: false, plusPrice: null, oldPrice: null, percent: null, less: null, gift: null, label: 'Μόνο για λίγο', days: on(23), ...more,
});
const shop = (name: string, price: number, more: Partial<Site> = {}): Site => ({ code: '100', name, maker: null, photo: null, prices: [price], price: null, days: WEEK, ordinary: false, ...more });

// Most of a leaflet stands on the site too; without that it is not believed.
const BOTH = ['Αλάτι', 'Ζάχαρη', 'Ρύζι', 'Μέλι', 'Ψωμί', 'Λάδι', 'Φέτα', 'Κρέμα'].map((name, i) => ({ name, price: 50 + i }));
const sheet = (offers: Print[], more = {}) => [...Map.groupBy([...BOTH.map((b) => print(b.name, '500 g', b.price, { page: 90 })), ...offers], (o) => o.page)]
  .map(([no, list]) => ({ no, offers: list, left: [], days: on(23), stars: 0, printed: list.length, ...more }));
const leaflet = (offers: Print[], more = {}) => ({ name: 'this week', ...WEEK, pages: sheet(offers), ...more });
const today = at(12, 24, 12);
const run = (offers: Print[], { site = [], known = [], now = today, leaflets }: { site?: Site[]; known?: Known[]; now?: Date; leaflets?: ReturnType<typeof leaflet>[] } = {}) =>
  toItems(leaflets ?? [leaflet(offers)], { site: [...BOTH.map((b, i) => shop(`${b.name} 500g`, b.price, { code: String(i) })), ...site], known, now });
const names = (r: ReturnType<typeof run>) => r.items.map((i) => i.name);

describe('what the site has too', () => {
  it('is not taken from the paper, under whatever name Lidl gives it there', () => {
    const same: [string, string | null, number, string, string | null][] = [
      ['Donut σοκολάτα', '105 g (3 τεμ.)', 1.35, 'Donut σοκολάτα 3x35g', null],
      ['BELBAKE Βανίλιες κάψουλες', '5 x 0,3 g', 0.24, 'BELBAKE Κάψουλες βανίλιας 5x0,3g', 'BELBAKE'],
      ['CHEF SELECT Μελιτζανοσαλάτα κλασική / Αγιορείτικη', 'Κάθε συσκ. 450 g', 1.64, 'CHEF SELECT Μελιτζανοσαλάτα ποικιλία 450g', 'CHEF SELECT'],
      ['CHEF SELECT Τζατζίκι με έξτρα παρθένο ελαιόλαδο', '450 g', 1.64, 'CHEF SELECT Τζατζίκι με εξαιρετικά παρθένο ελαιόλαδο 450g', 'CHEF SELECT'],
      ['ΕΥ Εξαιρετικό παρθένο ελαιόλαδο XXL', '4 L + 1 L δώρο', 24.89, 'ΕΥ Εξαιρετικά παρθένο ελαιόλαδο XXL 4lt+1lt δώρο', 'ΕΥ'],
      ['Ρολό αρνί γεμιστό με γραβιέρα', 'Το κιλό', 19.99, 'Ρολό αρνιού γεμιστό με γραβιέρα', null],
      ["LET'S HAVE A PARTY Τσιπς Tortilla", 'Κάθε συσκ. 375 g', 2.19, "LET'S HAVE A PARTY! Σνακ Tortilla XXL ποικιλία 375g", "LET'S HAVE A PARTY!"],
      ['PARKSIDE PERFORMANCE Φορτιστής επαναφορτιζόμενων μπαταριών smart 20 V / 12 A PLGS 2012 A1', 'Κάθε συσκ.', 34.99, 'PARKSIDE PERFORMANCE Φορτιστής επαναφορτιζόμενων μπαταριών smart 20V PLGS 2012 A1', 'PARKSIDE PERFORMANCE'],
      ['Βιβλίο για ενήλικες/ παιδιά', 'Κάθε συσκ.', 5.99, 'Βιβλία για ενήλικες', null],
    ];
    for (const [paper, size, price, name, maker] of same) expect(names(run([print(paper, size, price)], { site: [shop(name, price, { maker })] })), paper).toEqual([]);
  });

  it('is not confused with another item at the same price', () => {
    const other: [string, string | null, number, string, string | null][] = [
      ['ALESTO Καρύδια XXL', '500 g', 4.49, 'ALESTO Μείγμα από ξηρούς καρπούς XXL 500g', 'ALESTO'],
      ['CONFISERIE FIRENZE Πάστες αμυγδάλου / σοκολάτας', 'Κάθε συσκ. 150 g', 1.59, 'CONFISERIE FIRENZE Kωκ 150g', 'CONFISERIE FIRENZE'],
      ['CHEF SELECT Ταραμοσαλάτα', '450 g', 1.49, 'CHEF SELECT Κηπουρού 450g', 'CHEF SELECT'],
      ['PERLENBACHER Μπύρα Lager Βαυαρίας 4,7% Vol.', '500 ml', 0.79, 'ARGUS Ελληνική μπύρα Lager 5% Vol. 500ml', 'ARGUS'],
      ['ESMARA Μποτάκια Premium', 'Κάθε συσκ.', 19.99, 'ESMARA MEN Μποτάκια Premium', 'ESMARA MEN'],
      ['PARKSIDE Σετ μεταφοράς επίπλων', 'Κάθε συσκ.', 8.99, 'PARKSIDE Σετ bits Impact PBSI 40 A1', 'PARKSIDE'],
      ['Διάφορα ανθοφόρα φυτά', 'Κάθε τεμ.', 2.49, 'Διάφορα μίνι-φυτά', null],
    ];
    for (const [paper, size, price, name, maker] of other) expect(names(run([print(paper, size, price)], { site: [shop(name, price, { maker })] })), paper).toHaveLength(1);
  });

  it('wins when it has another price today for the same words', () => {
    const { items, left } = run([print('ALESTO Καρύδια XXL', '500 g', 4.49)], { site: [shop('ALESTO Καρύδια XXL 500g', 4.29, { code: '7', maker: 'ALESTO' })] });
    expect(items).toEqual([]);
    expect(left[0].why).toBe('the site has it on offer at another price');
    // Next week's price does not speak for today.
    expect(names(run([print('ALESTO Καρύδια XXL', '500 g', 4.49)], { site: [shop('ALESTO Καρύδια XXL 500g', 4.29, { code: '7', maker: 'ALESTO', days: { from: at(12, 28), until: at(1, 5) } })] }))).toEqual(['ALESTO Καρύδια XXL 500g']);
  });
});

describe('what only the paper has', () => {
  it('becomes an offer in the words of the leaflet, until its last day', () => {
    const { items } = run([print('ALESTO Καρύδια XXL', '500 g', 4.49, { oldPrice: 5.99, percent: 25, label: '-25%', unit: { per: 'kilo', value: 8.98, old: 11.98 } })]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: 'ALESTO Καρύδια XXL 500g', price: 4.49, originalPrice: 5.99, offerType: 'strikethrough', barcode: null, imageUrl: null, description: '500g',
      validFrom: '2026-12-22T22:00:00.000Z', validUntil: '2026-12-31T21:59:59.000Z', chainItemcode: leafletCode('ALESTO Καρύδια XXL 500g'),
    });
    expect(items[0].printed).toMatchObject({ page: 1, own: true, size: '500g' });
  });

  it('takes the number and the photo of an ordinary product of the site', () => {
    const { items } = run([print('ALESTO Καρύδια XXL', '500 g', 4.49, { oldPrice: 5.99, label: '-25%' })], { site: [shop('ALESTO Καρύδια XXL 500g', 4.49, { code: '77', maker: 'ALESTO', photo: 'https://lidl/1.jpg', days: null, ordinary: true, price: 5.99 })] });
    expect(items[0]).toMatchObject({ chainItemcode: '77', imageUrl: 'https://lidl/1.jpg' });
    expect(items[0].printed.own).toBe(false);
  });

  it('takes the number of an item we know when a price proves it', () => {
    const paper = print('ALESTO Καρύδια XXL', '500 g', 4.49, { oldPrice: 5.99, label: '-25%' });
    const known = (price: number | null) => run([paper], { known: [{ code: '88', name: 'ALESTO Καρύδια XXL 500g', price }] }).items[0].chainItemcode;
    expect(known(5.99)).toBe('88');
    expect(known(null)).toBe('88');
    expect(known(7.49)).toBe(leafletCode('ALESTO Καρύδια XXL 500g'));
  });

  it('is one item when the front page and the inside, or two weeks, print it', () => {
    const front = print('ALESTO Καρύδια XXL', '500 g', 4.49, { oldPrice: 5.99 });
    const { items } = run([front, { ...front, page: 27 }]);
    expect(items).toHaveLength(1);
    expect(items[0].printed.prints.map((p) => p.page)).toEqual([1, 27]);
  });

  it('is for everyone when last week it was with the app and this week it is for all', () => {
    const grouse = (more: Partial<Print>) => print('FAMOUS GROUSE Ουίσκι Scotch 40% Vol.', '700 ml', 17.99, { oldPrice: 21.5, ...more });
    const last = { name: 'last week', ...LAST, pages: sheet([grouse({ plus: true, limit: 'Έως 3 συσκ.', label: 'Με Lidl Plus -16%', days: on(17) })]).map((p) => ({ ...p, offers: p.offers.map((o) => (o.page === 90 ? { ...o, days: on(23) } : o)) })) };
    const { items } = run([], { leaflets: [last, leaflet([grouse({ label: '-16%' })])] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ offerType: 'strikethrough', price: 17.99, validUntil: '2026-12-31T21:59:59.000Z' });
  });

  it('says when a price is only with the app, and leaves it out without the price for others', () => {
    const plus = (more: Partial<Print>) => run([print('CHEF SELECT Ρώσικη', '450 g', 1.49, { plus: true, label: 'Με Lidl Plus', limit: 'Έως 3 συσκ.', ...more })]);
    expect(plus({ oldPrice: 1.99 }).items[0]).toMatchObject({ offerType: 'member', originalPrice: 1.99, description: 'Με Lidl Plus, έως 3 συσκευασίες · 450g' });
    expect(plus({}).items).toEqual([]);
    expect(plus({}).left[0].why).toBe('what it costs without Lidl Plus is not printed');
  });

  it('holds only on its days', () => {
    const at28 = [print('ALESTO Καρύδια XXL', '500 g', 4.49, { days: on(28) })];
    expect(run(at28)).toMatchObject({ items: [], later: 1 });
    expect(names(run(at28, { now: at(12, 28, 0, 5) }))).toHaveLength(1);
    const sunday = [print('ALESTO Καρύδια XXL', '500 g', 4.49, { days: { from: { day: 23, month: 12 }, until: { day: 23, month: 12 } } })];
    expect(run(sunday)).toMatchObject({ items: [], over: 1 });
  });

  it('is left out when a number does not fit', () => {
    const wrong = run([print('ALESTO Καρύδια XXL', '500 g', 4.49, { unit: { per: 'kilo', value: 11.98, old: null } })]);
    expect(wrong.items).toEqual([]);
    expect(wrong.left[0].why).toMatch('price ÷ size is not the printed 11.98');
    const twice = run([print('ALESTO Καρύδια XXL', '500 g', 4.49), print('ALESTO Καρύδια XXL', '500 g', 4.99, { page: 2 })]);
    expect(twice.items).toEqual([]);
    expect(twice.left[0].why).toBe('printed twice with two prices');
  });

  it('does not take the price of the product beside it, though that one has its «-20%»', () => {
    const walnuts = (price: number, oldPrice: number, percent: number) => run([print('ALESTO Καρύδια XXL', '500 g', price, { oldPrice, percent, label: `-${percent}%`, unit: { per: 'kilo', value: 8.98, old: 11.98 } })]);
    expect(walnuts(4.49, 5.99, 25).items).toHaveLength(1);
    expect(walnuts(2.39, 2.99, 20)).toMatchObject({ items: [], left: [{ why: 'price ÷ size is not the printed 8.98 per kilo' }] });
    expect(walnuts(2.39, 3.19, 25).items).toEqual([]); // the neighbour is 25% off too
    // As printed on 17/12 and 23/12: olives without their juice, and a slip in one of the two prices per kilo.
    expect(run([print('CHEF SELECT Ελιές Καλαμών ροδέλες', '400 g', 1.59, { oldPrice: 1.99, percent: 20, label: '-20%', unit: { per: 'kilo', value: 4.18, old: 5.24 } })]).items).toHaveLength(1);
    expect(run([print('Σύκα αποξηραμένα', 'Συσκ. 400 g', 3.59, { oldPrice: 4.79, percent: 25, label: '-25%', unit: { per: 'kilo', value: 9.48, old: 11.97 } })]).items).toHaveLength(1);
  });

  it('is no offer at the price it always has, unless something is said about it', () => {
    const known = [{ code: '88', name: "MAX'S WORLD Στικς για σκύλους 16x11g", price: 2.99 }];
    const sticks = (label: string | null) => run([print("MAX'S WORLD Στικς για σκύλους", '16 x 11 g', 2.99, { label })], { known });
    expect(sticks(null).left[0].why).toBe('its ordinary price');
    expect(sticks('Μόνο για λίγο').items).toHaveLength(1);
  });

  it('needs a day: the page\'s own, or the one the site gives for its neighbours', () => {
    const undated = { ...print('MAX\'S WORLD Μπουκίτσες σε ζελέ', '6 x 400 g', 4.49, { page: 28 }), days: null };
    expect(run([undated]).left[0].why).toBe('no day is printed on its page');
    const mate = { ...print('ZOOFARI Άμμος για γάτες', '10 kg', 3.99, { page: 28 }), days: null };
    const { items } = run([undated, mate], { site: [shop('ZOOFARI Άμμος για γάτες 10kg', 3.99, { maker: 'ZOOFARI' })] });
    expect(items[0]).toMatchObject({ price: 4.49, validFrom: '2026-12-22T22:00:00.000Z', validUntil: '2026-12-31T21:59:59.000Z' });
  });
});

describe('a leaflet that does not agree with the site', () => {
  const walnuts = print('ALESTO Καρύδια XXL', '500 g', 4.49);
  it('is not used when the site has little of it', () => {
    const strange = leaflet(Array.from({ length: 30 }, (_, i) => print(`ALESTO ${'ΑΒΓΔΕΖΗΘ'[i % 8]}${'ΚΛΜΝ'[i % 4]}${'ΠΡΣΤ'[Math.floor(i / 8)]}ΩΡ`, '500 g', 4.49 + i, { page: 2 + i })));
    const r = run([], { leaflets: [strange] });
    expect(r.items).toEqual([]);
    expect(r.agreed[0].why).toMatch(/only 8 of its 38 offers are on the site/);
  });

  it('is not used when its days are others, and the other leaflet still is', () => {
    const early = { name: 'wrong days', ...LAST, pages: sheet([print('ALESTO Κάσιους', '200 g', 2.29, { days: on(17) })]).map((p) => ({ ...p, offers: p.offers.map((o) => ({ ...o, days: on(17) })) })) };
    const r = run([], { leaflets: [early, leaflet([walnuts])] });
    expect(names(r)).toEqual(['ALESTO Καρύδια XXL 500g']);
    expect(r.agreed.map((a) => [a.name, Boolean(a.why)])).toEqual([['wrong days', true], ['this week', false]]);
  });
});

describe('«Κάθε συσκ.»', () => {
  it('is a tool or a book when nothing follows, and food when its amount does', () => {
    expect(['Κάθε συσκ.', 'Κάθε συσκευασία'].map(isPackOnly)).toEqual([true, true]);
    expect(['Κάθε συσκ. 180 g', 'Κάθε συσκ. 8 x 330 ml', 'Κάθε συσκ. 12 τεμ.', 'Το τεμ.', 'Το κιλό', '500 g', undefined].map(isPackOnly)).toEqual(Array(7).fill(false));
  });
});

describe('names', () => {
  it('joins a word the line broke, and keeps a real hyphen', () => {
    const isWord = vocabulary(['Στήριγμα πλάτης', 'Μαξιλάρι για τον αυχένα']);
    expect(nameOf(['W5', 'Απορρυπα\u0002', 'ντικό πιάτων'], isWord)).toBe('W5 Απορρυπαντικό πιάτων');
    expect(nameOf(['Μαξιλάρι πλάτης\u0002', 'αυχένα'], isWord)).toBe('Μαξιλάρι πλάτης-αυχένα');
  });

  it('drops the number of a photo and the accents of Greek capitals', () => {
    expect(nameOf(['[ 1 ] ESMARA KIDS', 'Πιτζάμα fleece'])).toBe('ESMARA KIDS Πιτζάμα fleece');
    expect(nameOf(['ΔΙΌΠΤΡΑ', 'Βιβλίο'])).toBe('ΔΙΟΠΤΡΑ Βιβλίο');
    expect(nameOf(['CARRÉ', 'Τυρί'])).toBe('CARRÉ Τυρί');
  });

  it('says 0 for two makers, and half the words are enough only for the same maker and size', () => {
    expect(likeness(sayingOf('ESMARA Μποτάκια', 'ESMARA'), sayingOf('ESMARA MEN Μποτάκια', 'ESMARA MEN'))).toBe(0);
    const [a, b] = [sayingOf('BELBAKE Βανίλιες φιαλίδια', 'BELBAKE'), sayingOf('BELBAKE Κάψουλες βανίλιας', 'BELBAKE')];
    expect(likeness(a, b)).toBe(0);
    expect(likeness(a, b, true)).toBeGreaterThan(0);
  });

  it('keeps one code as long as Lidl prints the same words', () => {
    expect(leafletCode('ALESTO Καρύδια XXL 500g')).toBe(leafletCode('Alesto καρύδια xxl 500g'));
    expect(leafletCode('ALESTO Καρύδια XXL 500g')).not.toBe(leafletCode('ALESTO Καρύδια XXL 200g'));
  });
});

it('finds the year of a printed day over the new year', () => {
  const l = { from: at(12, 29), until: at(1, 5, 23, 59, 59) };
  expect(periodOf(on(2, 1), l)!.from.toISOString()).toBe('2027-01-01T22:00:00.000Z');
  expect(periodOf(on(29), l)).toEqual(l);
  expect(periodOf(on(4, 6), l)).toBeNull(); // a day of an older leaflet
});
