// Everything a PDF page holds, with its place on the page: the words, the shapes
// and the photos. PDFium (the reader inside Chrome) opens the file; there is no
// AI and no picture recognition here, so the same file always reads the same.
//
// Works for a leaflet that came out of a design program (ΑΒ, Discount Markt since
// 2026-12-22): its prices and names are real text. A leaflet whose pages are
// photographs (My Market) has no words inside; `runs` is then empty and the
// caller must say so instead of guessing.
//
// Coordinates are points, x to the right and y DOWNWARDS from the top left
// corner. A box is [x0, y0, x1, y1].
import crypto from 'node:crypto';

const TEXT = 1;
const PATH = 2;
const IMAGE = 3;
const FORM = 5;

const round = (v) => Math.round(v * 10) / 10;
const IDENTITY = [1, 0, 0, 1, 0, 0];
// A point of an object inside a form (a group with its own coordinates) → the page.
const multiply = (m, n) => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const corners = (m, [l, b, r, t]) => [[l, b], [l, t], [r, b], [r, t]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);

// A PDF ends with «startxref», the way to its table of contents. PDFium also opens a
// file cut off on its way here: when the list of pages stands at its beginning (saved
// «for fast web view»), every page is there and the last ones are empty. That would
// pass for a leaflet with fewer offers, and the missing ones would be ended.
const isCutOff = (buffer) => buffer.subarray(0, 1024).includes('%PDF-') && !buffer.subarray(-4096).includes('startxref');

/**
 * Opens a PDF. Always `close()` it.
 *
 * `readPage(no)` (counted from 1) → { no, width, height, runs, shapes, images }
 *   runs:   { text, box, color: 'r,g,b', font, z }   letters drawn in one go, usually one printed line;
 *           z: what is painted later has a larger one and covers the rest
 *   shapes: { box, color, segments }              filled areas (a card, a price box); color null when not one plain colour
 *   images: { box }
 * `drawPage(no, width)` → { data (RGBA), width, height }, the page as the eye sees it.
 * `drawPictures(no, which, box, scale)` → the same for a part of the page with
 *   nothing on it but these pictures (their numbers in `images`), on white: a
 *   product's photo without the price and the words printed over it. `which` null:
 *   everything on that part; `paper`: another colour under it.
 * `pictureFiles(no)` → for each of `images` { mark, pixels: [w, h] } of the picture
 *   itself: the same star on five pages has one mark.
 */
