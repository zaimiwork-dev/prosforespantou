import { describe, expect, it } from 'vitest';
import { NAMES, readings } from './__fixtures__/paper-page';
import { bigPrices, cutsOf, fitsUnit, labelled, leftOut, oldPrice, readPage, sectionDates, unitPrices } from './paper-page.mjs';
import { lexicon } from './paper-words.mjs';

const line = (...words: [string, number, number, number, number][]) => ({ way: 'full', lang: 'el', words: words.map(([t, ...b]) => ({ t, b })) });
const times = <T>(n: number, x: T) => Array.from({ length: n }, () => x);
const page = readPage(readings, lexicon([...NAMES, ...NAMES]));
const named = (text: string) => page.items.find((i) => i.text.startsWith(text));

describe('a real page, read many times with many mistakes', () => {
  it('has every price once', () => {
    expect(page.items.map((i) => i.price).sort((a, b) => a - b)).toEqual([72, 99, 109, 148, 159, 169, 198, 198, 205, 229]);
  });

  it('gives a price its own name, what it is for and its proof', () => {
    expect(named('Πατάτες baby')).toMatchObject({ price: 198, text: 'Πατάτες baby POTATO GURU για airfryer 750γρ.', proof: true, english: true, mutual: true, unsure: [], figures: [], marks: [] });
    expect(named('Μήλα')).toMatchObject({ price: 198, text: 'Μήλα delicious Πιλαφά Τριπόλεως Π.Ο.Π.', proof: null, marks: ['kilo'], unsure: [] });
    expect(named('Κρεμμυδάκι')).toMatchObject({ price: 99, text: 'Κρεμμυδάκι φρέσκο VEGIFRESH κομμένο πλυμένο 165γρ.', proof: true });
  });

  it('says which word it could not read', () => {
    expect(named('Πατάτες πλυμένες')?.unsure).toEqual(['ισκΙνες']); // «συσκ/νες»
  });

  it('knows that the upper half held until the 21st and the lower one from the 22nd', () => {
    expect(named('Κλημεντίνες')?.dates).toMatchObject({ from: '2026-12-10', to: '2026-12-21', sure: true });
    expect(named('Γλυκοπατάτες')?.dates).toMatchObject({ from: '2026-12-22', to: '2026-12-31', sure: true });
  });
});

describe('prices and what stands around them', () => {
  it('takes the number most readings have, and is not sure of a lost comma', () => {
    const seen = (t: string, n: number) => times(n, line([t, 100, 100, 220, 150]));
    expect(bigPrices([...seen('34,86€', 6), ...seen('3,86€', 2)])).toMatchObject([{ value: 3486, sure: true }]);
    expect(bigPrices([...seen('34,86€', 3), ...seen('31,86€', 2)])).toMatchObject([{ sure: false }]);
    expect(bigPrices(seen('254€', 5))).toEqual([]); // 2,54 or 254: it makes no price
    expect(bigPrices(seen('-20%', 5))).toEqual([]);
    expect(bigPrices(seen('-3,00€', 5))).toEqual([]);
  });

  it('reads the price per kilo, today\'s and not the struck out one', () => {
    expect(unitPrices(times(3, line(['ΤΙΜΗ/ΚΙΛΟ:', 100, 200, 180, 215], ['13,96€', 185, 200, 230, 215])))).toMatchObject([{ per: 'kilo', value: 1396 }]);
    const two = [line(['ΤΙΜΗ/ΛΙΤΡΟ:', 100, 200, 190, 215]), line(['54ΐθ9€Ι49,80€', 90, 225, 200, 242])];
    expect(unitPrices(times(3, two).flat())).toMatchObject([{ per: 'litre', value: 4980 }]);
  });

  it('proves a price by the old one and what is taken off', () => {
    const price = { b: [100, 100, 220, 150], value: 3486, others: [186] };
    const old = times(3, line(['37i86€', 150, 75, 215, 93]));
    const cut = times(3, line(['-3€', 120, 0, 190, 45]));
    expect(cutsOf(cut)).toMatchObject([{ value: '300c' }]);
    expect(oldPrice(price, old, cutsOf(cut))).toEqual({ old: 3786, cut: '300c', value: 3486 });
    expect(oldPrice({ ...price, value: 3486 }, old, [])).toBeNull(); // no usual percentage makes one of the other
    expect(oldPrice({ b: [100, 100, 220, 150], value: 628, others: [] }, times(3, line(['785€', 150, 75, 215, 93])), [])).toEqual({ old: 785, cut: '20%', value: 628 });
  });

  it('checks price ÷ size against the printed price per kilo', () => {
    expect(fitsUnit(198, { per: 'kilo', value: 264 }, 'Πατάτες baby 750γρ.')).toBe(true);
    expect(fitsUnit(628, { per: 'kilo', value: 2730 }, 'Τυρί DON BERNARDO 250γρ.')).toBe(false); // the leaflet contradicts itself
    expect(fitsUnit(198, { per: 'kilo', value: 264 }, 'Πατάτες baby')).toBeNull();
    expect(fitsUnit(600, { per: 'kilo', value: 1000 }, 'Τόνος 300γρ.', 2)).toBe(true); // «τα 2 τεμ.»
  });

  it('reads days over a new year', () => {
    expect(sectionDates(times(3, line(['28/12-3/1/27', 40, 50, 160, 70])))).toMatchObject([{ from: '2026-12-28', to: '2027-01-03', sure: true }]);
    expect(sectionDates(times(3, line(['26/19/18', 40, 50, 160, 70])))).toEqual([]);
  });
});

