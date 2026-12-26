import { describe, expect, it } from 'vitest';
import { cutPhoto, picturesOf } from './ab-leaflet-photos.mjs';
import { openPdf } from './pdf-page.mjs';

// A page of 200 × 300 points: a red box with a price in it, and a blue picture
// inside a group that is moved by (100, 0), as design programs do.
function smallPdf(): Buffer {
  const draw = '0.929 0.110 0.141 rg 20 200 80 40 re f BT /F1 20 Tf 1 1 1 rg 30 210 Td (16,69) Tj ET q /G1 Do Q';
  const group = 'q 50 0 0 40 20 100 cm /I1 Do Q';
  const pixels = '0000ff'.repeat(4); // 2 × 2, blue
  const stream = (dict: string, body: string) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /XObject << /G1 6 0 R >> >> >>',
    stream('', draw),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 200 300] /Matrix [1 0 0 1 100 0] /Resources << /XObject << /I1 7 0 R >> >>', group),
    stream('/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode', `${pixels}>`),
  ];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const offset = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return offset; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

// Four pages saved «for fast web view»: the list of pages first, their words after it.
function webPdf(): Buffer {
  const pages = [1, 2, 3, 4];
  const words = pages.map((no) => `BT /F1 20 Tf 30 210 Td (page ${no}) Tj ET`);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((no) => `${3 + no} 0 R`).join(' ')}] /Count 4 >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    ...pages.map((no) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents ${7 + no} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`),
    ...words.map((w) => `<< /Length ${w.length} >>\nstream\n${w}\nendstream`),
  ];
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { if (i === 7) out += trailer; const offset = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return offset; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}${trailer}startxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

describe('openPdf', () => {
  it('gives the words, the boxes and the pictures with their places, y from the top', async () => {
    const pdf = await openPdf(smallPdf());
    try {
      expect(pdf.pageCount).toBe(1);
      const page = pdf.readPage(1);
      expect([page.width, page.height]).toEqual([200, 300]);
      expect(page.runs).toHaveLength(1);
      expect(page.runs[0]).toMatchObject({ text: '16,69', color: '255,255,255' });
      expect(page.runs[0].font).toMatch(/Helvetica-Bold/);
      expect(page.shapes).toEqual([{ box: [20, 60, 100, 100], color: '237,28,36', segments: expect.any(Number) }]);
      const [x0, y0, x1, y1] = page.runs[0].box;
      expect(x0 > 20 && x1 < 100 && y0 > 60 && y1 < 100).toBe(true); // the price stands on the box
      expect(page.images).toEqual([{ box: [120, 160, 170, 200] }]); // moved with its group
    } finally { pdf.close(); }
  });

  it('draws one picture alone: no price, no box', async () => {
    const pdf = await openPdf(smallPdf());
    try {
      const { data, width, height } = pdf.drawPictures(1, [0], [0, 0, 200, 300], 1);
      const at = (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
      expect([width, height]).toEqual([200, 300]);
      expect(at(145, 180)[2]).toBeGreaterThan(200);
      expect(at(145, 180)[0]).toBeLessThan(60);
      expect(at(25, 65)).toEqual([255, 255, 255]); // where the red box was
      expect(pdf.readPage(1).shapes).toHaveLength(1); // the page itself is as before
    } finally { pdf.close(); }
  });

  it('cuts a photo on white, whole', async () => {
    const pdf = await openPdf(smallPdf());
    try {
      const { default: sharp } = await import('sharp');
      const { width, height, format } = await sharp(await cutPhoto(pdf, pdf.readPage(1), [0])).metadata();
      expect(format).toBe('jpeg');
      expect([width, height]).toEqual([290, 240]); // 50 × 40 points at 5 pixels, and 20 of white around
    } finally { pdf.close(); }
  });

  it('says so when a file is no PDF', async () => {
    await expect(openPdf(Buffer.from('<html>Access denied</html>'))).rejects.toThrow('does not open as a PDF');
  });

  it('says so when the end of the file did not arrive, instead of showing empty pages', async () => {
    const whole = webPdf();
    const pdf = await openPdf(whole);
    expect([1, 2, 3, 4].map((no) => pdf.readPage(no).runs[0]?.text)).toEqual(['page 1', 'page 2', 'page 3', 'page 4']);
    pdf.close();
    // Without its end PDFium opens it with four pages, the last one without a word.
    await expect(openPdf(whole.subarray(0, whole.indexOf('11 0 obj')))).rejects.toThrow('cut off');
  });
});

describe('picturesOf: whose photo is it?', () => {
  const card = [0, 0, 200, 200];
  const image = (...box: number[]) => ({ box });
  const offer = (x: number) => ({ nameBox: [x, 10, x + 60, 40], priceBox: [x, 150, x + 60, 190] });

  it('gives one offer all the pictures of its card, without the flag and the background', () => {
    const images = [image(-20, -20, 400, 400), image(20, 50, 80, 140), image(90, 50, 150, 140), image(5, 5, 26, 26)];
    expect(picturesOf(images, card, [offer(20)])).toEqual([[1, 2]]);
  });
  it('gives two offers one picture each, the nearest', () => {
    expect(picturesOf([image(110, 50, 170, 140), image(20, 50, 80, 140)], card, [offer(20), offer(110)])).toEqual([[1], [0]]);
  });
  it('gives nobody a photo when it is not clear whose it is', () => {
    expect(picturesOf([image(20, 50, 80, 140)], card, [offer(20), offer(110)])).toEqual([null, null]);
    expect(picturesOf([], card, [offer(20)])).toEqual([null]);
  });
});
