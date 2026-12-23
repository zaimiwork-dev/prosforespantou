// The product's own photo out of Discount Markt's leaflet (2026-12-23), without AI.
//
// On most pages every product picture is an object of its own in the PDF
// (lib/pdf-page): it is drawn alone, without price tag, words or neighbours.
// `picturesOf` finds which pictures are whose, from the ink they really have on
// the page: a picture's frame is often far wider than the product in it.
//
// Other pages are one flat picture. There lib/flat-picture tells the products
// from the background and the same rules find whose they are. Bottles that stand
// on a shelf in the background are cut out column by column.
//
// What is not certain gets no photo: the app then shows its icon.
import { backgroundOf, bottlesOf, piecesOf, tagAround } from './flat-picture.mjs';
import { cutPhoto, onWhite } from './ab-leaflet-photos.mjs';
import { pairUp } from './dm-leaflet-page.mjs';

const KINDS = [
  [/\/discountmarkt\/[0-9a-f]{20}\.\w+$/, 4], // lib/mirror-images: a copy of the one on the store's website
  [/\/discountmarkt\/leaflet-/, 2],
  [/\/discountmarkt\/part-/, 1], // a corner is under the price tag, or a neighbour looks in
  [/\/discountmarkt\//, 0], // cut out by an AI, until 2026-12-22
];
/** How good a photo of ours is; 3 is another supermarket's, -1 none. The better one stays. */
export const photoRank = (url) => (url ? KINDS.find(([re]) => re.test(url))?.[1] ?? 3 : -1);

const wide = (b) => b[2] - b[0];
const tall = (b) => b[3] - b[1];
const area = (b) => wide(b) * tall(b);
const midX = (b) => (b[0] + b[2]) / 2;
const midY = (b) => (b[1] + b[3]) / 2;
const around = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];
const boxOf = (spots) => spots.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x + 1), Math.max(b[3], y + 1)], [Infinity, Infinity, 0, 0]);
const gap = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));

const WHITE = 246; // a channel under this is ink
/**
 * Every picture of a page drawn alone, a pixel to a point: { no, box, ink, spots,
 * plain, ground }: where it has ink, how much of that box is ink, the inked
 * pixels as [x, y], `plain` for a shadow (grey and soft), `ground` for the page's
 * background, by its ink: the frame of a turned picture is far larger than itself.
 */
export function inksOf(pdf, page) {
  const out = [];
  page.images.forEach(({ box: frame }, no) => {
    const box = [Math.max(0, Math.floor(frame[0])), Math.max(0, Math.floor(frame[1])), Math.min(page.width, frame[2]), Math.min(page.height, frame[3])];
    if (wide(box) < 4 || tall(box) < 4) return;
    const { data, width, height } = pdf.drawPictures(page.no, [no], box, 1);
    const spots = [];
    let vivid = 0; // colour, or a step from light to dark: a shadow has neither
    let before = null;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r >= WHITE && g >= WHITE && b >= WHITE) { before = null; continue; }
        spots.push([box[0] + x, box[1] + y]);
        if (Math.max(r, g, b) - Math.min(r, g, b) > 24 || (before !== null && Math.abs(g - before) > 30)) vivid++;
        before = g;
      }
    }
    if (!spots.length) return; // a glitter: white light and nothing else
    const own = boxOf(spots);
    out.push({ no, box: own, ink: spots.length / area(own), spots, plain: vivid < spots.length * 0.02, ground: spots.length > 0.2 * page.width * page.height });
  });
  return out;
}

const FAR = 50; // points between a picture and its price; most touch
const UNDER = 35; // … and more for a picture that begins under the price: mostly the next row's
const ASIDE = 0.25; // what a point to the left or right of the price adds
const WIDEST = 380; // points: a garland across the page
const DECOR = 3000; // square points: pictures under this do not count for the page's usual size
const TINY = 0.3; // of the usual size: a logo, a flag, a star …
const LONG = 62; // … unless it is a bottle or a chocolate bar
const SMALL = 80; // what a picture much smaller than usual adds: a logo or a garland lies nearer than the product
const DISH = 15; // what one three times larger adds, «πρόταση σερβιρίσματος»: the pack shows what one buys

const apart = (box, [x, y]) => Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - y, 0, y - box[3]));
const isOn = (box, b) => midX(b) > box[0] && midX(b) < box[2] && midY(b) > box[1] && midY(b) < box[3];

/**
 * all: inksOf the page, or the pieces of a flat one; offers of the same page:
 * [{ nameBox, priceBox, card }]. → for each offer the numbers of its pictures,
 * or null when none is surely its own.
 */
