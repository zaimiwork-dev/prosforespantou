import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { checkPageCount, cropPhoto, readingKey, renderPages, validBox } from './dm-leaflet-backup.mjs';

// A PDF with `n` pages, each drawing a red square in its lower half: no picture inside.
function pdfWithPages(n: number): Buffer {
  const draw = '1 0 0 rg 50 50 100 100 re f';
  const kids = Array.from({ length: n }, (_, i) => `${4 + i} 0 R`).join(' ');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`,
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    ...Array.from({ length: n }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 3 0 R >>'),
  ];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const offset = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return offset; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

describe('the pages for a reader', () => {
  it('are drawn whole, also when the file holds no picture', async () => {
    const pages = await renderPages(pdfWithPages(5));
    expect(pages).toHaveLength(5);
    const meta = await sharp(pages[0]).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.abs((meta.width ?? 0) - 1090)).toBeLessThanOrEqual(1);
    const pixel = async (x: number, y: number) => [...(await sharp(pages[0]).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())];
    const [r, g, b] = await pixel(545, 1090); // inside the square: red, not blue
    expect(r).toBeGreaterThan(220);
    expect(Math.max(g, b)).toBeLessThan(40);
    expect(Math.min(...(await pixel(545, 200)))).toBeGreaterThan(240); // the page is white
  });

  it('are not sent when their number is one no leaflet has (561 on 12-22)', async () => {
    expect(checkPageCount(24)).toBe(24);
    expect(() => checkPageCount(561)).toThrow(/561 pages/);
    await expect(renderPages(pdfWithPages(1))).rejects.toThrow(/1 pages/);
  });
});

describe("a reader's photo box", () => {
  it('is kept when it is sane, and not when it is a sliver, off the page or malformed', () => {
    expect(validBox([0.05, 0.1, 0.3, 0.32])).toEqual([0.05, 0.1, 0.3, 0.32]);
    expect([[0.05, 0.1, 0.07, 0.32], [0.05, 0.1, 1.3, 0.32], null, [0.1, 0.2, 0.3], ['a', 0, 1, 1]].map(validBox)).toEqual([null, null, null, null, null]);
  });
  it('is cut out of the page', async () => {
    const page = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#00ff00' } }).jpeg().toBuffer();
    const { width, height } = await sharp(await cropPhoto(page, [0.25, 0, 0.75, 0.5])).metadata();
    expect([width, height]).toEqual([100, 50]);
  });
});

it('keeps a reading under the print of its file', () => {
  expect(readingKey(Buffer.from('a'))).toBe('discountmarkt.reading.86f7e437faa5a7fce15d1ddcb9eaeaea377667b8');
  expect(readingKey(Buffer.from('b'))).not.toBe(readingKey(Buffer.from('a')));
});