export async function openPdf(buffer) {
  if (isCutOff(buffer)) throw new Error('this PDF is cut off, its end is missing');
  const { PDFiumLibrary } = await import('@hyzyla/pdfium');
  const library = await PDFiumLibrary.init();
  const m = library.module;
  const file = m._malloc(buffer.length);
  m.HEAPU8.set(buffer, file);
  const doc = m._FPDF_LoadMemDocument(file, buffer.length, 0);
  if (!doc) {
    m._free(file);
    library.destroy();
    throw new Error('this file does not open as a PDF');
  }
  const tmp = m._malloc(64);
  const f32 = (k) => m.HEAPF32[(tmp >> 2) + k];
  const f64 = (k) => m.HEAPF64[(tmp >> 3) + k];
  const u32 = (k) => m.HEAPU32[(tmp >> 2) + k];
  const i32 = (k) => m.HEAP32[(tmp >> 2) + k];

  function fontName(textPage, i) {
    const size = m._FPDFText_GetFontInfo(textPage, i, 0, 0, 0);
    if (!size) return '';
    const p = m._malloc(size);
    m._FPDFText_GetFontInfo(textPage, i, p, size, 0);
    const name = Buffer.from(m.HEAPU8.subarray(p, p + size - 1)).toString('utf8');
    m._free(p);
    return name.replace(/^[A-Z]{6}\+/, ''); // «YRQQWH+PFReminderPro-Bold»: the tag changes with every file
  }

  function readRuns(page, height) {
    const textPage = m._FPDFText_LoadPage(page);
    const painted = new Map();
    everyObject(page, (object) => painted.set(object, painted.size));
    const runs = [];
    let run = null;
    const count = m._FPDFText_CountChars(textPage);
    for (let i = 0; i < count; i++) {
      // Spaces and line ends PDFium adds itself are not on the page.
      if (m._FPDFText_IsGenerated(textPage, i) === 1) { run = null; continue; }
      const letter = String.fromCodePoint(m._FPDFText_GetUnicode(textPage, i) || 32);
      const owner = m._FPDFText_GetTextObject(textPage, i);
      if (!run || run.owner !== owner) {
        m._FPDFText_GetFillColor(textPage, i, tmp, tmp + 4, tmp + 8, tmp + 12);
        run = { owner, z: painted.get(owner) ?? -1, text: '', box: [Infinity, Infinity, -Infinity, -Infinity], color: [u32(0), u32(1), u32(2)].join(','), font: fontName(textPage, i) };
        runs.push(run);
      }
      run.text += letter;
      if (!letter.trim()) continue;
      m._FPDFText_GetCharBox(textPage, i, tmp, tmp + 8, tmp + 16, tmp + 24);
      const [x0, x1, y1, y0] = [f64(0), f64(1), height - f64(2), height - f64(3)];
      run.box = [Math.min(run.box[0], x0), Math.min(run.box[1], y0), Math.max(run.box[2], x1), Math.max(run.box[3], y1)];
    }
    m._FPDFText_ClosePage(textPage);
    return runs.filter((r) => r.text.trim()).map(({ text, box, color, font, z }) => ({ text: text.replace(/\s+/g, ' ').trim(), box: box.map(round), color, font, z }));
  }

  // Every object of a page in the order it is painted, also those inside groups;
  // `matrix` takes a group's own coordinates to the page.
  function everyObject(page, visit) {
    const walk = (count, get, matrix) => {
      for (let i = 0; i < count; i++) {
        const object = get(i);
        const kind = m._FPDFPageObj_GetType(object);
        if (kind !== FORM) { visit(object, kind, matrix); continue; }
        const own = m._FPDFPageObj_GetMatrix(object, tmp) ? [f32(0), f32(1), f32(2), f32(3), f32(4), f32(5)] : IDENTITY;
        walk(m._FPDFFormObj_CountObjects(object), (k) => m._FPDFFormObj_GetObject(object, k), multiply(own, matrix));
      }
    };
    walk(m._FPDFPage_CountObjects(page), (k) => m._FPDFPage_GetObject(page, k), IDENTITY);
  }

  function readObjects(page, height) {
    const shapes = [];
    const images = [];
    everyObject(page, (object, kind, matrix) => {
      if (kind !== PATH && kind !== IMAGE) return;
      const bounds = m._FPDFPageObj_GetBounds(object, tmp, tmp + 4, tmp + 8, tmp + 12) ? [f32(0), f32(1), f32(2), f32(3)] : [0, 0, 0, 0];
      const pts = corners(matrix, bounds);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => height - p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(round);
      if (kind === IMAGE) { images.push({ box }); return; }
      m._FPDFPath_GetDrawMode(object, tmp, tmp + 4);
      if (i32(0) === 0) return; // an outline only: nothing is filled
      const plain = m._FPDFPageObj_GetFillColor(object, tmp, tmp + 4, tmp + 8, tmp + 12);
      shapes.push({ box, color: plain ? [u32(0), u32(1), u32(2)].join(',') : null, segments: m._FPDFPath_CountSegments(object) });
    });
    return { shapes, images };
  }

  // A part of the page (`box`) as pixels, `scale` of them to a point.
  function draw(page, width, height, box, scale, paper = 0xffffffff) {
    const w = Math.round((box[2] - box[0]) * scale);
    const h = Math.round((box[3] - box[1]) * scale);
    const size = w * h * 4;
    const ptr = m._malloc(size);
    const bitmap = m._FPDFBitmap_CreateEx(w, h, 4 /* BGRA */, ptr, w * 4);
    try {
      m._FPDFBitmap_FillRect(bitmap, 0, 0, w, h, paper);
      m._FPDF_RenderPageBitmap(bitmap, page, Math.round(-box[0] * scale), Math.round(-box[1] * scale), Math.round(width * scale), Math.round(height * scale), 0, 0x01 | 0x10); // annotations; RGBA order
      return { data: Buffer.from(m.HEAPU8.slice(ptr, ptr + size)), width: w, height: h };
    } finally {
      m._FPDFBitmap_Destroy(bitmap);
      m._free(ptr);
    }
  }

  function onPage(no, work) {
    const page = m._FPDF_LoadPage(doc, no - 1);
    if (!page) throw new Error(`page ${no} does not open`);
    try {
      return work(page, m._FPDF_GetPageWidthF(page), m._FPDF_GetPageHeightF(page));
    } finally {
      m._FPDF_ClosePage(page);
    }
  }

  return {
    pageCount: m._FPDF_GetPageCount(doc),
    readPage: (no) => onPage(no, (page, width, height) => ({ no, width: round(width), height: round(height), runs: readRuns(page, height), ...readObjects(page, height) })),
    drawPage: (no, drawWidth) => onPage(no, (page, width, height) => draw(page, width, height, [0, 0, width, height], drawWidth / width)),
    drawPictures: (no, which, box, scale, paper) => onPage(no, (page, width, height) => {
      let picture = 0;
      if (which) everyObject(page, (object, kind) => m._FPDFPageObj_SetIsActive(object, kind === IMAGE && which.includes(picture++) ? 1 : 0));
      return draw(page, width, height, box, scale, paper);
    }),
    pictureFiles: (no) => onPage(no, (page) => {
      const files = [];
      everyObject(page, (object, kind) => {
        if (kind !== IMAGE) return;
        const size = m._FPDFImageObj_GetImageDataRaw(object, 0, 0);
        const bytes = m._malloc(size);
        m._FPDFImageObj_GetImageDataRaw(object, bytes, size);
        const mark = crypto.createHash('sha1').update(m.HEAPU8.subarray(bytes, bytes + size)).digest('hex').slice(0, 16);
        m._free(bytes);
        files.push({ mark, pixels: m._FPDFImageObj_GetImagePixelSize(object, tmp, tmp + 4) ? [u32(0), u32(1)] : [0, 0] });
      });
      return files;
    }),
    close() {
      m._free(tmp);
      m._FPDF_CloseDocument(doc);
      m._free(file);
      library.destroy();
    },
  };
}
