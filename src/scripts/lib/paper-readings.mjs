// A picture-leaflet page is given to the text reader many times: whole, in pieces, larger,
// in another colour. This file says which pieces, and puts what was read in them back to its
// place on the page (2026-12-31). Why so often: lib/paper-words.
//
// Pure: no pictures, no files. A piece is { way, lang, page, left, top, w, h, scale, pad, green }
// and its file name says all of it.

export const PAGE_WIDTH = 1614; // the sizes in lib/paper-page are pixels of a page this wide

const WAYS = [
  { way: 'full', lang: 'el', scale: 2 },
  { way: 'tiles', lang: 'el', scale: 2.4, w: 700, h: 720 },
  { way: 'small', lang: 'el', scale: 1.5, w: 700, h: 720 },
  { way: 'large', lang: 'el', scale: 3.2, w: 480, h: 480 },
  // Red print has no green in it: turned round, the white price in a red circle is black on white.
  { way: 'green', lang: 'el', scale: 2.4, w: 700, h: 720, green: true },
  { way: 'shift', lang: 'el', scale: 2, w: 560, h: 600 },
  { way: 'english', lang: 'en', scale: 2, w: 807, h: 740 },
  { way: 'english', lang: 'en', scale: 2, w: 807, h: 740, green: true },
];
const OVERLAP = 120;

/** The pieces of a page of this size, overlapping so that every word is whole in one of them. */
export function piecesOf(page, width, height) {
  return WAYS.flatMap(({ w = width, h = height, green = false, ...way }) => {
    const across = w === width ? 1 : Math.ceil((width - OVERLAP) / (w - OVERLAP));
    const down = h === height ? 1 : Math.ceil((height - OVERLAP) / (h - OVERLAP));
    return Array.from({ length: across * down }, (_, k) => ({
      ...way, page, w, h, green, pad: 0,
      left: Math.round(((k % across) * (width - w)) / Math.max(1, across - 1)),
      top: Math.round((Math.floor(k / across) * (height - h)) / Math.max(1, down - 1)),
    }));
  });
}

/**
 * The second look, at what the first one left open: every name by itself, the places of
 * prices that few readings saw, that have no cents, or that a price per kilo says must be
 * there, and under a price without a proof, where its price per kilo would stand.
 * read: the page as lib/paper-page has it; isRed(box): is this price in a red circle?
 */
export function secondLook(page, read, isRed, width, height) {
  const out = [];
  const add = (box, looks) => {
    const left = Math.max(0, Math.round(box[0])); const top = Math.max(0, Math.round(box[1]));
    const w = Math.min(width, Math.round(box[2])) - left; const h = Math.min(height, Math.round(box[3])) - top;
    if (w < 20 || h < 20) return;
    for (const l of looks) if (Math.max(w, h) * l.scale + 2 * l.pad < 4000) out.push({ way: 'near', page, left, top, w, h, green: false, ...l });
  };
  const NAME = [['el', 3, 0], ['el', 4, 0], ['el', 3, 60], ['en', 3, 0], ['en', 3, 60]].map(([lang, scale, pad]) => ({ lang, scale, pad }));
  const PRICE = [[1.5, 0], [2, 0], [3, 0], [2, 40]].flatMap(([scale, pad]) => [false, true].map((green) => ({ lang: 'el', scale, pad, green })));
  for (const { name } of read.items) if (name) add([name.b[0] - 60, name.b[1] - 72, name.b[2] + 60, name.b[3] + 34], NAME);
  const ENGLISH = [[2, 0], [3, 0]].flatMap(([scale, pad]) => [false, true].map((green) => ({ lang: 'en', scale, pad, green })));
  const UNIT = [[2, 0], [3, 0], [3, 40]].map(([scale, pad]) => ({ lang: 'el', scale, pad }));
  for (const { b, sure, price, votes, old, unit, english } of read.items) {
    if (!english) add([b[0] - 60, b[1] - 35, b[2] + 40, b[3] + 35], ENGLISH);
    if (!unit && !old) add([b[0] - 80, b[3] - 5, b[2] + 80, b[3] + 135], UNIT);
    if (!sure || price % 100 === 0 || votes < 3) add([b[0] - 80, b[1] - 45, b[2] + 60, b[3] + 45], PRICE);
    if (!old && !isRed(b)) { add([b[0] - 60, b[1] - 45, b[2] + 40, b[3] + 75], PRICE); add([b[0] - 200, b[1] - 230, b[2] + 200, b[3] + 90], PRICE); }
  }
  for (const { b } of read.units) { const x = (b[0] + b[2]) / 2; add([x - 130, b[1] - 190, x + 130, b[1] + 4], PRICE); }
  return out;
}

const KEYS = ['way', 'lang', 'page', 'left', 'top', 'w', 'h', 'scale', 'pad', 'green'];
export const fileOf = (piece) => KEYS.map((k) => (k === 'green' ? Number(piece[k]) : piece[k])).join('_');
export function pieceOf(file) {
  const v = file.replace(/\.\w+$/, '').split('_');
  return Object.fromEntries(KEYS.map((k, i) => [k, k === 'way' || k === 'lang' ? v[i] : k === 'green' ? v[i] === '1' : Number(v[i])]));
}

/**
 * What the reader saw in one piece → lines of words at their place on the page. The reader
 * straightens a slightly turned picture first and gives the boxes of the straight one, so they
 * are turned back around the middle of the piece: without it one line came out twice.
 */
export function onPage(piece, { angle, lines }) {
  const { way, lang, left, top, w, h, scale, pad } = piece;
  const a = ((angle ?? 0) * Math.PI) / 180; const cos = Math.cos(a); const sin = Math.sin(a);
  const cx = (w * scale) / 2 + pad; const cy = (h * scale) / 2 + pad;
  return lines.map((line) => [line].flat().map(({ t, b }) => {
    const x = (b[0] + b[2]) / 2 - cx; const y = (b[1] + b[3]) / 2 - cy;
    const X = (x * cos - y * sin + cx - pad) / scale + left; const Y = (x * sin + y * cos + cy - pad) / scale + top;
    const half = (b[2] - b[0]) / 2 / scale; const up = (b[3] - b[1]) / 2 / scale;
    return { t, b: [X - half, Y - up, X + half, Y + up] };
  })).filter((words) => words.length).map((words) => ({ way, lang, words }));
}

const ORDER = ['full', 'tiles', 'small', 'large', 'green', 'shift', 'english', 'near'];
/** All readings of a page in one fixed order, so that the same pictures give the same answer. */
export const inOrder = (pieces) => [...pieces].sort((a, b) => ORDER.indexOf(a.piece.way) - ORDER.indexOf(b.piece.way) || a.piece.lang.localeCompare(b.piece.lang) || fileOf(a.piece).localeCompare(fileOf(b.piece))).flatMap(({ piece, read }) => onPage(piece, read));
