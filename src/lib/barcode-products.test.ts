import { describe, expect, it } from 'vitest';
import { productIdByBarcode, productIdsByBarcode } from './barcode-products.ts';

// The database as the query sees it: the rows whose barcode was asked for, as text.
const db = (rows: Record<string, string>) => {
  const asked: string[][] = [];
  return {
    asked,
    $queryRawUnsafe: async (_query: string, ...values: unknown[]) => {
      const list = values[0] as string[];
      asked.push(list);
      return Object.entries(rows).filter(([barcode]) => list.includes(barcode)).map(([barcode, id]) => ({ barcode, id }));
    },
  };
};

describe('barcode → Product', () => {
  it('finds a record whatever zeros the store wrote before the number', async () => {
    const d = db({ '54492387': 'cola', '0070177050610': 'tea' });
    expect([...await productIdsByBarcode(d, ['0000054492387', '070177050610', '5201193216390'])]).toEqual([['0000054492387', 'cola'], ['070177050610', 'tea']]);
    expect(await productIdByBarcode(d, '00070177050610')).toBe('tea');
  });

  it('prefers the spelling it was asked for when two records carry the number', async () => {
    const d = db({ '54492387': 'short', '0000054492387': 'long' });
    expect(await productIdByBarcode(d, '54492387')).toBe('short');
    expect(await productIdByBarcode(d, '0000054492387')).toBe('long');
  });

  it('keeps private codes apart: 37 pairs differ only by the zeros', async () => {
    const d = db({ '21011337': 'cheese' });
    expect(await productIdByBarcode(d, '0000021011337')).toBeNull();
    expect(await productIdByBarcode(d, '21011337')).toBe('cheese');
  });

  it('asks nothing for nothing', async () => {
    const d = db({});
    expect((await productIdsByBarcode(d, [null, undefined, ''])).size).toBe(0);
    expect(d.asked).toEqual([]);
  });
});
