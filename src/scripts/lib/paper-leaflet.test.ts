import { describe, expect, it } from 'vitest';
import { athensDay, daysToTimes, leafletPage, leafletSettings, leafletsOf, readKey, troublesIn, withoutPrices } from './paper-leaflet.mjs';

const row = (id: string, from: string, to: string, type = 'Φυλλάδιο') => ({ PromoID: 1, Descr: ` Φυλλάδιο ${id} `, FileName: `https://online.pubhtml5.com/efyf/${id}/`, FromDate: from, ToDate: to, PromoType: type });

describe('the leaflets the store has', () => {
  it('leaves out magazines and what is over, not what begins later', () => {
    const rows = [row('old', '10/11/2026', '09/12/2026'), row('now', '10/12/2026', '31/12/2026'), row('next', '02/01/2027', '20/01/2027'), row('mag', '01/12/2026', '31/12/2026', 'Περιοδικό')];
    expect(leafletsOf(rows, '2026-12-31')).toEqual([
      { id: 'now', title: 'Φυλλάδιο now', url: 'https://online.pubhtml5.com/efyf/now/', from: '2026-12-10', to: '2026-12-31' },
      { id: 'next', title: 'Φυλλάδιο next', url: 'https://online.pubhtml5.com/efyf/next/', from: '2027-01-02', to: '2027-01-20' },
    ]);
  });
  it('takes no address but the one it knows, and no list that is none', () => {
    expect(leafletsOf([{ ...row('x', '10/12/2026', '31/12/2026'), FileName: 'https://example.com/efyf/x/' }], '2026-12-31')).toEqual([]);
    expect(() => leafletsOf({ error: 'no' }, '2026-12-31')).toThrow('no list of leaflets');
  });
  it('knows its pages, their pictures and where the result is kept', () => {
    const [l] = leafletsOf([row('now', '10/12/2026', '31/12/2026')], '2026-12-31');
    expect(leafletPage(l, 7)).toBe('https://online.pubhtml5.com/efyf/now/files/large/7.jpg');
    expect(leafletSettings('var x = {"pageCount":88,"a":1}')).toEqual({ pages: 88 });
    expect(leafletSettings('nothing')).toEqual({ pages: 0 });
    expect(readKey(l)).toMatch(/^masoutis\/paper\/now-v\d+\.json$/);
  });
  it('counts days in Athens', () => {
    expect(daysToTimes('2026-12-10', '2026-12-31')).toEqual({ validFrom: new Date('2026-12-09T22:00:00Z'), validUntil: new Date('2026-12-31T21:59:59Z') });
    expect(athensDay(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
  });
});

const item = { price: 198, proof: true, old: null, english: true, text: 'Πατάτες', unsure: [] as string[] };
const page = (n: number, over: object = {}, orphans = 0) => ({ page: 1, words: 900, amounts: 90, orphans, items: Array.from({ length: n }, () => ({ ...item, ...over })) });

describe('can a reading be trusted?', () => {
  it('yes, when its numbers hold together', () => { expect(troublesIn({ pages: [page(40)] })).toEqual([]); });
  it('no, when prices do not fit their price per kilo, or the two readers differ', () => {
    expect(troublesIn({ pages: [page(40), page(5, { proof: false })] })).toEqual([expect.stringContaining('do not fit')]);
    expect(troublesIn({ pages: [page(40), page(5, { english: false })] })).toEqual([expect.stringContaining('readers differ')]);
    expect(troublesIn({ pages: [page(40, {}, 5)] })).toEqual([expect.stringContaining('stand under no price')]);
    expect(troublesIn({ pages: [page(40), page(20, { unsure: ['ισκΙνες'] })] })).toEqual([expect.stringContaining('names are certain')]);
    expect(troublesIn({ pages: [page(40, { english: null })] })).toEqual([expect.stringContaining('second reader saw only 0')]);
  });
  it('a wine list without prices is clean, a page nobody could read is not', () => {
    const list = { pages: [{ ...page(0), words: 1500, amounts: 0 }, { ...page(0), words: 200, amounts: 1 }] };
    expect(withoutPrices(list)).toBe(true);
    expect(troublesIn(list)).toEqual([]);
    expect(troublesIn({ pages: [{ ...page(0), words: 3, amounts: 0 }] })).not.toEqual([]);
    expect(troublesIn({ pages: [{ ...page(0), words: 900, amounts: 60 }] })).not.toEqual([]); // prices are there, none was understood
  });
});
