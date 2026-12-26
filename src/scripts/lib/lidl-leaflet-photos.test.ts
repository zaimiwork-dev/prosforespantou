import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { alike, bestPrint, colourLesson, cutSharp, distance, inkOf, picturesOf, productPictures } from './lidl-leaflet-photos.mjs';

type Box = [number, number, number, number];
type Colour = [number, number, number];
const page = { no: 1, width: 400, height: 600 };
const offer = (nameBox: Box, priceBox: Box) => ({ nameBox, priceBox });
const picture = (no: number, box: Box) => ({ no, box });

describe('distance: Lidl puts a picture left of the name or over it', () => {
  const o = offer([120, 100, 200, 130], [210, 100, 250, 130]);
  it('small beside or over, never right of the price or under it', () => {
    expect(distance([40, 70, 115, 150], o)).toBeLessThan(10);
    expect(distance([120, 10, 200, 68], o)).toBeLessThan(25);
    expect(distance([260, 80, 330, 150], o)).toBe(Infinity);
    expect(distance([120, 140, 200, 220], o)).toBe(Infinity);
  });
  it('in the narrow Lidl Plus column: right of the name, over the price', () => {
    expect(distance([95, 20, 150, 90], offer([20, 30, 90, 80], [100, 120, 150, 150]))).toBe(5);
  });
});

describe('picturesOf', () => {
  // Two products under each other: picture, name, price.
  const a = offer([120, 40, 200, 70], [210, 40, 250, 70]);
  const b = offer([120, 240, 200, 270], [210, 240, 250, 270]);
  const upper = picture(0, [30, 10, 110, 100]);
  const lower = picture(1, [30, 210, 110, 300]);

  it('gives each offer its own, in whatever order they are painted', () => {
    expect(picturesOf([upper, lower], [a, b], page)).toEqual([[0], [1]]);
    expect(picturesOf([lower, upper], [b, a], page)).toEqual([[1], [0]]);
  });
  it('gives none that is far away, a swatch of cloth, or a laid table at the edge of the page', () => {
    expect(picturesOf([upper], [a, b], page)).toEqual([[0], null]);
    expect(picturesOf([picture(2, [80, 40, 110, 70])], [a], page)).toEqual([null]);
    expect(picturesOf([picture(3, [0, 0, 115, 200])], [a], page)).toEqual([null]);
  });
  it('takes the other flavour that touches it too', () => {
    const [one, two] = [picture(4, [10, 10, 62, 100]), picture(5, [62, 12, 113, 101])];
    expect(picturesOf([one, two], [a], page)).toEqual([[4, 5]]);
  });
  it('says nothing when the picture is as near to an offer without one', () => {
    const twin = offer([120, 75, 200, 100], [210, 75, 250, 100]);
    expect(picturesOf([picture(6, [30, 40, 115, 100])], [offer([120, 40, 200, 65], [210, 40, 250, 65]), twin], page)).toEqual([null, null]);
  });
});

describe('bestPrint: the same item in two places', () => {
  const print = (name: string, box: Box, cut = false, which: number[] | null = [0]) => ({ name, which, pictures: [{ no: 0, box, cut }, { no: 1, box: [0, 0, 300, 300] as Box, cut: true }] });
  it('whole before cut off, then the larger; none without a picture of its own', () => {
    const [small, large, cut, none] = [print('small', [0, 0, 50, 50]), print('large', [0, 0, 90, 90]), print('cut', [0, 0, 200, 200], true), print('none', [0, 0, 1, 1], false, null)];
    expect(bestPrint([cut, small, large])).toBe(large);
    expect(bestPrint([cut, none])).toBe(cut);
    expect(bestPrint([none])).toBeNull();
    expect(bestPrint([])).toBeNull();
  });
});

// A picture of one colour, or of several side by side, on white.
const painted = (width: number, height: number, colourAt: (x: number, y: number) => Colour | null) => {
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) colourAt(x, y)?.forEach((v, k) => { data[(y * width + x) * 4 + k] = v; });
  return { data, width, height };
};
const RED: Colour = [200, 20, 30];
const GOLD: Colour = [230, 180, 40];
const GREEN: Colour = [30, 140, 60];

