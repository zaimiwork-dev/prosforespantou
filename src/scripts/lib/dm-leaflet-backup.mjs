// For a leaflet of Discount Markt that is nothing but pictures, as every one was
// until 2026-12-22: no program can read it, so Claude does, once. Here is what
// that needs: the pages as images, the box a reader puts around a photo, and the
// name under which the reading is kept. The steps: scripts/dm-leaflet-backup.mjs.
import crypto from 'node:crypto';
import { openPdf } from './pdf-page.mjs';

/** Where the reading of a leaflet is kept (scraper_state): under the print of its file. */
export const READINGS = 'discountmarkt.reading.';
export const readingKey = (file) => READINGS + crypto.createHash('sha1').update(file).digest('hex');

// A leaflet has 16–32 pages. Anything far outside that means the file is not what
// we think it is: on 2026-12-22 its 561 pieces of pictures went to the readers.
export const PAGE_LIMITS = { min: 4, max: 60 };
export function checkPageCount(n) {
  if (n >= PAGE_LIMITS.min && n <= PAGE_LIMITS.max) return n;
  throw new Error(`the leaflet has ${n} pages (expected ${PAGE_LIMITS.min}–${PAGE_LIMITS.max}): not sent to the readers`);
}

const PAGE_WIDTH = 1090; // what leaflet-reading-rules.md tells the readers
const jpegOf = async ({ data, width, height }, quality) => {
  const { default: sharp } = await import('sharp');
  return sharp(data, { raw: { width, height, channels: 4 } }).flatten({ background: '#ffffff' }).jpeg({ quality }).toBuffer();
};
/** One page as a JPEG, as a reader sees it. */
export const drawnPage = (pdf, no, width = PAGE_WIDTH, quality = 88) => jpegOf(pdf.drawPage(no, width), quality);

/** Every page of the file, drawn. */
export async function renderPages(file) {
  const pdf = await openPdf(file);
  try {
    const pages = [];
    for (let no = 1; no <= checkPageCount(pdf.pageCount); no++) pages.push(await drawnPage(pdf, no));
    return pages;
  } finally {
    pdf.close();
  }
}

/**
 * A reader's box around a photo: [x0, y0, x1, y1] in parts of the page, at least
 * 4 % of it each way (a sliver is a misread, not a photo). Null otherwise.
 */
export function validBox(b) {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const [x0, y0, x1, y1] = b.map(Number);
  if (![x0, y0, x1, y1].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return null;
  if (x1 - x0 < 0.04 || y1 - y0 < 0.04) return null;
  return [x0, y0, x1, y1];
}

/** The photo in that box, cut out of the drawn page, as large as a phone needs it. */
export async function cropPhoto(pageJpeg, [x0, y0, x1, y1]) {
  const { default: sharp } = await import('sharp');
  const meta = await sharp(pageJpeg).metadata();
  const left = Math.floor(x0 * meta.width);
  const top = Math.floor(y0 * meta.height);
  const width = Math.min(meta.width - left, Math.ceil((x1 - x0) * meta.width));
  const height = Math.min(meta.height - top, Math.ceil((y1 - y0) * meta.height));
  return sharp(pageJpeg).extract({ left, top, width, height })
    .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}
