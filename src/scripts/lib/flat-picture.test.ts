import { describe, expect, it } from 'vitest';
import { backgroundOf, bottlesOf, colorIn, piecesOf, tagAround } from './flat-picture.mjs';

type Rgb = [number, number, number];
type Box = [number, number, number, number];
/** A made-up page: a background, then boxes painted on it in order. */
function paint(width: number, height: number, ground: (x: number, y: number) => Rgb, boxes: [Box, Rgb][]) {
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const on = boxes.findLast(([b]) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]);
    data.set(on ? on[1] : ground(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}
const RED: Rgb = [200, 30, 30];
const YELLOW: Rgb = [250, 220, 0];

describe('a page that is one picture', () => {
  // The background gets darker softly from left to right.
  const page = paint(200, 100, (x) => [235 - Math.floor(x / 10), 240 - Math.floor(x / 10), 245], [[[30, 20, 70, 80], RED], [[120, 20, 160, 80], RED], [[120, 60, 150, 76], YELLOW]]);

  it('has its background under the letters of a name', () => {
    expect(colorIn(page, [2, 2, 12, 12])).toEqual([235, 240, 245]);
  });

  it('is followed from there up to the sharp edge of each product', () => {
    const { from } = backgroundOf(page, [[2, 85, 28, 95]]);
    const at = (x: number, y: number) => from[y * 200 + x];
    expect([at(5, 90), at(190, 5), at(100, 50)]).toEqual([0, 0, 0]);
    expect([at(50, 50), at(140, 30), at(130, 70)]).toEqual([-1, -1, -1]);
  });

  it('leaves the products, each a piece of its own', () => {
    const { from } = backgroundOf(page, [[2, 85, 28, 95]]);
    const pieces = piecesOf(Uint8Array.from(from, (v) => (v >= 0 ? 1 : 0)), 200, 100);
    expect(pieces.map((p) => [p.box, p.thin])).toEqual([[[30, 20, 70, 80], false], [[120, 20, 160, 80], false]]);
  });

  it('parts what only a thread holds together, and knows a line drawing', () => {
    const behind = new Uint8Array(100 * 40).fill(1);
    const put = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) behind.fill(0, y * 100 + x0, y * 100 + x1); };
    put(5, 5, 30, 30); put(30, 15, 50, 16); put(50, 5, 75, 30); // two products and a twig between them
    put(80, 5, 81, 35); // a line
    expect(piecesOf(behind, 100, 40).map((p) => p.thin)).toEqual([false, false, true, true]);
  });

  it('shows the price tag around a price, and none where there is none', () => {
    expect(tagAround(page, [126, 64, 144, 72])).toEqual([119, 59, 151, 77]); // with its soft rim
    expect(tagAround(paint(200, 100, () => [250, 250, 250], []), [90, 40, 110, 50])).toBeNull();
  });
});

it('cuts bottles that stand before a wall, each above its name', () => {
  const wall = (x: number, y: number): Rgb => [180 - Math.floor(y / 20), 150, 120];
  const page = paint(300, 260, wall, [[[0, 230, 300, 260], [60, 40, 20]], [[40, 60, 80, 232], RED], [[130, 40, 170, 232], RED], [[220, 70, 260, 232], RED]]);
  const boxes = bottlesOf(page, [60, 150, 240]);
  expect(boxes.map((b: Box | null) => b && [b[0], b[1], b[2]])).toEqual([[40, 60, 80], [130, 40, 170], [220, 70, 260]]);
});
