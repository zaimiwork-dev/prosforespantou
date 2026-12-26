// The product's own photo out of Lidl's printed leaflet (2026-12-24), for the
// offers lidl-hellas.gr does not list. Every product picture is an object of its own
// in the PDF (lib/pdf-page), whole and without the price tag printed over it.
//
// Two things need care. Between the products lie stars, ribbons and badges: the
// designer uses the same file on page after page, and what has the colours of such a
// file is one too. And the pictures in the PDF are small (some 170 pixels): the page
// Lidl shows on its site is more than twice as sharp, but has the prices over the
// products. `cutSharp` takes its pixels where the product is seen, the PDF's (in
// the page's colours) where something covers it, and the PDF's outline.
import { onWhite } from './ab-leaflet-photos.mjs';
import { around, gap, pairUp } from './leaflet-core.mjs';

const wide = (b) => b[2] - b[0];
const tall = (b) => b[3] - b[1];
const area = (b) => Math.max(0, wide(b)) * Math.max(0, tall(b));
const midX = (b) => (b[0] + b[2]) / 2;
const midY = (b) => (b[1] + b[3]) / 2;
const atEdge = ([x0, y0, x1, y1], page, by) => x0 < by || y0 < by || x1 > page.width - by || y1 > page.height - by;

// ── Which pictures are ornaments ─────────────────────────────────────────────

const WHITE = 246; // a channel under this is ink
const VIVID = 24; // from grey: white, grey and black do not tell a ribbon from a pack
/** One picture alone: the box and the amount of its ink, the coloured part of it, and the shares of 512 colours in that. */
export function inkOf({ data, width, height }, [left, top]) {
  const shades = new Float64Array(512);
  let ink = 0;
  let vivid = 0;
  let box = [Infinity, Infinity, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r >= WHITE && g >= WHITE && b >= WHITE) continue;
      ink++;
      box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + 1), Math.max(box[3], y + 1)];
      if (Math.max(r, g, b) - Math.min(r, g, b) <= VIVID) continue;
      vivid++;
      shades[(r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)]++;
    }
  }
  return ink ? { box: box.map((v, k) => v + (k % 2 ? top : left)), ink, vivid: vivid / ink, shades: shades.map((n) => n / Math.max(1, vivid)) } : null;
}

const COLOURED = 0.25; // of its ink: a white pack with a gold cap is no gold star
/** 0 … 1: how much of the colour in two pictures is the same. */
export const alike = (a, b) => (Math.min(a.vivid, b.vivid) < COLOURED ? 0 : a.shades.reduce((sum, v, i) => sum + Math.min(v, b.shades[i]), 0));

const SAME = 0.6; // so much of the same colour
const FILES = 3; // the same file on so many pages is an ornament, and what is alike to it
const THIN = 0.61; // of its box: a ribbon, a bow, a handful of stars …
const PAGES = 4; // … whose colours come again on so many other pages

/**
 * pages: readPage of every page → for each page the pictures that can be a
 * product's: [{ no, box, cut, … }]. cut: it runs over the edge of the paper.
 */
export function productPictures(pdf, pages) {
  const uses = new Map();
  const all = pages.flatMap((page) => {
    const files = pdf.pictureFiles(page.no);
    return page.images.flatMap(({ box: [x0, y0, x1, y1] }, no) => {
      const { mark } = files[no];
      uses.set(mark, (uses.get(mark) ?? new Set()).add(page.no));
      const box = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(page.width, x1), Math.min(page.height, y1)];
      const ink = wide(box) < 8 || tall(box) < 8 ? null : inkOf(pdf.drawPictures(page.no, [no], box, 1), box);
      // A fifth of the page: its background.
      return ink && ink.ink < 0.2 * page.width * page.height ? [{ page: page.no, no, mark, ...ink, thin: ink.ink < THIN * area(ink.box), cut: atEdge(ink.box, page, 2) }] : [];
    });
  });
  const often = (p) => uses.get(p.mark).size >= FILES;
  const known = [...new Map(all.filter(often).map((p) => [p.mark, p])).values()];
  const thin = all.filter((p) => p.thin);
  const isOrnament = (p) => often(p) || known.some((o) => alike(o, p) >= SAME)
    || (p.thin && new Set(thin.filter((o) => o.page !== p.page && alike(o, p) >= SAME).map((o) => o.page)).size >= PAGES);
  const products = all.filter((p) => !isOrnament(p));
  return pages.map((page) => products.filter((p) => p.page === page.no));
}

// ── Whose picture is it ──────────────────────────────────────────────────────

const FAR = 60; // points from a picture to its name or price; most nearly touch
const NARROW = 25; // … in the Lidl Plus column, where it stands right of the name
const CLEAR = 8; // points nearer than to an offer without a picture of its own
const LABEL = 28; // points of label over a price
const LONG = 45; // points: under this it is a swatch of cloth or a seal
const SMALL = 40; // points that count for a picture much smaller than the others: a prize it has won
const SCENE = 0.06; // of the page, and cut off at its edge: a laid table, no product

