import { describe, expect, it } from 'vitest';
import { labelFits, priceFitsSize, readDays, readDetails, readPage, troublesOf, weightsOf } from './lidl-leaflet.mjs';

type Box = [number, number, number, number];
type Run = { text: string; box: Box; color: string; font: string; z: number };
const FONT = { price: 'LidlFontPrice-Bold', name: 'LidlFontCondPro-Bold', detail: 'LidlFontCondPro-Book', label: 'LidlFontPro-Bold', old: 'LidlFontPro-Book', star: 'LidlFontPro-BoldItalic' };
let z = 0;
const run = (kind: keyof typeof FONT, text: string, x: number, y: number, more: Partial<Run> = {}): Run => {
  const [w, h] = kind === 'price' ? [18, 24] : [5, 9];
  return { text, box: [x, y, x + text.length * w, y + h], color: '0,0,0', font: FONT[kind], z: z++, ...more };
};
const W = 520;
const H = 800;
/** A page with these words, and the same page drawn: `under` are words of an older leaflet beneath a picture. */
function read(runs: Run[], { shapes = [], images = [], under = [] }: { shapes?: Box[]; images?: Box[]; under?: Run[] } = {}) {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (const { box, color } of runs) {
    const c = color.split(',').map(Number);
    for (let y = Math.floor(box[1]); y < Math.min(H, box[3]); y++) for (let x = Math.floor(box[0]); x < Math.min(W, box[2]); x++) for (let k = 0; k < 3; k++) data[(y * W + x) * 4 + k] = c[k];
  }
  return readPage({ no: 7, width: W, height: H, runs: [...under.map((r) => ({ ...r, z: r.z - 1000 })), ...runs], shapes: shapes.map((box) => ({ box })), images: images.map((box) => ({ box })) }, { data, width: W, height: H });
}
/** One offer as Lidl prints it: the name with its small print, the price right of it, a label over that. */
const offer = (x: number, y: number, name: string[], details: string[], price: string, label?: string, old?: string): Run[] => [
  ...name.map((t, i) => run('name', t, x, y + i * 11)),
  ...details.map((t, i) => run('detail', t, x, y + (name.length + i) * 11)),
  run('price', price, x + 140, y + 12),
  ...(label ? [run('label', label, x + 142, y)] : []),
  ...(old ? [run('old', old, x + 180, y)] : []),
];
const strip = (text: string, x = 10, y = 4) => run('label', text, x, y);
const ROQUEFORT = (x = 20, y = 100) => offer(x, y, ['DELUXE', 'Τυρί Roquefort'], ['100 g', '1 Kg = Από 29,90€', 'σε 23,90€'], '2,39€', '-20%', '2,99€');

