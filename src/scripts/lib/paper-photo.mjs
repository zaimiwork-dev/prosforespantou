// The photo of an item, cut out of its picture-leaflet page (Μασούτης, 2026-12-31).
//
// A page is a photo beside a price beside a name, on a background of one colour. So the
// photos are what is left when the background, the printed text, the red price circles and
// the small labels are taken away, and each belongs to the price on its right whose name is
// next to it. A wrong photo is as bad as a wrong price: one photo goes to one price, prices
// whose name could not be read take part too, and where two could own a photo nobody gets it.
//
// Pure: works on raw pixels. page: { data (RGB bytes), width, height }; a box is
// [x0, y0, x1, y1] in pixels of the page.
import { gap, pairUp } from './leaflet-core.mjs';

const STEP = 2; // blobs are looked for on every second pixel
const wide = (b) => b[2] - b[0];
const tall = (b) => b[3] - b[1];
const middle = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const union = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

/** Connected spots of a mask of W×H. → { id: which blob a cell is in, blobs: [{ n, size, box in page pixels }] } */
function connect(mask, W, H, tint) {
  const id = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  const blobs = [];
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || id[s]) continue;
    const n = blobs.length + 1;
    let [x0, y0, x1, y1, size, top, red] = [W, H, 0, 0, 0, 0, 0];
    stack[top++] = s; id[s] = n;
    while (top) {
      const p = stack[--top]; const x = p % W; const y = (p / W) | 0;
      size++; if (tint?.(x, y)) red++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx; const Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const q = Y * W + X;
        if (mask[q] && !id[q]) { id[q] = n; stack[top++] = q; }
      }
    }
    blobs.push({ n, size, red: red / size, box: [x0 * STEP, y0 * STEP, (x1 + 1) * STEP, (y1 + 1) * STEP] });
  }
  return { id, blobs };
}

const maskOf = (page, test) => {
  const W = Math.floor(page.width / STEP); const H = Math.floor(page.height / STEP);
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * STEP * page.width + x * STEP) * 3;
    mask[y * W + x] = test(page.data[i], page.data[i + 1], page.data[i + 2]) ? 1 : 0;
  }
  return { mask, W, H };
};

const RED = (r, g, b) => r > 205 && g < 62 && b < 72;
const LABEL = (r, g, b) => Math.abs(r - g) < 8 && Math.abs(g - b) < 8 && r > 140 && r < 172;
const NEW = (r, g, b) => r < 75 && g > 95 && g < 135 && b > 175 && b < 215;

/** Shapes that are printed over the photos: red circles, the grey «Σε επιλεγμένα καταστήματα», the blue «νέο». */
export function stamps(page) {
  const found = [];
  for (const [kind, test] of [['circle', RED], ['label', LABEL], ['new', NEW]]) {
    const { mask, W, H } = maskOf(page, test);
    const { id, blobs } = connect(mask, W, H);
    for (const { n, size, box } of blobs) {
      const w = wide(box); const h = tall(box);
      const full = (size * STEP * STEP) / (w * h);
      if (kind === 'circle') {
        if (w < 90 || w > 280 || Math.abs(w - h) > 0.12 * w || full < 0.4 || full > 0.86) continue;
        // A red box has red corners, a circle has none.
        const edge = Math.round(w * 0.09 / STEP); let red = 0; let all = 0;
        for (const [cx, cy] of [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]]) for (let j = 0; j < edge; j++) for (let k = 0; k < edge; k++) {
          const x = Math.min(W - 1, Math.max(0, cx / STEP + (cx === box[0] ? k : -k - 1))); const y = Math.min(H - 1, Math.max(0, cy / STEP + (cy === box[1] ? j : -j - 1)));
          all++; if (id[y * W + x] === n) red++;
        }
        if (red / all > 0.12) continue;
      } else if (kind === 'label' ? w < 90 || w > 170 || h < 28 || h > 60 || full < 0.45 : w < 48 || w > 140 || h < 48 || h > 130 || full < 0.45) continue;
      found.push({ kind, box });
    }
  }
  return found;
}

/** The colour a name is printed on, or null where it is a photo or a pattern. */
export function backgroundAt(page, box) {
  const [x0, y0, x1, y1] = [Math.max(0, box[0] - 12), Math.max(0, box[1] - 8), Math.min(page.width - 1, box[2] + 12), Math.min(page.height - 1, box[3] + 8)].map(Math.round);
  const each = (count) => { for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = (y * page.width + x) * 3; count(page.data[i], page.data[i + 1], page.data[i + 2]); } };
  const seen = new Map();
  each((r, g, b) => { const k = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4); const e = seen.get(k) ?? seen.set(k, [0, 0, 0, 0]).get(k); e[0]++; e[1] += r; e[2] += g; e[3] += b; });
  const [most] = [...seen.values()].sort((a, b) => b[0] - a[0]); if (!most) return null;
  const colour = most.slice(1).map((v) => v / most[0]);
  let near = 0; let all = 0; each((r, g, b) => { all++; if (Math.abs(r - colour[0]) + Math.abs(g - colour[1]) + Math.abs(b - colour[2]) < 40) near++; });
  return near >= 0.5 * all ? colour.map(Math.round) : null;
}