describe('a name that is not whole', () => {
  it('knows a word that only one reading saw at its end, or under it', () => {
    const name = [[1066, 2029, 1261, 2054]];
    expect(leftOut(name, [line(['Επιδόρπιο', 1066, 2030, 1170, 2054], ['DANETTE', 1175, 2030, 1240, 2053], ['Twi', 1243, 2030, 1261, 2053]), line(['Twix', 1243, 2030, 1275, 2053], ['4x115g', 1281, 2030, 1345, 2055])])).toEqual(['Twix', '4x115g']);
    expect(leftOut([[81, 2050, 282, 2079], [81, 2083, 315, 2105]], [line(['νκολάκιας', 322, 2081, 443, 2109])])).toEqual(['νκολάκιας']);
    expect(leftOut([[600, 1000, 800, 1024]], times(2, line(['17,5X19,5εκ.', 602, 1030, 740, 1054])))).toEqual(['17,5X19,5εκ.']);
  });
  it('is not misled by the price per kilo or the neighbour beside it', () => {
    const name = [[100, 1000, 300, 1024]];
    expect(leftOut(name, [line(['ΤΙΜΗ/ΚΙΛΟ:', 312, 1002, 420, 1022]), line(['Γάλα', 315, 1000, 380, 1024])], [[315, 1000, 380, 1024]])).toEqual([]);
    expect(leftOut(name, [line(['Γάλα', 390, 1000, 450, 1024])])).toEqual([]);
  });
});

describe('«Σε επιλεγμένα καταστήματα»', () => {
  const item = (b: number[], nameBox: number[], photo: number[] | null = null) => ({ b, nameBox, photo });
  const whose = (label: number[], ...items: ReturnType<typeof item>[]) => { const { sure, maybe } = labelled([label], items, (i) => i.photo); return { sure: items.map((i) => sure.has(i)), maybe: items.map((i) => maybe.has(i)) }; };

  it('belongs to the photo it lies on, not to the nearest price or name', () => {
    // A bottle to the left of its name (page 10), a bag over its name (page 29).
    expect(whose([1225, 1591, 1318, 1609], item([965, 1710, 1130, 1760], [965, 1885, 1215, 2003], [835, 1625, 900, 2010]), item([1340, 1710, 1505, 1760], [1333, 1885, 1540, 2003], [1215, 1625, 1300, 2020])).sure).toEqual([false, true]);
    expect(whose([437, 1497, 531, 1514], item([150, 1785, 270, 1835], [125, 1920, 400, 1980], [155, 1470, 425, 1720]), item([640, 1785, 770, 1835], [635, 1920, 880, 1980], [650, 1470, 880, 1735])).sure).toEqual([true, false]);
  });
  it('goes by the name where the photo is not known, and to nobody whose photo is elsewhere', () => {
    expect(whose([696, 1279, 790, 1297], item([470, 1365, 620, 1410], [438, 1540, 605, 1655])).sure).toEqual([true]);
    expect(whose([598, 1131, 691, 1148], item([980, 1326, 1135, 1389], [831, 1482, 1127, 1542], [835, 1100, 910, 1465]))).toEqual({ sure: [false], maybe: [false] });
  });
  it('makes an item doubtful when it could be its own', () => {
    expect(whose([1060, 484, 1154, 502], item([1089, 940, 1234, 987], [730, 939, 1005, 1029]))).toEqual({ sure: [false], maybe: [true] });
  });
  it('is read from both its words, and from the sentence about the whole page', () => {
    const lex = lexicon([...NAMES, ...NAMES]);
    const price = line(['3,99€', 300, 400, 420, 450]);
    const label = [line(['Σε', 100, 300, 118, 316], ['επιλεγμένα', 122, 300, 194, 316]), line(['καταστήματα', 103, 318, 192, 334])];
    expect(readPage(times(3, [price, ...label]).flat(), lex).labels).toHaveLength(1);
    expect(readPage(times(3, [price, line(['ορισμένα', 100, 300, 180, 316]), line(['καταστήματα', 103, 318, 192, 334])]).flat(), lex)).toMatchObject({ labels: [], items: [{ someShops: false }] });
    const foot = (...t: string[]) => line(...t.map((w, i): [string, number, number, number, number] => [w, 60 + 90 * i, 2110, 140 + 90 * i, 2128]));
    expect(readPage([price, price, foot('*', 'Τα', 'προϊόντα', 'θα', 'τα', 'βρείτε', 'σε', 'επιλεγμένα', 'καταστήματα')], lex).items[0].someShops).toBe(true);
    expect(readPage([price, price, foot('σε', 'ορισμένα', 'καταστήματα', 'πιθανώς', 'να', 'μη', 'διατίθενται')], lex).items[0].someShops).toBe(false);
  });
});