describe('readPage', () => {
  it('reads an offer with everything that is printed for it', () => {
    const { offers, left, days, printed } = read([strip('Από Τετάρτη 23.12.'), ...ROQUEFORT()]);
    expect(left).toEqual([]);
    expect(printed).toBe(1);
    expect(days).toEqual({ from: { day: 23, month: 12 }, until: null });
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      page: 7, name: ['DELUXE', 'Τυρί Roquefort'], size: '100 g', unit: { per: 'kilo', value: 23.9, old: 29.9 },
      price: 2.39, oldPrice: 2.99, percent: 20, plus: false, plusPrice: null, days: { from: { day: 23, month: 12 }, until: null },
    });
  });

  it('does not read what lies hidden under a picture', () => {
    const { offers, days } = read([strip('Από Τετάρτη 23.12.'), ...ROQUEFORT()], { under: [strip('Από Πέμπτη 04.06.'), run('price', '9,99€', 300, 400), run('name', 'ARGUS', 200, 400), run('detail', '500 ml', 200, 411)] });
    expect(offers).toHaveLength(1);
    expect(days?.from).toEqual({ day: 23, month: 12 });
  });

  it('gives the right price to each of two neighbours', () => {
    const { offers } = read([strip('Από Τετάρτη 23.12.'), ...ROQUEFORT(20, 100), ...offer(270, 100, ['ALESTO', 'Καρύδια XXL'], ['500 g', '1 Kg = 8,98€'], '4,49€', '-25%', '5,99€')]);
    expect(offers.map((o) => [o.name.join(' '), o.price, o.oldPrice])).toEqual([['DELUXE Τυρί Roquefort', 2.39, 2.99], ['ALESTO Καρύδια XXL', 4.49, 5.99]]);
  });

  it('believes a crossed-out price only when the label proves it', () => {
    const { offers } = read([strip('Από Τετάρτη 23.12.'), ...offer(20, 100, ['COCA COLA'], ['1 L'], '1,49€', '-20%', '8,85€')]);
    expect(offers[0].oldPrice).toBeNull();
    expect(offers[0].percent).toBe(20);
  });

  it('knows a price with the app from the price for everyone', () => {
    const both = read([strip('Από Τετάρτη 23.12.'), ...offer(20, 100, ['SILVERCREST', 'Βραστήρας'], ['Κάθε συσκ.'], '59€'), run('price', '49€', 160, 148, { box: [158, 148, 230, 180] }), run('label', 'Με Lidl Plus', 160, 138)]);
    expect(both.offers).toHaveLength(1);
    expect(both.offers[0]).toMatchObject({ price: 59, plusPrice: 49, plus: false });
    const only = read([strip('Από Τετάρτη 23.12.'), ...offer(20, 100, ['FAMOUS GROUSE', 'Ουίσκι Scotch'], ['700 ml', 'Έως 3 συσκ.'], '17,99€', 'Με Lidl Plus -16%', '21,50€')]);
    expect(only.offers[0]).toMatchObject({ price: 17.99, plus: true, oldPrice: 21.5, limit: 'Έως 3 συσκ.', size: '700 ml' });
  });

  it('says what it could not read', () => {
    const { offers, left } = read([strip('Από Τετάρτη 23.12.'), ...ROQUEFORT(), run('price', '5,99€', 300, 600)]);
    expect(offers).toHaveLength(1);
    expect(left).toEqual([{ page: 7, price: 5.99, why: 'no name is printed beside the price' }]);
  });

  it('does not make 239 € or 39 € of a «2» and small cents that stand apart', () => {
    const drill = (...price: Run[]) => read([strip('Από Τετάρτη 23.12.'), run('name', 'PARKSIDE', 20, 100), run('name', 'Τρυπάνι', 20, 111), run('detail', 'Κάθε συσκ.', 20, 122), ...price]);
    const cents = (x: number, color = '0,0,0') => run('price', '39€', x, 112, { box: [x, 112, x + 20, 124], color });
    for (const price of [[run('price', '2', 160, 112), cents(180)], [run('price', '2', 160, 112), cents(180, '200,0,0')], [run('price', '2,', 160, 112), cents(198, '200,0,0')]]) {
      const { offers, left } = drill(...price);
      expect(offers).toEqual([]);
      expect(left[0].why).toBe('a price that is no number');
    }
    expect(drill(run('price', '2', 160, 112), run('price', ',', 178, 130, { box: [178, 130, 183, 138] }), cents(184)).offers[0].price).toBe(2.39);
    expect(drill(run('price', '1', 160, 112), run('price', '29€', 178, 112)).offers[0].price).toBe(129);
  });

  it('takes a page without a strip as one without days', () => {
    expect(read(ROQUEFORT()).offers[0].days).toBeNull();
  });

  it('follows the strip over each column of a front page', () => {
    const { offers } = read(
      [strip('Κυριακή 27.12.', 20, 60), strip('Από Δευτέρα 28.12.', 290, 60), ...ROQUEFORT(20, 100), ...offer(270, 100, ['ALESTO', 'Καρύδια XXL'], ['500 g', '1 Kg = 8,98€'], '4,49€')],
      { shapes: [[0, 50, 260, 75], [260, 50, 520, 75]] },
    );
    expect(offers.map((o) => o.days)).toEqual([{ from: { day: 27, month: 12 }, until: { day: 27, month: 12 } }, { from: { day: 28, month: 12 }, until: null }]);
  });

  it('follows a star on a card, written at an angle in pieces', () => {
    const star = [run('star', 'Από', 20, 210), run('star', 'Δευ', 20, 222), run('star', 'τ', 35, 221), run('star', 'έρα', 40, 220), run('star', '28.', 20, 234), run('star', '12.', 36, 233)];
    const { offers, stars } = read(
      [strip('Από Τετάρτη 23.12.'), ...ROQUEFORT(20, 100), ...star, ...offer(80, 220, ['ALESTO', 'Καρύδια XXL'], ['500 g', '1 Kg = 8,98€'], '4,49€')],
      { shapes: [[10, 200, 400, 400]] },
    );
    expect(stars).toBe(1);
    expect(offers.map((o) => o.days?.from.day)).toEqual([23, 28]);
  });
});