/** Everything on the page that is not of this colour, without its text and stamps. */
function thingsOn(page, colour, blanks) {
  const [R, G, B] = colour; const white = Math.min(...colour) > 246;
  const far = white ? (r, g, b) => Math.min(r, g, b) < 236 : (r, g, b) => Math.abs(r - R) + Math.abs(g - G) + Math.abs(b - B) > 54;
  const { mask, W, H } = maskOf(page, far);
  for (const { box, round } of blanks) {
    const [cx, cy] = middle(box); const rx = wide(box) / 2 + 5; const ry = tall(box) / 2 + 5;
    for (let y = Math.max(0, Math.floor((box[1] - 5) / STEP)); y < Math.min(H, (box[3] + 5) / STEP); y++) for (let x = Math.max(0, Math.floor((box[0] - 5) / STEP)); x < Math.min(W, (box[2] + 5) / STEP); x++) {
      if (!round || ((x * STEP - cx) / rx) ** 2 + ((y * STEP - cy) / ry) ** 2 <= 1) mask[y * W + x] = 0;
    }
  }
  const tint = (x, y) => { const i = (y * page.width + x) * STEP * 3; return page.data[i] > 170 && page.data[i + 1] < 110 && page.data[i + 2] < 110; };
  return { W, H, ...connect(mask, W, H, tint) };
}

/**
 * items: every price of the page [{ b, nameBox (null: not read), nameLines: [box] }]; texts:
 * boxes of what else is printed. → Map item → { box, things, ids }, only for the items whose photo is certain.
 */
export function photosOf(page, items, texts = []) {
  const over = stamps(page);
  const blanks = [...over.map((s) => ({ box: s.box, round: s.kind === 'circle' })), ...texts.map((box) => ({ box })), ...items.map((i) => ({ box: i.b })), ...items.flatMap((i) => i.nameLines ?? []).map((box) => ({ box }))];
  const colours = new Map(); // colour → the items printed on it
  for (const i of items) {
    const c = backgroundAt(page, i.nameBox ?? i.b); if (!c) continue;
    const k = [...colours.keys()].find((o) => o.reduce((n, v, x) => n + Math.abs(v - c[x]), 0) < 30) ?? c;
    colours.set(k, [...(colours.get(k) ?? []), i]);
  }
  const photos = [];
  for (const [colour] of colours) {
    const things = thingsOn(page, colour, blanks);
    const big = things.blobs.filter((b) => b.size > 600 && wide(b.box) < 620 && tall(b.box) < 620 && wide(b.box) > 40 && tall(b.box) > 50);
    const small = things.blobs.filter((b) => b.size > 6 && b.size <= 600 && b.red < 0.5);
    // Pieces that nearly touch are one photo: two packs, a bottle and its box.
    const groups = [];
    for (const b of big.sort((x, y) => y.size - x.size)) {
      const near = groups.filter((g) => g.some((o) => gap(o.box, b.box) < 14));
      const one = [b, ...near.flat()]; for (const g of near) groups.splice(groups.indexOf(g), 1); groups.push(one);
    }
    for (const g of groups) {
      const parts = [...g, ...small.filter((s) => g.some((o) => gap(o.box, s.box) < 5))];
      const box = union(parts.map((p) => p.box));
      if (wide(box) < 60 || tall(box) < 60 || wide(box) > 640 || tall(box) > 640 || box[0] < 6 || box[1] < 6 || box[2] > page.width - 6 || box[3] > page.height - 6) continue;
      photos.push({ box, colour, things, ids: new Set(parts.map((p) => p.n)) });
    }
  }
  const across = (a, b) => (Math.min(a[2], b[2]) - Math.max(a[0], b[0])) / Math.min(wide(a), wide(b));
  const cost = (i, p) => {
    const price = i.b; const name = i.nameBox; const photo = p.box;
    const beside = gap(photo, price);
    const left = middle(photo)[0] < middle(price)[0] - 20;
    if (!name) return left && beside < 120 && price[1] < photo[3] && price[3] > photo[1] ? 20 + beside / 3 : Infinity;
    // The price stands to the right of its photo, or under it over the name.
    const over = photo[3] <= price[1] + 30 && across(photo, union([price, name])) > 0.5;
    if (beside > 190 || !(left || over)) return Infinity;
    const down = name[1] - photo[3];
    if (down > -30 && down < 215 && across(photo, name) > 0.4) {
      const between = [Math.max(photo[0], name[0]), photo[3], Math.min(photo[2], name[2]), name[1]];
      if (down > 20 && items.some((o) => o !== i && [o.b, o.nameBox].some((b) => b && gap(b, between) === 0))) return Infinity;
      return Math.max(0, down) * 0.35 + beside / 4;
    }
    const aside = gap(photo, name);
    return name[0] > photo[2] - 30 && aside < 60 && name[1] < photo[3] && name[3] > photo[1] ? aside + beside / 4 : Infinity;
  };
  const pairs = pairUp(items, photos, cost);
  const out = new Map();
  for (const [i, p] of pairs) {
    if (!i.nameBox) continue;
    const mine = cost(i, p);
    if (items.some((o) => o !== i && !pairs.has(o) && cost(o, p) < mine + 25)) continue; // another price has no photo and could own this one
    const [a, b] = [p.box[1], p.box[3]];
    const second = photos.filter((q) => q.things === p.things && ![...pairs.values()].includes(q) && gap(q.box, p.box) < 45 && Math.min(b, q.box[3]) - Math.max(a, q.box[1]) > 0.7 * Math.max(b - a, tall(q.box))
      && cost(i, q) < Infinity && items.every((o) => o === i || cost(o, q) === Infinity));
    out.set(i, second.length ? { ...p, box: union([p.box, ...second.map((q) => q.box)]), ids: new Set([...p.ids, ...second.flatMap((q) => [...q.ids])]) } : p);
  }
  return out;
}

