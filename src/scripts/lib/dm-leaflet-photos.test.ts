import { describe, expect, it } from 'vitest';
import { photoRank, picturesOf } from './dm-leaflet-photos.mjs';

type Box = [number, number, number, number];
/** A picture on the page, as inksOf sees it: its ink is a full box. */
const ink = (no: number, box: Box, more = {}) => {
  const spots: [number, number][] = [];
  for (let y = box[1]; y < box[3]; y += 2) for (let x = box[0]; x < box[2]; x += 2) spots.push([x, y]);
  return { no, box, spots, ink: 1, plain: false, ground: false, ...more };
};
const offer = (nameBox: Box, priceBox: Box, more = {}) => ({ nameBox, priceBox, card: null as Box | null, lines: [] as { text: string }[], ...more });

describe('photoRank', () => {
  it("puts the store's own website first, then another supermarket, then the leaflet", () => {
    const r2 = 'https://pub-1.r2.dev/discountmarkt';
    const ranks = [`${r2}/0123456789abcdef0123.webp`, 'https://pub-1.r2.dev/mymarket/abc.jpg', `${r2}/leaflet-dm-1-aa.jpg`, `${r2}/part-dm-1-aa.jpg`, `${r2}/dm-1.jpg`, null].map(photoRank);
    expect(ranks).toEqual([4, 3, 2, 1, 0, -1]);
  });
});

describe('picturesOf', () => {
  // Two products side by side, their names and prices under them.
  const left = ink(0, [20, 20, 120, 140]);
  const right = ink(1, [180, 20, 280, 140]);
  const a = offer([20, 150, 120, 170], [90, 120, 130, 145]);
  const b = offer([180, 150, 280, 170], [250, 120, 290, 145]);

  it('gives each offer the picture above its own name', () => {
    expect(picturesOf([left, right], [a, b])).toEqual([[0], [1]]);
    expect(picturesOf([right, left], [b, a])).toEqual([[1], [0]]);
  });

  it('takes no background, garland, logo or shadow for a product', () => {
    const ground = ink(9, [0, 0, 300, 400], { ground: true });
    const garland = ink(8, [0, 0, 600, 18]);
    const logo = ink(7, [125, 125, 141, 141]);
    const shadow = ink(6, [130, 60, 175, 140], { plain: true });
    expect(picturesOf([ground, garland, logo, shadow, left, right], [a, b])).toEqual([[0], [1]]);
  });

  it('keeps a picture and its shadow in the same frame together', () => {
    expect(picturesOf([left, ink(5, [22, 24, 122, 146], { plain: true }), right], [a, b])).toEqual([[0, 5], [1]]);
  });

  it('gives no photo to an offer whose picture is too far', () => {
    expect(picturesOf([left], [a, offer([180, 350, 280, 370], [250, 320, 290, 345])])).toEqual([[0], null]);
  });

  it('does not say which of two kinds one picture shows, but two sizes share it', () => {
    const two = (one: string, other: string) => [offer(a.nameBox, [90, 120, 130, 145], { lines: [{ text: 'μπισκότα' }, { text: one }] }), offer(a.nameBox, [20, 120, 60, 145], { lines: [{ text: 'μπισκότα' }, { text: other }] })];
    expect(picturesOf([left], two('λεμόνι', 'σοκολάτα'))).toEqual([null, null]);
    expect(picturesOf([left], two('40x60cm', '50x80cm'))).toEqual([[0], [0]]);
  });

  it('gives all the pictures on a card to its offers', () => {
    const card: Box = [0, 0, 160, 200];
    const onCard = { ...a, card };
    expect(picturesOf([left, ink(3, [30, 145, 110, 190]), right], [onCard, b])).toEqual([[0, 3], [1]]);
  });
});
