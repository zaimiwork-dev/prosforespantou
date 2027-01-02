import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openOffers, printOf } from '../../lib/offer-file';
import { saveOfferFiles } from './offer-files.mjs';

/** The database: each offer with its mark. */
let offers: { id: string; supermarket: string; mark: string }[];
let files: Map<string, Buffer>;
let added: string[][];
const marksOf = (store: string) => offers.filter((o) => o.supermarket === store).map((o) => o.mark);
const ask = async (sql: string, stores?: string[], known?: string[]) => {
  if (/AS print/.test(sql)) return [...new Set(offers.map((o) => o.supermarket))].map((store) => ({ store, print: printOf(marksOf(store)) }));
  const here = offers.filter((o) => stores!.includes(o.supermarket));
  if (/SELECT k\.mark/.test(sql)) return known!.filter((mark) => !here.some((o) => o.mark === mark)).map((mark) => ({ mark }));
  const rows = here.filter((o) => !known!.includes(o.mark));
  added.push(rows.map((o) => o.id));
  return rows;
};
const db = { $queryRawUnsafe: vi.fn(ask), $transaction: vi.fn(async (work: (t: unknown) => unknown, how: object) => (void how, work({ $queryRawUnsafe: ask }))) };
const storage = {
  download: async (path: string) => { const bytes = files.get(path); if (!bytes) throw new Error('R2 get HTTP 404'); return { bytes }; },
  upload: vi.fn(async (path: string, bytes: Buffer) => { files.set(path, bytes); }),
};
const save = () => saveOfferFiles({ db, storage, secret: 'key' });
const inFile = (store: string) => openOffers(store, printOf(marksOf(store)), files.get(`offers/v1/${store}.bin`)!, 'key')?.map((o) => o.id);

beforeEach(() => {
  offers = [{ id: 'a1', supermarket: 'ab', mark: '11' }, { id: 'a2', supermarket: 'ab', mark: '-12' }, { id: 'l1', supermarket: 'lidl', mark: '21' }];
  files = new Map();
  added = [];
  vi.clearAllMocks();
});

describe('saveOfferFiles', () => {
  it('writes every store once; after that it reads only the offers that changed', async () => {
    expect(await save()).toEqual({ written: ['ab', 'lidl'], read: 3 });
    expect(await save()).toEqual({ written: [], read: 0 });
    offers = [{ ...offers[0], mark: '99' }, offers[2], { id: 'a3', supermarket: 'ab', mark: '13' }]; // one changed, one ended, one new
    expect(await save()).toEqual({ written: ['ab'], read: 2 });
    expect(added).toEqual([['a1', 'a2', 'l1'], ['a1', 'a3']]);
    expect(inFile('ab')).toEqual(['a1', 'a3']);
    expect(inFile('lidl')).toEqual(['l1']);
  });

  it('takes the print and the offers of one and the same moment', async () => {
    await save();
    expect(db.$transaction.mock.calls[0][1]).toMatchObject({ isolationLevel: 'RepeatableRead' });
  });

  it('does not write a file that does not add up to what the database has', async () => {
    await save();
    offers[0].mark = '99';
    const wrong = vi.fn(async (sql: string, ...more: [string[], string[]]) => (/SELECT k\.mark/.test(sql) ? [] : ask(sql, ...more)));
    db.$transaction.mockImplementationOnce(async (work) => work({ $queryRawUnsafe: wrong }));
    const before = files.get('offers/v1/ab.bin');
    await expect(save()).rejects.toThrow('do not add up');
    expect(files.get('offers/v1/ab.bin')).toBe(before);
  });

  it('replaces a damaged file, and leaves a store without a proper name to the database', async () => {
    await save();
    files.set('offers/v1/ab.bin', Buffer.from('<html>'));
    offers.push({ id: 'x', supermarket: '', mark: '1' });
    expect(await save()).toEqual({ written: ['ab'], read: 2 });
    expect(files.size).toBe(2);
  });

  it('a storage that refuses is an error for the caller to tell', async () => {
    storage.upload.mockRejectedValueOnce(new Error('R2 upload HTTP 500'));
    await expect(save()).rejects.toThrow('HTTP 500');
  });
});