/** The photo alone on white. → { data (RGB), width, height } */
export function cutOut(page, { box, things, ids }) {
  const pad = 4; const { W, H, id } = things;
  const x0 = Math.max(0, box[0] - pad); const y0 = Math.max(0, box[1] - pad);
  const width = Math.min(page.width, box[2] + pad) - x0; const height = Math.min(page.height, box[3] + pad) - y0;
  const inner = insideOf(things, ids, box);
  const data = Buffer.alloc(width * height * 3, 255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const mx = Math.min(W - 1, ((x + x0) / STEP) | 0); const my = Math.min(H - 1, ((y + y0) / STEP) | 0);
    let mine = ids.has(id[my * W + mx]) || inner(mx, my);
    for (let d = 0; !mine && d < 4; d++) { const q = Math.min(H - 1, Math.max(0, my + [0, 0, 1, -1][d])) * W + Math.min(W - 1, Math.max(0, mx + [1, -1, 0, 0][d])); mine = !id[my * W + mx] && ids.has(id[q]); }
    if (!mine) continue;
    const i = ((y + y0) * page.width + x + x0) * 3; const o = (y * width + x) * 3;
    data[o] = page.data[i]; data[o + 1] = page.data[i + 1]; data[o + 2] = page.data[i + 2];
  }
  return { data, width, height };
}

// Light parts in the middle of a photo have the colour of the page and belong to the photo:
// whatever cannot be reached from the edge of its box without crossing it.
function insideOf({ W, H, id }, ids, box) {
  const x0 = Math.max(0, Math.floor(box[0] / STEP) - 1); const y0 = Math.max(0, Math.floor(box[1] / STEP) - 1);
  const w = Math.min(W - 1, Math.ceil(box[2] / STEP) + 1) - x0 + 1; const h = Math.min(H - 1, Math.ceil(box[3] / STEP) + 1) - y0 + 1;
  const out = new Uint8Array(w * h); const stack = [];
  const visit = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h || out[y * w + x] || ids.has(id[(y + y0) * W + x + x0])) return; out[y * w + x] = 1; stack.push(y * w + x); };
  for (let x = 0; x < w; x++) { visit(x, 0); visit(x, h - 1); }
  for (let y = 0; y < h; y++) { visit(0, y); visit(w - 1, y); }
  while (stack.length) { const p = stack.pop(); const x = p % w; const y = (p / w) | 0; visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
  return (mx, my) => { const x = mx - x0; const y = my - y0; return x >= 0 && y >= 0 && x < w && y < h && !out[y * w + x]; };
}

/**
 * Is a price in a red circle, and in the middle of it? → { red (share of its box), left, right
 * (free red beside it, in pixels) }. A price that lost its first digit stands off the middle.
 */
export function circleAt({ data, width, height }, box) {
  const [x0, y0, x1, y1] = [Math.max(0, box[0] | 0), Math.max(0, box[1] | 0), Math.min(width - 1, box[2] | 0), Math.min(height - 1, box[3] | 0)];
  let red = 0; let all = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = (y * width + x) * 3; all++; if (data[i] > 190 && data[i + 1] < 70 && data[i + 2] < 80) red++; }
  const isRed = (x, y) => { const i = (y * width + x) * 3; return data[i] > 180 && data[i + 1] < 90 && data[i + 2] < 100; };
  let left = 0; let right = 0;
  for (const f of [0.35, 0.5, 0.65]) {
    const y = Math.round(y0 + (y1 - y0) * f);
    let x = x0 - 4; while (x > 0 && isRed(x, y)) x--; left += (x0 - x) / 3;
    x = x1 + 4; while (x < width - 1 && isRed(x, y)) x++; right += (x - x1) / 3;
  }
  return { red: red / (all || 1), left: Math.round(left), right: Math.round(right) };
}
