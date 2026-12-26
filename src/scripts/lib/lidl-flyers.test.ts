import { describe, expect, it } from 'vitest';
import { download, flyerIds, weekly } from './lidl-flyers.mjs';

describe('flyerIds', () => {
  it('finds each leaflet the list links to, once', () => {
    const html = `<a href="https://www.lidl-hellas.gr/l/el/fyladia/23-12-lidl-food-nonfood/ar/0">1</a>
      <a href="/l/el/fyladia/23-12-lidl-food-nonfood/ar/0">2</a><a href="/l/el/fyladia/-2564a4/ar/0">3</a><a href="/c/fylladio-lidl/s10020481">4</a>`;
    expect(flyerIds(html)).toEqual(['23-12-lidl-food-nonfood', '-2564a4']);
    expect(flyerIds('<html></html>')).toEqual([]);
  });
});

describe('weekly', () => {
  const flyer = { offerStartDate: '2026-12-23', offerEndDate: '2026-12-31', pdfUrl: 'https://assets.leaflets.schwarz/x.pdf', pages: [{ zoom: 'https://imgproxy.leaflets.schwarz/1.jpg' }, {}] };

  it('holds from the first minute of its first day to the last second of its last one, in Greece', () => {
    const l = weekly(flyer)!;
    expect(l.from.toISOString()).toBe('2026-12-22T22:00:00.000Z');
    expect(l.until.toISOString()).toBe('2026-12-31T21:59:59.000Z');
    expect(l.pdf).toBe(flyer.pdfUrl);
    expect(l.pictures).toEqual(['https://imgproxy.leaflets.schwarz/1.jpg', null]);
    expect(weekly({ ...flyer, offerStartDate: '2026-07-02', offerEndDate: '2026-07-08' })!.from.toISOString()).toBe('2026-07-01T21:00:00.000Z');
  });

  it('is nothing for a book of the season, one without days, and one without a file', () => {
    expect(weekly({ ...flyer, offerStartDate: '2026-11-16', offerEndDate: '2027-01-01' })).toBeNull();
    expect(weekly({ ...flyer, offerStartDate: '2022-01-14', offerEndDate: '2030-05-22' })).toBeNull();
    expect(weekly({ ...flyer, offerEndDate: null })).toBeNull();
    expect(weekly({ ...flyer, offerEndDate: '2026-12-20' })).toBeNull();
    expect(weekly({ ...flyer, pdfUrl: null })).toBeNull();
    expect(weekly(undefined)).toBeNull();
  });
});

describe('download', () => {
  it('takes files only from Lidl', async () => {
    await expect(download('https://example.com/leaflet.pdf')).rejects.toThrow('not a file of Lidl');
    await expect(download('http://assets.leaflets.schwarz/x.pdf')).rejects.toThrow('not a file of Lidl');
  });
});