export function picturesOf(all, offers) {
  const own = offers.map(() => null);
  const inks = all.filter((k) => !k.ground && wide(k.box) < WIDEST);
  // A card has one name: all its pictures show it, whatever the size and price.
  const onCard = new Set();
  offers.forEach((o, i) => {
    if (!o.card) return;
    const inside = inks.filter((k) => isOn(o.card, k.box));
    inside.forEach((k) => onCard.add(k));
    const largest = Math.max(0, ...inside.map((k) => area(k.box)));
    const pictures = inside.filter((k) => area(k.box) > largest * 0.12);
    if (pictures.length) own[i] = pictures.map((k) => k.no);
  });

  // One name with two prices (lemon 0,89, chocolate 0,99) has one picture.
  const open = [];
  for (const [i, o] of offers.entries()) {
    if (o.card) continue;
    const same = open.find((x) => x.nameBox.join() === o.nameBox.join());
    if (same) { same.of.push(i); same.prices.push(o.priceBox); } else open.push({ of: [i], nameBox: o.nameBox, prices: [o.priceBox] });
  }
  // The same frame twice is one picture (the product and its shadow).
  const groups = [];
  for (const ink of inks.filter((k) => !onCard.has(k))) {
    const twin = groups.find((g) => Math.max(...ink.box.map((v, k) => Math.abs(v - g.parts[0].box[k]))) < 12);
    if (twin) { twin.parts.push(ink); twin.box = around([twin.box, ink.box]); } else groups.push({ parts: [ink], box: ink.box });
  }
  const long = (b) => Math.max(wide(b), tall(b));
  // Not the middle one: beside every pack of meat stands a large dish.
  const typical = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 3)];
  const products = groups.filter((g) => area(g.box) > DECOR && !g.parts.every((p) => p.plain));
  const usual = typical(products.map((g) => area(g.box))) ?? DECOR;
  const usualLong = typical(products.map((g) => long(g.box))) ?? LONG;
  const pictures = groups.filter((g) => (area(g.box) > usual * TINY || long(g.box) > LONG) && !g.parts.every((p) => p.plain));
  const sized = (g) => SMALL * (1 - Math.min(1, Math.max(area(g.box) / usual, (long(g.box) / usualLong) ** 2))) + (area(g.box) > usual * 3 ? DISH : 0);
  const far = new Map(pictures.map((g) => [g, open.map(({ nameBox, prices }) => {
    const under = prices.every((p) => g.box[1] > p[1] + 5);
    if (under && area(g.box) < usual * 0.6) return Infinity;
    let d = Infinity;
    for (const part of g.parts) for (const s of part.spots) d = Math.min(d, apart(nameBox, s) + 3, ...prices.map((p) => apart(p, s)));
    return d + Math.abs(midX(around([nameBox, ...prices])) - midX(g.box)) * ASIDE + (under ? UNDER : 0);
  })]));
  const cost = (o, g) => { const d = far.get(g)[open.indexOf(o)]; return d > FAR ? Infinity : d + sized(g); };
  const first = pairUp(open, pictures, cost);
  const taken = new Set(first.values());
  const lists = open.map((o) => (first.has(o) ? [first.get(o)] : []));
  // «κεράσι / πορτοκάλι»: two packs as large as each other, one price.
  for (const g of pictures) {
    if (taken.has(g)) continue;
    const i = far.get(g).indexOf(Math.min(...far.get(g)));
    const main = lists[i][0];
    const like = (side) => side(g.box) / side(main.box) > 0.55 && side(g.box) / side(main.box) < 1.8;
    if (main && far.get(g)[i] <= FAR && gap(main.box, g.box) < 14 && like(wide) && like(tall)) lists[i].push(g);
  }
  open.forEach((o, i) => {
    // Lemon 0,89, chocolate 0,99, and one picture: of which? Two sizes look the same.
    const kinds = o.of.map((k) => (offers[k].lines ?? []).map((l) => l.text));
    const differ = kinds.some((texts) => texts.some((t) => !/\d/.test(t) && !kinds.every((other) => other.includes(t))));
    if (!lists[i].length || (lists[i].length < o.of.length && differ)) return;
    for (const k of o.of) own[k] = lists[i].flatMap((g) => g.parts.map((p) => p.no));
  });
  return own;
}

// ---- flat pages ------------------------------------------------------------

const EDGE = 7; // points at the sides of a page that are cut off after printing
const NEAR = 5; // points from a product to a bit of it that lost its connection
const RIM = 3; // points of coloured edge around a sticker
const BITE = 12; // points of a product beside a price tag: the rest of it is under the tag
const within = (box, b, by = 0) => b[0] >= box[0] - by && b[1] >= box[1] - by && b[2] <= box[2] + by && b[3] <= box[3] + by;

/**
 * A page's background with the products painted on it → for each offer { spots, box }
 * on the page, or null, and what `cutFlat` needs. For a page that has no picture
 * objects of its own; inks: inksOf the page.
 */
