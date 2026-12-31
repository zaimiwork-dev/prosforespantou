import { describe, expect, it } from 'vitest';
import { fileOf, inOrder, onPage, PAGE_WIDTH, pieceOf, piecesOf, secondLook } from './paper-readings.mjs';

const [W, H] = [PAGE_WIDTH, 2205];
const pieces = piecesOf(3, W, H);

describe('the pieces of a page', () => {
  it('cover it, and stay on it', () => {
    const ways = new Set(pieces.map((p) => `${p.way} ${p.lang} ${p.green}`));
    expect(ways.size).toBe(8);
    for (const way of ways) for (let x = 5; x < W; x += 40) for (let y = 5; y < H; y += 40) {
      expect(pieces.some((p) => `${p.way} ${p.lang} ${p.green}` === way && x >= p.left && x < p.left + p.w && y >= p.top && y < p.top + p.h)).toBe(true);
    }
    for (const p of pieces) expect(p.left >= 0 && p.top >= 0 && p.left + p.w <= W && p.top + p.h <= H).toBe(true);
  });
  it('are named by all that they are', () => {
    expect(new Set(pieces.map(fileOf)).size).toBe(pieces.length);
    for (const p of pieces) expect(pieceOf(`${fileOf(p)}.json`)).toEqual(p);
  });
});

describe('back on the page', () => {
  const piece = { way: 'near', lang: 'el', page: 3, left: 400, top: 1000, w: 200, h: 100, scale: 3, pad: 60, green: false };
  it('undoes size, margin and place', () => {
    const [r] = onPage(piece, { angle: 0, lines: [[{ t: 'Φέτα', b: [90, 75, 150, 105] }], []] });
    expect(r).toMatchObject({ way: 'near', lang: 'el', words: [{ t: 'Φέτα', b: [410, 1005, 430, 1015] }] });
  });
  it('turns the boxes of a straightened picture back', () => {
    // 5° around the middle of the piece (500, 1050): a word 90 px to its right and 30 px under it.
    const [r] = onPage(piece, { angle: 5, lines: [{ t: 'Φέτα', b: [360 + 270 - 30, 210 + 90 - 15, 360 + 270 + 30, 210 + 90 + 15] }] });
    const [x0, y0, x1, y1] = r.words[0].b; const [sin, cos] = [Math.sin((5 * Math.PI) / 180), Math.cos((5 * Math.PI) / 180)];
    expect((x0 + x1) / 2).toBeCloseTo(500 + 90 * cos - 30 * sin, 5);
    expect((y0 + y1) / 2).toBeCloseTo(1050 + 90 * sin + 30 * cos, 5);
  });
  it('gives the same order whatever order the files came in', () => {
    const some = pieces.slice(0, 12).map((p, i) => ({ piece: p, read: { angle: 0, lines: [[{ t: `w${i}`, b: [1, 1, 9, 9] }]] } }));
    expect(inOrder([...some].reverse())).toEqual(inOrder(some));
  });
});

describe('the second look', () => {
  const price = { b: [500, 500, 640, 560], sure: true, price: 198, votes: 9, old: null, unit: { per: 'kilo', value: 264 }, english: true, name: null };
  const at = (items: object[], units: object[] = []) => secondLook(3, { items, units }, () => true, W, H);
  it('leaves alone what is clear', () => { expect(at([price])).toEqual([]); });
  it('looks at every name, in both languages', () => {
    expect(new Set(at([{ ...price, name: { b: [300, 600, 500, 700] } }]).map((p) => p.lang))).toEqual(new Set(['el', 'en']));
  });
  it('looks under a price without a proof, and again at one the English reader missed', () => {
    const under = at([{ ...price, unit: null }]);
    expect(under.length).toBeGreaterThan(1);
    expect(under.every((p) => p.lang === 'el' && p.top >= 550)).toBe(true);
    expect(at([{ ...price, english: null }]).every((p) => p.lang === 'en')).toBe(true);
  });
  it('never asks for more than Windows takes, nor beside the page', () => {
    for (const p of at([{ ...price, sure: false, unit: null, english: null, b: [2, 2, 150, 60], name: { b: [0, 0, 1600, 200] } }])) {
      expect(Math.max(p.w, p.h) * p.scale + 2 * p.pad).toBeLessThan(4000);
      expect(p.left >= 0 && p.top >= 0 && p.left + p.w <= W && p.top + p.h <= H).toBe(true);
    }
  });
});