/** Points between a picture and an offer; Infinity where Lidl never puts one: right of the price, or under it. */
export function distance(picture, { nameBox, priceBox }) {
  const price = [priceBox[0], priceBox[1] - LABEL, priceBox[2], priceBox[3]];
  const all = around([nameBox, price]);
  const ways = [];
  // Left of the name, at the same height.
  const beside = Math.min(picture[3], all[3]) - Math.max(picture[1], all[1]);
  if (picture[2] < nameBox[0] + 14 && beside > 0.4 * Math.min(tall(picture), tall(all))) {
    ways.push(Math.max(0, nameBox[0] - picture[2]) + Math.abs(midY(picture) - midY(all)) * 0.15);
  }
  // Over the name or over the price.
  const over = Math.min(picture[2], all[2]) - Math.max(picture[0], all[0]);
  if (midY(picture) < Math.min(nameBox[1], priceBox[1]) && over > 0.4 * Math.min(wide(picture), wide(all))) {
    ways.push(Math.max(0, Math.min(nameBox[1], price[1]) - picture[3]) + Math.abs(midX(picture) - midX(all)) * 0.15);
  }
  // Right of the name and over the price.
  const aside = Math.max(0, picture[0] - nameBox[2]);
  const level = Math.min(picture[3], nameBox[3]) - Math.max(picture[1], nameBox[1]);
  if (picture[0] > nameBox[2] - 14 && aside < NARROW && picture[0] < price[2] && picture[3] < priceBox[1] && level > 0.3 * tall(picture)) ways.push(aside);
  return Math.min(Infinity, ...ways);
}

// Two packs of one kind: as large as each other, and they touch.
const near = (x, y) => x / y > 0.6 && x / y < 1.67;
const pair = (a, b) => near(wide(a.box), wide(b.box)) && near(tall(a.box), tall(b.box)) && gap(a.box, b.box) < 3;

/**
 * pictures: [{ no, box }] of one page, ornaments left out. → for each offer
 * ({ nameBox, priceBox }) the numbers of its pictures, or null when none is surely its own.
 */
export function picturesOf(pictures, offers, page) {
  const products = pictures.filter(({ box }) => Math.max(wide(box), tall(box)) >= LONG && !(atEdge(box, page, 3) && area(box) > SCENE * page.width * page.height));
  // Not the middle one: a dish of roast meat is larger than the packs beside it.
  const usual = products.map((p) => area(p.box)).sort((a, b) => a - b)[Math.floor(products.length / 3)];
  const far = new Map(products.map((p) => [p, offers.map((o) => distance(p.box, o))]));
  const nearest = (p) => Math.min(...far.get(p));
  const cost = (o, p) => {
    const d = far.get(p)[offers.indexOf(o)];
    if (d > FAR) return Infinity;
    // The second boot stands beside the next name; the first one touches its own.
    const twin = products.some((q) => q !== p && pair(p, q) && nearest(q) + CLEAR < d && far.get(q)[offers.indexOf(o)] > nearest(q));
    return twin ? Infinity : d + SMALL * (1 - Math.min(1, area(p.box) / usual));
  };
  const main = pairUp(offers, products, cost);
  const taken = new Set(main.values());
  return offers.map((o, i) => {
    const first = main.get(o);
    if (!first) return null;
    // As near to an offer that has none: whose it is, nobody can say.
    if (offers.some((x, k) => k !== i && !main.has(x) && far.get(first)[k] - far.get(first)[i] < CLEAR)) return null;
    const group = [first];
    // The other flavours beside it, unless they stand nearer to another name.
    const free = products.filter((p) => !taken.has(p) && far.get(p)[i] <= nearest(p));
    for (let next; (next = free.find((p) => !group.includes(p) && group.some((g) => pair(g, p))));) group.push(next);
    return group.map((p) => p.no).sort((a, b) => a - b);
  });
}

/**
 * Of the prints of one item (the front page and inside, this week's leaflet and the
 * next one's) the one that shows it best: whole before cut off at the edge of the
 * paper, then the larger. prints: [{ pictures: those of its page, which }] → one of
 * them, or null when none has a picture of its own.
 */
export function bestPrint(prints) {
  const rated = prints.filter((p) => p.which?.length).map((p) => {
    const own = p.pictures.filter((x) => p.which.includes(x.no));
    return { print: p, cut: own.some((x) => x.cut), size: area(around(own.map((x) => x.box))) };
  });
  return rated.sort((a, b) => a.cut - b.cut || b.size - a.size)[0]?.print ?? null;
}

// ── The photo itself ─────────────────────────────────────────────────────────