export function flatPage(pdf, page, inks, offers) {
  const which = inks.filter((k) => k.ground).map((k) => k.no);
  if (!which.length || !offers.length) return { own: offers.map(() => null) };
  const picture = pdf.drawPictures(page.no, which, [0, 0, page.width, page.height], 1);
  const { width: W, height: H } = picture;
  const tags = offers.map((o) => tagAround(picture, o.priceBox)?.map((v, k) => v + (k < 2 ? -2 : 2)) ?? null);
  // The store's own words lie on the background, or on a sticker or a banner,
  // which are no product either; the words on a pack are in other letters.
  const words = page.runs.filter((r) => /^CeraPr/i.test(r.font) && !tags.some((t) => t && gap(t, r.box) === 0)).map((r) => r.box);
  const { from, colors } = backgroundOf(picture, [...offers.map((o) => o.nameBox), ...words]);
  const under = colors.slice(0, offers.length);
  const isSticker = colors.map((c) => under.every((u) => Math.max(...u.map((v, k) => Math.abs(v - c[k]))) > 50));
  const behind = new Uint8Array(W * H); // 0 product, 1 background, 2 a tag, a sticker or the page's edge
  for (let i = 0; i < W * H; i++) if (from[i] >= 0) behind[i] = isSticker[from[i]] ? 2 : 1;
  const clear = ([x0, y0, x1, y1]) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, y1); y++) behind.fill(2, y * W + Math.max(0, Math.round(x0)), y * W + Math.min(W, Math.round(x1)));
  };
  for (let round = 0; round < RIM; round++) {
    const rim = [];
    for (let i = W; i < W * (H - 1); i++) if (!behind[i] && [i - 1, i + 1, i - W, i + W].some((j) => behind[j] === 2)) rim.push(i);
    for (const i of rim) behind[i] = 2;
  }
  tags.filter(Boolean).forEach(clear);
  [[0, 0, W, EDGE], [0, H - EDGE, W, H], [0, 0, EDGE, H], [W - EDGE, 0, W, H]].forEach(clear);

  const pieces = piecesOf(behind, W, H);
  const solid = pieces.filter((p) => !p.thin && (wide(p.box) < W * 0.8 || tall(p.box) < H * 0.5)); // or a frame
  const found = picturesOf(solid, offers.map(({ nameBox, priceBox }) => ({ nameBox, priceBox })));
  const own = found.map((nos) => nos && nos.map((no) => pieces[no]));
  const out = own.map((list) => list && { spots: list.flatMap((p) => p.spots), box: around(list.map((p) => p.box)) });

  // Two packs on one plate are one piece: each price has what is nearest to it.
  const reach = (o, s) => Math.min(apart(o.priceBox, s), apart(o.nameBox, s));
  offers.forEach((o, i) => {
    if (out[i]) return;
    const k = own.findIndex((list) => list?.some((p) => p.spots.some((s) => apart(o.priceBox, s) < 14)));
    if (k < 0) return;
    const both = out[k].spots;
    const mine = both.filter((s) => reach(o, s) < reach(offers[k], s));
    if (mine.length < 600 || both.length - mine.length < 600) return;
    out[i] = { spots: mine, box: boxOf(mine) };
    const rest = both.filter((s) => reach(o, s) >= reach(offers[k], s));
    out[k] = { spots: rest, box: boxOf(rest) };
  });

  // A white cup on snow falls apart into its lid, its letters and its shadow. On
  // a dark page what lies about is a star, a twig or a drawing.
  const taken = new Set(own.flatMap((list) => (list ?? []).map((p) => p.no)));
  const whole = out.map((p) => p && p.box);
  const light = under.map((c) => Math.min(...c) > LIGHT);
  for (const c of pieces) {
    if (taken.has(c.no)) continue;
    const i = whole.findIndex((box, k) => box && within(box, c.box, light[k] ? NEAR : 0) && (light[k] || !c.thin));
    if (i >= 0) out[i] = { spots: [...out[i].spots, ...c.spots], box: around([out[i].box, c.box]) };
  }
  // Where the price tag was painted over a product, a piece of it is missing.
  const bitten = out.map((p) => p && tags.some((t) => t && p.spots.filter((s) => apart(t, s) < RIM + 1.5).length > BITE));
  return { which, behind, width: W, height: H, own: out, colors: under, light, bitten };
}

const LIGHT = 200; // a background with every channel above this becomes white
const MARGIN = 3; // points left around a product

/**
 * The photo of offer `i` of a flat page as a JPEG on white. On a light page the
 * background itself is turned white, shadows stay; on a dark one everything but
 * the product goes. The price tag and the neighbours always go.
 */