describe('what is an ornament', () => {
  it('has the colours of a file that comes again on many pages', () => {
    const star = inkOf(painted(20, 20, () => GOLD), [0, 0])!;
    expect(star).toMatchObject({ box: [0, 0, 20, 20], ink: 400, vivid: 1 });
    expect(alike(star, inkOf(painted(30, 10, () => GOLD), [0, 0])!)).toBe(1);
    expect(alike(star, inkOf(painted(20, 20, () => RED), [0, 0])!)).toBe(0);
    // A white and grey pack with a gold cap is no star.
    expect(alike(star, inkOf(painted(20, 20, (_, y) => (y < 3 ? GOLD : [120, 120, 120])), [0, 0])!)).toBe(0);
    expect(inkOf(painted(5, 5, () => null), [0, 0])).toBeNull();
  });

  it('leaves the products, and says which one the edge of the paper cuts', () => {
    // Every page: the same star; page 1 also a pack, page 2 one that runs over the edge, page 3 another star of the same gold.
    const more: { box: Box; colour: Colour; mark: string }[][] = [
      [{ box: [100, 100, 180, 200], colour: RED, mark: 'pack' }],
      [{ box: [350, 100, 420, 200], colour: GREEN, mark: 'bottle' }],
      [{ box: [100, 100, 140, 140], colour: GOLD, mark: 'other star' }],
    ];
    const on = more.map((m) => [{ box: [10, 10, 40, 40] as Box, colour: GOLD, mark: 'star' }, ...m]);
    const pages = on.map((images, i) => ({ ...page, no: i + 1, images }));
    const pdf = {
      pictureFiles: (no: number) => on[no - 1].map(({ mark }) => ({ mark })),
      drawPictures: (no: number, [k]: number[], box: Box) => painted(Math.round(box[2] - box[0]), Math.round(box[3] - box[1]), () => on[no - 1][k].colour),
    };
    const found = productPictures(pdf, pages);
    expect(found.map((l) => l.map(({ no, box, cut }) => ({ no, box, cut })))).toEqual([
      [{ no: 1, box: [100, 100, 180, 200], cut: false }],
      [{ no: 1, box: [350, 100, 400, 200], cut: true }],
      [],
    ]);
  });
});

describe('colourLesson: the PDF’s colours as the page shows them', () => {
  it('learns a shift that grows with the colour', () => {
    const page = ([r, g, b]: Colour): Colour => [r - 4, Math.round(g * 0.9 + 12), b + 6];
    const lesson = colourLesson();
    for (let r = 20; r < 240; r += 20) for (let g = 20; g < 240; g += 20) for (let b = 20; b < 240; b += 40) lesson.see([r, g, b], page([r, g, b]));
    const turn = lesson.turn();
    for (const c of [RED, GOLD, GREEN]) turn(c).forEach((v: number, k: number) => expect(Math.abs(v - page(c)[k])).toBeLessThanOrEqual(1));
  });
  it('leaves the colours alone when hardly a pixel shows', () => {
    const lesson = colourLesson();
    for (let i = 0; i < 50; i++) lesson.see(RED, GREEN);
    expect(lesson.turn()(RED)).toEqual(RED);
  });
});

describe('cutSharp', () => {
  // A red pack of 60 × 60 points with a white price tag over its lower right corner. The page is
  // twice as sharp, and its red another one.
  const tag = (x: number, y: number) => x >= 40 && y >= 40;
  const PAGE_RED: Colour = [180, 40, 50];
  const sheet = { ...page, images: [{ box: [0, 0, 60, 60] as Box }] };
  const pdf = {
    drawPictures: (_: number, which: number[] | null, box: Box, scale: number) =>
      painted(Math.round((box[2] - box[0]) * scale), Math.round((box[3] - box[1]) * scale), (x, y) => (!which && tag(x / scale, y / scale) ? null : RED)),
  };
  const pixel = async (jpg: Buffer, at: (size: number) => number) => {
    const { data, info } = await sharp(jpg).raw().toBuffer({ resolveWithObject: true });
    const i = (at(info.height) * info.width + at(info.width)) * info.channels;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const near = (a: number[], b: number[]) => a.forEach((v, k) => expect(Math.abs(v - b[k])).toBeLessThanOrEqual(6));

  it('takes the page’s own pixels, and none of the price tag', async () => {
    const [width, height] = [page.width * 2, page.height * 2];
    const rgb = Buffer.alloc(width * height * 3, 255);
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) if (!tag(x / 2, y / 2)) PAGE_RED.forEach((v, k) => { rgb[(y * width + x) * 3 + k] = v; });
    const jpg = await cutSharp(pdf, sheet, [0], { data: rgb, width, height });
    near(await pixel(jpg, (size) => Math.round(size / 3)), PAGE_RED);
    near(await pixel(jpg, (size) => Math.round(size * 0.8)), PAGE_RED); // under the tag: the PDF's, in the page's colour
  });
  it('without the page it is the PDF’s picture', async () => {
    near(await pixel(await cutSharp(pdf, sheet, [0], null), (size) => Math.round(size / 2)), RED);
  });
});
