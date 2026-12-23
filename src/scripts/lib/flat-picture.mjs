// What stands on the background of a flat picture (2026-12-23). Some pages of a
// leaflet are one single picture: products, plates, stars and price tags painted
// together, only the words lie on top as text. So under the letters of a name one
// sees the bare background, and from there it can be followed: it changes softly,
// a product begins with a sharp edge. What is left are the products, each apart.
//
// Works on pixels, one to a point of the page. Pure: no AI, the same page always
// gives the same pieces.

const near = (data, i, color, reach) => Math.abs(data[i] - color[0]) <= reach && Math.abs(data[i + 1] - color[1]) <= reach && Math.abs(data[i + 2] - color[2]) <= reach;
const round = (box, W, H) => [Math.max(0, Math.round(box[0])), Math.max(0, Math.round(box[1])), Math.min(W, Math.round(box[2])), Math.min(H, Math.round(box[3]))];

/** The usual colour inside a box, letters not counted: they are not in this picture. */
export function colorIn({ data, width: W, height: H }, box) {
  const [x0, y0, x1, y1] = round(box, W, H);
  const seen = [[], [], []];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let k = 0; k < 3; k++) seen[k].push(data[(y * W + x) * 4 + k]);
  return seen.map((v) => v.sort((a, b) => a - b)[v.length >> 1] ?? 255);
}

const EDGE = 24; // how much a whole line of pixels changes where a tag ends
const PAD = 22; // points a tag reaches beyond its price
/** The price tag painted around a price: a plain box with sharp sides. Null when there is none. */
export function tagAround({ data, width: W, height: H }, price) {
  const box = round(price, W, H);
  const lineOf = (side, at) => {
    const out = [];
    if (side % 2) for (let x = box[0]; x < box[2]; x++) out.push((at * W + x) * 4);
    else for (let y = box[1]; y < box[3]; y++) out.push((y * W + at) * 4);
    return out;
  };
  const sides = [0, 1, 2, 3].map((side) => {
    const step = side < 2 ? -1 : 1;
    const from = side < 2 ? box[side] : box[side] - 1;
    for (let n = 0; n < PAD; n++) {
      const [here, next] = [from + step * n, from + step * (n + 1)];
      if (next < 0 || next >= (side % 2 ? H : W)) return side < 2 ? 0 : side % 2 ? H : W;
      const [a, b] = [lineOf(side, here), lineOf(side, next)];
      const change = a.reduce((s, i, k) => s + Math.max(Math.abs(data[i] - data[b[k]]), Math.abs(data[i + 1] - data[b[k] + 1]), Math.abs(data[i + 2] - data[b[k] + 2])), 0) / a.length;
      if (change > EDGE) return side < 2 ? here - 1 : here + 2; // with its soft rim
    }
    return null;
  });
  return sides.filter((s) => s === null).length > 1 ? null : sides.map((s, k) => s ?? box[k] + (k < 2 ? -PAD / 2 : PAD / 2));
}

const TRIMMED = 7; // points at the sides of a page that are cut off after printing
const STEP = 12; // between two pixels side by side the background changes less than this
const REACH = 60; // … and in all less than this from the colour under the name
const DARK = 110;
/** Follows the background from the boxes where it is bare. → { from, colors }: for each pixel the box it was reached from (or -1), and the colour under each box. */
export function backgroundOf({ data, width: W, height: H }, bare) {
  const from = new Int16Array(W * H).fill(-1);
  const colors = [];
  const queue = [];
  for (const b of bare) {
    const color = colorIn({ data, width: W, height: H }, b);
    const no = colors.push(color) - 1;
    const [x0, y0, x1, y1] = round(b, W, H);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (from[i] < 0 && near(data, i * 4, color, 26)) { from[i] = no; queue.push(i); } }
  }
  // Between dark boards runs a black line of a pixel or two: step over it.
  const jumps = colors.map((c) => (Math.max(...c) < DARK ? [1, 2, 3] : [1]));
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % W;
    const y = (i - x) / W;
    const color = colors[from[i]];
    for (const n of jumps[from[i]]) {
      for (const [X, Y] of [[x + n, y], [x - n, y], [x, y + n], [x, y - n]]) {
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const j = Y * W + X;
        if (from[j] < 0 && near(data, j * 4, color, REACH) && near(data, j * 4, [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], STEP)) { from[j] = from[i]; queue.push(j); }
      }
    }
  }
  return { from, colors };
}

const SOFT = 6; // a painted wall changes less than this from pixel to pixel
/**
 * Bottles that stand side by side before a painted wall, each above its name.
 * The wall is followed down from the top of the picture; what it does not reach
 * are the bottles and what they stand on. middles: where each name stands, from
 * left to right. → for each one its box, or null.
 */