describe('readDetails', () => {
  it('tells the size, the kinds, the limit and the price per kilo apart', () => {
    expect(readDetails(['Κάθε συσκ. 150 g', '1 Kg = Από 13,27€', 'σε 10,60€', 'Έως 3 συσκ.'])).toEqual({ size: 'Κάθε συσκ. 150 g', kinds: [], limit: 'Έως 3 συσκ.', unit: { per: 'kilo', value: 10.6, old: 13.27 } });
    expect(readDetails(['με τυρί / με σπανάκι', '850 g'])).toMatchObject({ size: '850 g', kinds: ['με τυρί / με σπανάκι'] });
  });

  it('puts a size back together that runs over two lines', () => {
    expect(readDetails(['10 τεμ. / 12 τεμ. /', '14 τεμ.'])).toMatchObject({ kinds: ['10 τεμ. / 12 τεμ. / 14 τεμ.'] });
  });

  it('does not take «1 Kg = 0€» for a price', () => {
    expect(readDetails(['500 g', '1 Kg = 0€']).unit).toBeNull();
  });
});

describe('the price per kilo as a proof', () => {
  it('reads every way Lidl writes an amount', () => {
    expect(weightsOf('4 L + 1 L δώρο')).toContain(5);
    expect(weightsOf('24 x 250 ml')).toEqual([6]);
    expect(weightsOf('105 g (3 τεμ.)')).toEqual([0.105]);
    expect(weightsOf('300 g 2 + 1 δώρο')).toContain(0.9);
    expect(weightsOf('5 + 1 δώρο x 330 ml')).toContain(1.98);
    expect(weightsOf('Κάθε συσκ.')).toEqual([]);
  });

  it('agrees or does not', () => {
    const kilo = (value: number) => ({ per: 'kilo', value, old: null });
    expect(priceFitsSize({ price: 2.39, size: '100 g', unit: kilo(23.9) })).toBe(true);
    expect(priceFitsSize({ price: 2.39, size: '100 g', unit: kilo(29.9) })).toBe(false);
    expect(priceFitsSize({ price: 0.24, size: '5 x 0,3 g', unit: kilo(160) })).toBe(true);
    expect(priceFitsSize({ price: 2.39, size: '100 g', unit: null })).toBeNull();
  });

  it('and the label too', () => {
    expect(labelFits({ price: 2.39, percent: 20, less: null }, 2.99)).toBe(true);
    expect(labelFits({ price: 1.49, percent: 20, less: null }, 8.85)).toBe(false);
    expect(labelFits({ price: 8.99, percent: null, less: 1 }, 9.99)).toBe(true);
  });
});

it('reads the days as printed', () => {
  expect(readDays('Από Τετάρτη 23.12.')).toEqual({ from: { day: 23, month: 12 }, until: null });
  expect(readDays('Κυριακή 27.12.')).toEqual({ from: { day: 27, month: 12 }, until: { day: 27, month: 12 } });
  expect(readDays('Σάββατο 19.12. & Κυριακή 20.12.')).toEqual({ from: { day: 19, month: 12 }, until: { day: 20, month: 12 } });
  expect(readDays('Μόνο για λίγο')).toBeNull();
});

describe('troublesOf', () => {
  const words = Array.from({ length: 30 }, () => ({ runs: Array(40) }));
  const one = { name: ['X'], price: 2.39, size: '100 g', unit: { per: 'kilo', value: 23.9, old: null }, percent: 20, less: null, oldPrice: 2.99 };
  const pages = (offers: object[], more = {}) => [{ no: 1, offers, left: [] as object[], days: { from: { day: 23, month: 12 }, until: null }, stars: 0, printed: offers.length, ...more }];
  const many = (n: number, more = {}) => Array.from({ length: n }, () => ({ ...one, ...more }));

  it('trusts a leaflet whose numbers hold together', () => {
    expect(troublesOf(words, pages(many(200)))).toEqual([]);
  });

  it('says why another cannot be trusted', () => {
    const says = (p: ReturnType<typeof pages>, w: { runs: unknown[] }[] = words) => troublesOf(w, p).join(' | ');
    expect(says(pages(many(20)))).toMatch('only 20 offers');
    expect(says(pages(many(200)), words.map((_, i) => ({ runs: i < 10 ? [] : Array(40) })))).toMatch('10 of 30 pages have no words');
    expect(says(pages(many(200), { days: null }))).toMatch('no page says on which days');
    expect(says(pages([...many(50), ...many(150, { unit: null })]))).toMatch('only 50 of 200 prices could be checked');
    expect(says(pages([...many(150), ...many(50, { price: 3.39 })]))).toMatch('50 of 200 prices do not agree');
    expect(says(pages([...many(150), ...many(50, { oldPrice: null })]))).toMatch('50 of 200 labels');
    expect(says(pages(many(200), { left: Array(50).fill({}) }))).toMatch('50 of 250 prices could not be read');
  });
});
