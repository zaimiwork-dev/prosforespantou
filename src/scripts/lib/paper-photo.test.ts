import { describe, expect, it } from 'vitest';
import { circleAt, cutOut, photosOf } from './paper-photo.mjs';

const [W, H] = [800, 700];
type Box = [number, number, number, number];
/** A white page with coloured boxes and red price circles on it. */
function draw(boxes: { b: Box; c: [number, number, number] }[], circles: [x: number, y: number, r: number][] = []) {
  const data = Buffer.alloc(W * H * 3, 255);
  const put = (x: number, y: number, c: number[]) => { const i = (y * W + x) * 3; [data[i], data[i + 1], data[i + 2]] = c; };
  for (const { b, c } of boxes) for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) put(x, y, c);
  for (const [cx, cy, r] of circles) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, [237, 28, 36]);
  return { data, width: W, height: H };
}
const item = (x: number, y: number, name: Box) => ({ b: [x - 60, y - 25, x + 60, y + 25] as Box, nameBox: name, nameLines: [name] });
const BLUE: [number, number, number] = [30, 60, 200]; const GREEN: [number, number, number] = [20, 150, 60];

describe('the photo of an item', () => {
  const left = item(330, 200, [60, 330, 260, 355]); const right = item(700, 200, [430, 330, 630, 355]);
  const page = draw([{ b: [70, 100, 230, 310], c: BLUE }, { b: [440, 100, 600, 310], c: GREEN }], [[330, 200, 80], [700, 200, 80]]);

  it('is the one to the left of its price and over its name', () => {
    const photos = photosOf(page, [left, right]);
    expect(photos.size).toBe(2);
    for (const [i, x] of [[left, 70], [right, 440]] as const) {
      const [x0, y0, x1, y1] = photos.get(i).box;
      expect(Math.abs(x0 - x) + Math.abs(y0 - 100) + Math.abs(x1 - x - 160) + Math.abs(y1 - 310)).toBeLessThan(16);
    }
  });
  it('stands alone on white', () => {
    const { data, width, height } = cutOut(page, photosOf(page, [left, right]).get(left));
    const at = (x: number, y: number) => [...data.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)];
    expect(at(width >> 1, height >> 1)).toEqual(BLUE);
    expect(at(0, 0)).toEqual([255, 255, 255]);
  });
  it('is nobody\'s when a price without a name could own it', () => {
    const one = draw([{ b: [70, 100, 230, 310], c: BLUE }], [[330, 120, 70], [330, 285, 70]]);
    const lower = item(330, 285, [60, 330, 260, 355]);
    expect(photosOf(one, [lower]).size).toBe(1);
    expect(photosOf(one, [lower, { b: [270, 95, 390, 145], nameBox: null, nameLines: [] }]).size).toBe(0);
  });
});

describe('a price in its circle', () => {
  it('stands in the middle, or has lost its first digit', () => {
    const page = draw([], [[330, 200, 80]]);
    const whole = circleAt(page, [270, 175, 390, 225]);
    expect(whole.red).toBeGreaterThan(0.9);
    expect(Math.abs(whole.left - whole.right)).toBeLessThan(5);
    const cut = circleAt(page, [310, 175, 390, 225]);
    expect(cut.left - cut.right).toBeGreaterThan(14);
    expect(circleAt(page, [600, 175, 700, 225]).red).toBe(0);
  });
});