export function bottlesOf({ data, width: W, height: H }, middles) {
  const wall = new Uint8Array(W * H);
  const queue = [];
  for (let y = TRIMMED; y < TRIMMED + 8; y++) for (let x = TRIMMED; x < W - TRIMMED; x++) { wall[y * W + x] = 1; queue.push(y * W + x); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % W;
    const y = (i - x) / W;
    for (const [X, Y] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const j = Y * W + X;
      if (X < 0 || Y < 0 || X >= W || Y >= H || wall[j] || !near(data, j * 4, [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], SOFT)) continue;
      wall[j] = 1;
      queue.push(j);
    }
  }
  const stands = (x, y) => x >= 0 && x < W && !wall[y * W + x];
  const high = Array.from({ length: W }, (_, x) => { let n = 0; for (let y = TRIMMED + 8; y < H; y++) n += wall[y * W + x] ? 0 : 1; return n; });
  const lowest = (from, to) => { let best = from; for (let x = from; x <= to; x++) if (high[x] < high[best]) best = x; return best; };
  const cuts = middles.slice(1).map((m, k) => lowest(Math.round(middles[k]), Math.round(m)));
  return middles.map((middle, k) => {
    // What they stand on is lower than a bottle.
    let left = k ? cuts[k - 1] : TRIMMED;
    let right = k < cuts.length ? cuts[k] : W - TRIMMED;
    while (left < right && high[left] < H * 0.25) left++;
    while (right > left && high[right - 1] < H * 0.25) right--;
    if (right - left < 20 || right - left > W * 0.4) return null;
    const rowIs = (y, xs, share) => xs.filter((x) => stands(x, y)).length >= xs.length * share;
    const own = Array.from({ length: right - left }, (_, i) => left + i);
    const sides = [...Array(8)].flatMap((_, i) => [left - 4 - i, right + 3 + i]);
    let top = TRIMMED + 8;
    while (top < H && !rowIs(top, own, 0.1)) top++;
    let foot = Math.round((top + H) / 2);
    while (foot < H && !rowIs(foot, sides, 0.6)) foot++;
    if (H - top < H * 0.4) return null;
    return [left, top, right, Math.min(H, foot + 12)];
  });
}

/**
 * Everything that is not background, in pieces: [{ no, box, ink, spots, thin }].
 * Two things that touch by a thread (a drawn star, a twig) are two pieces; what
 * is nothing but threads (a line drawing, letters) is `thin`.
 */
export function piecesOf(behind, W, H, smallest = 12) {
  const FREE = 0; // not yet looked at
  const label = new Int32Array(W * H); // 0 free, -1 background, else a piece
  for (let i = 0; i < W * H; i++) if (behind[i]) label[i] = -1;
  const isCore = (x, y) => {
    if (x < 1 || y < 1 || x > W - 2 || y > H - 2) return false;
    for (let Y = y - 1; Y <= y + 1; Y++) for (let X = x - 1; X <= x + 1; X++) if (behind[Y * W + X]) return false;
    return true;
  };
  const core = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!behind[y * W + x] && isCore(x, y)) core[y * W + x] = 1;
  const around = function* (i) {
    const x = i % W;
    const y = (i - x) / W;
    for (let Y = Math.max(0, y - 1); Y <= Math.min(H - 1, y + 1); Y++) for (let X = Math.max(0, x - 1); X <= Math.min(W - 1, x + 1); X++) yield Y * W + X;
  };
  const lists = [];
  const grow = (allowed, thin) => {
    for (let start = 0; start < W * H; start++) {
      if (label[start] !== FREE || !allowed(start)) continue;
      const no = lists.push({ own: [start], thin });
      label[start] = no;
      const { own } = lists[no - 1];
      for (let q = 0; q < own.length; q++) for (const j of around(own[q])) if (label[j] === FREE && allowed(j)) { label[j] = no; own.push(j); }
    }
  };
  grow((i) => core[i], false);
  // The rim a piece lost comes back to it, a point wide, corners included.
  for (let round = 0; round < 2; round++) {
    const rim = [];
    lists.forEach(({ own }, k) => { for (const i of own) for (const j of around(i)) if (label[j] === FREE) rim.push([j, k + 1]); });
    for (const [j, no] of rim) if (label[j] === FREE) { label[j] = no; lists[no - 1].own.push(j); }
  }
  grow(() => true, true);
  return lists.filter((l) => l.own.length >= smallest).map(({ own, thin }, no) => {
    const box = [W, H, 0, 0];
    for (const i of own) {
      const x = i % W;
      const y = (i - x) / W;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
    }
    return { no, box, ink: own.length / ((box[2] - box[0]) * (box[3] - box[1])), spots: own.map((i) => [i % W, Math.floor(i / W)]), thin };
  });
}
