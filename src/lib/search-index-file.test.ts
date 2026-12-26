import { describe, expect, it, vi } from 'vitest';
import { openIndex, readIndexRows, sealIndex, type IndexRow } from './search-index-file';

const row = (i: number, more: Partial<IndexRow> = {}): IndexRow => ({
  id: `0000000${i % 10}-aaaa-4bbb-8ccc-${String(i).padStart(12, '0')}`, name: `φετα δωδωνη ποπ ${i}00γρ`, brand: 'δωδωνη',
  updated: 1_766_400_000_000 + i, img: i % 2 === 0, sm: 'ab', chains: ['ab', 'lidl'], barcode: `520100000000${i % 10}`, ...more,
});
const ROWS = [row(1), row(2, { sm: null, chains: [], barcode: '', brand: '' }), row(3, { sm: 'kritikos', chains: ['sklavenitis'] }), row(4, { name: '7up «zero» 1,5l', chains: ['lidl', 'ab'] })];

describe('search index file', () => {
  it('comes back exactly as it went in', () => {
    expect(openIndex(sealIndex(ROWS, 'secret', 123), 'secret')).toEqual({ at: 123, rows: ROWS });
  });

  it('a line break inside a name does not shift the products after it', () => {
    const { rows } = openIndex(sealIndex([row(1, { name: 'γαλα\n1lt' }), row(2)], 'secret'), 'secret');
    expect(rows.map((r) => r.name)).toEqual(['γαλα 1lt', row(2).name]);
  });

  it('says nothing without the secret, and a damaged file is refused', () => {
    const file = sealIndex(ROWS, 'secret');
    expect(() => openIndex(file, 'another')).toThrow();
    const damaged = Buffer.from(file);
    damaged[damaged.length - 5] ^= 1;
    expect(() => openIndex(damaged, 'secret')).toThrow();
    expect(() => openIndex(file.subarray(0, file.length / 2), 'secret')).toThrow();
    expect(() => openIndex(Buffer.from('<html>'), 'secret')).toThrow();
  });

  it('reads the products as the search expects them', async () => {
    const db = { $queryRawUnsafe: vi.fn(async () => [{ id: 'x', name: 'γαλα', brand: '', updated_at: new Date(5), img: true, supermarket: null, barcode: null, chains: null }]) };
    expect(await readIndexRows(db as never)).toEqual([{ id: 'x', name: 'γαλα', brand: '', updated: 5, img: true, sm: null, chains: [], barcode: '' }]);
  });

  it('mends a word typed in two alphabets', async () => {
    const row = { id: 'x', name: 'mπυρα νεα', brand: 'νutella', mixed_name: 'Mπύρα Νέα', mixed_brand: 'Νutella', updated_at: new Date(5), img: true, supermarket: null, barcode: null, chains: null };
    const [got] = await readIndexRows({ $queryRawUnsafe: vi.fn(async () => [row]) } as never);
    expect([got.name, got.brand]).toEqual(['μπυρα νεα', 'nutella']);
  });
});
