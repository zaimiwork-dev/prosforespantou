import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { parseHeaderDates, unitPriceCheck, multiBuy, displayName, itemCode, prepareOffers, validBox, checkPageCount, renderPages } from './discountmarkt-leaflet.mjs';

// A PDF with `n` pages, each drawing a red square in its lower half: vector
// content, no JPEG inside (like the print version uploaded on 12-22).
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

describe('renderPages', () => {
  it('draws whole pages, also when the PDF holds no page image', async () => {
    const pages = await renderPages(pdfWithPages(5));
    expect(pages).toHaveLength(5);
    const meta = await sharp(pages[0]).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.abs((meta.width ?? 0) - 1090)).toBeLessThanOrEqual(1);
    const pixel = async (x: number, y: number) =>
      [...(await sharp(pages[0]).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())];
    const [r, g, b] = await pixel(545, 1090); // inside the square: red, not blue
    expect(r).toBeGreaterThan(220);
    expect(Math.max(g, b)).toBeLessThan(40);
    expect(Math.min(...(await pixel(545, 200)))).toBeGreaterThan(240); // the page is white
  });

  it('refuses a page count no weekly leaflet has (561 on 12-22)', async () => {
    expect(checkPageCount(24)).toBe(24);
    expect(() => checkPageCount(561)).toThrow(/561 pages/);
    await expect(renderPages(pdfWithPages(1))).rejects.toThrow(/1 pages/);
  });
});

describe('validBox — a reader\'s photo box', () => {
  it('keeps a sane box and rejects slivers, out-of-page and malformed ones', () => {
    expect(validBox([0.05, 0.1, 0.3, 0.32])).toEqual([0.05, 0.1, 0.3, 0.32]);
    expect(validBox([0.05, 0.1, 0.07, 0.32])).toBeNull();
    expect(validBox([0.05, 0.1, 1.3, 0.32])).toBeNull();
    expect(validBox(null)).toBeNull();
    expect(validBox([0.1, 0.2, 0.3])).toBeNull();
  });
});

const kg = (size: string | null, price: number, perUnit: number, extra = {}) =>
  unitPriceCheck({ size, price, perUnit, perUnitOf: 'κιλό', priceFor: 'item', ...extra });

describe('parseHeaderDates', () => {
  it('reads the printed Greek day range', () => {
    expect(parseHeaderDates('ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11', new Date('2026-11-25'))).toEqual({
      validFrom: '2026-11-22T22:00:00.000Z',
      validUntil: '2026-11-28T21:59:59.000Z',
    });
  });
  it('rolls a range over the new year', () => {
    expect(parseHeaderDates('ΑΠΟ 28/12 ΕΩΣ 03/01', new Date('2026-12-27'))?.validUntil).toBe('2027-01-03T21:59:59.000Z');
  });
  it('returns null without dates', () => {
    expect(parseHeaderDates('ΦΟΥΡΝΟΣ')).toBeNull();
  });
});

describe('unitPriceCheck — the leaflet checks its own prices', () => {
  it('confirms right readings in the leaflet\'s many size forms', () => {
    expect(kg('280γρ', 0.79, 2.82)).toBe('ok');
    expect(kg('50γρ 2τεμ', 2.15, 21.5)).toBe('ok'); // 2 × 50 g
    expect(kg('10τεμ 400γρ', 2.25, 5.63)).toBe('ok'); // 400 g in all
    expect(kg('350γρ', 1.25, 6.58, { variants: 'στραγγιστό βάρος 190γρ' })).toBe('ok'); // drained weight
    expect(unitPriceCheck({ size: '330ml', price: 6.36, perUnit: 2.41, perUnitOf: 'λίτρο', note: '6+2 Δώρο' })).toBe('ok');
    expect(unitPriceCheck({ size: null, variants: 'night 16τεμ / long 18τεμ / normal 20τεμ', price: 2.29, perUnit: 0.11, perUnitOf: 'τεμάχιο' })).toBe('ok');
    expect(unitPriceCheck({ size: 'ρολό 1,5m', price: 1.59, perUnit: 1.06, perUnitOf: 'μέτρο' })).toBe('ok');
  });
  it('catches a misread price', () => {
    expect(kg('280γρ', 0.97, 2.82)).toBe('mismatch');
  });
  it('does not judge what it cannot check', () => {
    expect(unitPriceCheck({ size: '78μεζ', price: 4.35, perUnit: 0.06, perUnitOf: 'μεζούρα' })).toBe('unchecked');
    expect(unitPriceCheck({ size: '78μεζ 1638ml', price: 4.35, perUnit: 0.06, perUnitOf: null })).toBe('unchecked');
    expect(unitPriceCheck({ size: null, price: 3.89, perUnit: null, priceFor: 'portion' })).toBe('unchecked');
  });
});

describe('names and codes', () => {
  it('puts brand, variants, size and the multi-buy in the card name', () => {
    expect(displayName({ name: 'BISCOMANIA soft cake', variants: 'πορτοκάλι / βύσσινο', size: '125γρ' })).toBe('BISCOMANIA soft cake πορτοκάλι / βύσσινο 125γρ');
    expect(displayName({ name: 'MYTHOS μπύρα', size: '330ml', note: '6+2 Δώρο' })).toBe('MYTHOS μπύρα 330ml 6+2 Δώρο');
    expect(displayName({ name: 'Παστίτσιο', priceFor: 'portion' })).toBe('Παστίτσιο (η μερίδα)');
  });
  it('reads multi-buys, not oil grades or fractions', () => {
    expect(multiBuy('2+1 Δώρο, τιμή ΤΟ ΤΕΜ.')).toEqual({ pay: 2, get: 3 });
    expect(multiBuy('15W-40')).toBeNull();
  });
  it('gives the same product the same code whatever the case or accents', () => {
    expect(itemCode({ name: 'ΔΕΡΜΙΣΗΣ κουραμπιέδες', size: '320γρ' })).toBe(itemCode({ name: 'δερμισης ΚΟΥΡΑΜΠΙΕΔΕΣ', size: '320 γρ' }));
  });
});

describe('prepareOffers', () => {
  it('drops misreads and unconfirmed doubts, merges duplicates, keeps confirmed doubts', () => {
    const { offers, dropped } = prepareOffers([
      { page: 15, name: 'VIAKAL κατά των αλάτων', size: '500ml', price: 2.99, perUnit: 5.98, perUnitOf: 'λίτρο', sure: true },
      { page: 15, name: 'VIAKAL κατά των αλάτων', size: '500ml', price: 2.99, sure: true },
      { page: 3, name: 'Μπαγκέτα', size: '280γρ', price: 0.97, perUnit: 2.82, perUnitOf: 'κιλό', sure: true },
      { page: 17, name: 'Καλαμπόκι', size: '340γρ', price: 0.79, perUnit: 2.32, perUnitOf: 'κιλό', sure: false },
      { page: 1, name: 'Χαρτί υγείας', size: null, price: 5.99, sure: false },
    ]);
    expect(offers.map((o: { name: string }) => o.name)).toEqual(['VIAKAL κατά των αλάτων 500ml', 'Καλαμπόκι 340γρ']);
    expect(dropped).toHaveLength(2);
  });
});