const HOLD = 100; // so much (squared levels) must a colour vary before its own difference counts
/**
 * The two files are made from one design, but not with the same colours: the greens
 * differ most. Learnt from the pixels both show (`see`), so that no patch is left
 * where a price tag was: `turn` makes of the PDF's colour the page's.
 */
export function colourLesson() {
  const K = [0, 1, 2];
  let n = 0;
  const sum = [0, 0, 0];
  const off = [0, 0, 0];
  const pp = K.map(() => [0, 0, 0]);
  const po = K.map(() => [0, 0, 0]);
  return {
    see(from, to) {
      n++;
      for (const i of K) {
        sum[i] += from[i];
        off[i] += to[i] - from[i];
        for (const j of K) { pp[i][j] += from[i] * from[j]; po[i][j] += from[i] * (to[j] - from[j]); }
      }
    },
    turn() {
      if (n < 200) return (c) => c; // too little to learn from
      const mean = sum.map((v) => v / n);
      const shift = off.map((v) => v / n);
      const c = K.map((i) => K.map((j) => pp[i][j] / n - mean[i] * mean[j] + (i === j ? HOLD : 0)));
      const minor = (i, j) => { const [a, b] = K.filter((k) => k !== i); const [d, e] = K.filter((k) => k !== j); return (c[a][d] * c[b][e] - c[a][e] * c[b][d]) * ((i + j) % 2 ? -1 : 1); };
      const det = K.reduce((s, j) => s + c[0][j] * minor(0, j), 0);
      // How much each colour's difference follows the colour itself (least squares).
      const slope = K.map((i) => K.map((j) => K.reduce((s, k) => s + (minor(k, i) / det) * (po[k][j] / n - mean[k] * shift[j]), 0)));
      return (from) => K.map((j) => Math.min(255, Math.max(0, Math.round(from[j] + shift[j] + K.reduce((s, i) => s + slope[i][j] * (from[i] - mean[i]), 0)))));
    },
  };
}

const SOLID = 0.97; // under this it is the picture's soft edge or its shadow
const OVER = 12; // so far from the picture alone: something is printed over it
const RIM = 2; // pixels around such a place

/**
 * The pictures `which` as a JPEG on white. sharpPage: the page as Lidl shows it on
 * its site ({ data: RGB, width, height }), or null: then the PDF's own pixels do.
 */
export async function cutSharp(pdf, page, which, sharpPage) {
  const frame = around(which.map((no) => page.images[no].box));
  const scale = sharpPage ? sharpPage.width / page.width : 3;
  // Whole pixels of the sharp page, so that both lie exactly over each other.
  const [x0, y0] = [0, 1].map((k) => Math.max(0, Math.floor(frame[k] * scale)));
  const x1 = Math.min(Math.floor(page.width * scale), Math.ceil(frame[2] * scale));
  const y1 = Math.min(Math.floor(page.height * scale), Math.ceil(frame[3] * scale));
  const box = [x0, y0, x1, y1].map((v) => v / scale);
  const alone = pdf.drawPictures(page.no, which, box, scale);
  if (!sharpPage) return onWhite(alone.data, alone.width, alone.height);

  const { width: w, height: h, data: out } = alone;
  const dark = pdf.drawPictures(page.no, which, box, scale, 0xff000000).data; // on black: what differs from white shows through
  const all = pdf.drawPictures(page.no, null, box, scale).data;
  const seen = new Uint8Array(w * h);
  const covered = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    const solid = 1 - (out[j] - dark[j] + out[j + 1] - dark[j + 1] + out[j + 2] - dark[j + 2]) / 765;
    if (solid < SOLID) continue;
    if ([0, 1, 2].every((k) => Math.abs(all[j + k] - out[j + k]) <= OVER)) seen[i] = 1; else covered[i] = 1;
  }
  const clear = (x, y) => {
    for (let v = Math.max(0, y - RIM); v <= Math.min(h - 1, y + RIM); v++) {
      for (let u = Math.max(0, x - RIM); u <= Math.min(w - 1, x + RIM); u++) if (!seen[v * w + u]) return false;
    }
    return true;
  };
  const lesson = colourLesson();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!seen[i]) continue;
      if (!clear(x, y)) { covered[i] = 1; continue; }
      const from = ((y + y0) * sharpPage.width + x + x0) * 3;
      const to = [sharpPage.data[from], sharpPage.data[from + 1], sharpPage.data[from + 2]];
      lesson.see([out[i * 4], out[i * 4 + 1], out[i * 4 + 2]], to);
      for (let k = 0; k < 3; k++) out[i * 4 + k] = to[k];
    }
  }
  const turn = lesson.turn();
  for (let i = 0; i < w * h; i++) {
    if (!covered[i]) continue;
    const to = turn([out[i * 4], out[i * 4 + 1], out[i * 4 + 2]]);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = to[k];
  }
  return onWhite(out, w, h);
}