export async function cutFlat(pdf, page, flat, i, scale = 5) {
  const { width: W, height: H, own, behind } = flat;
  const box = own[i].box.map((v, k) => (k < 2 ? Math.max(0, v - MARGIN) : Math.min(k === 2 ? W : H, v + MARGIN)));
  const [w, h] = [wide(box), tall(box)];
  const color = flat.colors[i];
  const light = flat.light[i];

  // 1 where the picture stays, a point each.
  const stays = new Uint8Array(w * h).fill(light ? 1 : 0);
  const set = (spots, v) => { for (const [x, y] of spots) if (x >= box[0] && y >= box[1] && x < box[2] && y < box[3]) stays[(y - box[1]) * w + x - box[0]] = v; };
  own.forEach((p, k) => { if (light && p && k !== i) set(p.spots, 0); });
  set(own[i].spots, 1);
  if (!light) fillHoles(stays, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (behind[(y + box[1]) * W + x + box[0]] === 2) stays[y * w + x] = 0;

  const { data, width, height } = pdf.drawPictures(page.no, flat.which, box, scale);
  const at = (x, y) => stays[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / scale - 0.5;
    const y0 = Math.floor(v);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / scale - 0.5;
      const x0 = Math.floor(u);
      const m = (at(x0, y0) * (1 - u + x0) + at(x0 + 1, y0) * (u - x0)) * (1 - v + y0) + (at(x0, y0 + 1) * (1 - u + x0) + at(x0 + 1, y0 + 1) * (u - x0)) * (v - y0);
      const keep = Math.min(1, Math.max(0, (m - 0.6) * 4 + 0.5)); // the soft rim of a dark page stays out
      const j = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) data[j + k] = 255 - (255 - Math.min(255, light ? (data[j + k] * 255) / color[k] : data[j + k])) * keep;
      data[j + 3] = 255;
    }
  }
  return onWhite(data, width, height);
}

/**
 * Offers without a picture whose names stand in a row under a painted shelf →
 * { no, box } for each: the part of picture `no` that shows its bottle, or null.
 */
export function onShelf(pdf, page, inks, offers) {
  const out = offers.map(() => null);
  for (const ground of inks.filter((k) => k.ground)) {
    const frame = ground.box.map(Math.round);
    const row = offers.map((o, i) => ({ i, box: o.nameBox, price: o.priceBox })).filter((o) => isOn(frame, o.box)).sort((a, b) => a.box[0] - b.box[0]);
    if (row.length < 3 || Math.max(...row.map((o) => o.price[1])) - Math.min(...row.map((o) => o.price[1])) > 12) continue;
    const box = [frame[0], frame[1], frame[2], Math.round(Math.min(...row.map((o) => o.box[1]))) - 3];
    if (tall(box) < 120) continue;
    bottlesOf(pdf.drawPictures(page.no, [ground.no], box, 1), row.map((o) => midX(o.box) - box[0])).forEach((b, k) => {
      if (b) out[row[k].i] = { no: ground.no, box: [Math.max(box[0], b[0] + box[0] - 6), Math.max(box[1], b[1] + box[1] - 8), Math.min(box[2], b[2] + box[0] + 6), Math.min(box[3], b[3] + box[1])] };
    });
  }
  return out;
}

/**
 * Where each offer's photo on a page comes from: { whole, cut } or null when there
 * is none. whole: nothing of the product is missing; cut() gives the JPEG.
 */
export function photosOf(pdf, page, offers) {
  const inks = inksOf(pdf, page);
  const out = picturesOf(inks, offers).map((nos) => nos && { whole: true, cut: () => cutPhoto(pdf, page, nos) });
  const bare = offers.map((_, i) => i).filter((i) => !out[i]);
  if (bare.length < offers.length) {
    onShelf(pdf, page, inks, bare.map((i) => offers[i])).forEach((b, k) => {
      if (b) out[bare[k]] = { whole: true, cut: () => cutPhoto(pdf, page, [b.no], undefined, b.box) };
    });
    return out;
  }
  const flat = flatPage(pdf, page, inks, offers);
  flat.own.forEach((o, i) => { if (o) out[i] = { whole: !flat.bitten[i], cut: () => cutFlat(pdf, page, flat, i) }; });
  return out;
}

/** What lies inside a product belongs to it, also where it has the background's colour. */
function fillHoles(stays, w, h) {
  const out = new Uint8Array(w * h);
  const queue = [];
  const see = (i) => { if (!stays[i] && !out[i]) { out[i] = 1; queue.push(i); } };
  for (let x = 0; x < w; x++) { see(x); see((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { see(y * w); see(y * w + w - 1); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    if (x > 0) see(i - 1);
    if (x < w - 1) see(i + 1);
    if (i >= w) see(i - w);
    if (i < w * (h - 1)) see(i + w);
  }
  for (let i = 0; i < w * h; i++) if (!out[i]) stays[i] = 1;
}
