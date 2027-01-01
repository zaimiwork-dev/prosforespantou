import { describe, expect, it, vi } from 'vitest';
import { isPhoto, largePhotos } from './marketin-photos.mjs';

const SITE = 'https://www.market-in.gr/Images/Products';
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), url: `/p/${i}`, imageUrl: `${SITE}/Thumbs/${i}.jpg` }));
const prisma = (offers: { chainItemcode: string; imageUrl: string }[]) => ({ discount: { findMany: async () => offers } });
type Options = Parameters<typeof largePhotos>[2];

describe('largePhotos', () => {
  it('takes an earlier offer\'s photo, reads the page for the rest, keeps the thumbnail when that fails', async () => {
    const list = items(4);
    const read = vi.fn(async (url: string) => { if (url === '/p/2') throw new Error('HTTP 500'); return url === '/p/3' ? null : `${SITE}/big${url.at(-1)}_1.jpg`; });
    const out = await largePhotos(prisma([{ chainItemcode: '0', imageUrl: `${SITE}/00_1.jpg` }, { chainItemcode: '1', imageUrl: `${SITE}/Thumbs/1.jpg` }]), list, { read, pause: 0 } as Options);
    expect(list.map((it) => it.imageUrl)).toEqual([`${SITE}/00_1.jpg`, `${SITE}/big1_1.jpg`, `${SITE}/Thumbs/2.jpg`, `${SITE}/Thumbs/3.jpg`]);
    expect(out).toEqual({ reused: 1, read: 2, failed: 1, left: 0 });
  });

  it('our own copy on the earlier offer stands, and no page is read for it', async () => {
    const ours = 'https://images.prosforespantou.gr/marketin/3af38a066bfaa6687503.jpg';
    const list = items(1);
    const read = vi.fn(async () => `${SITE}/big_1.jpg`);
    await largePhotos(prisma([{ chainItemcode: '0', imageUrl: ours }]), list, { read, pause: 0 } as Options);
    expect([list[0].imageUrl, read.mock.calls.length]).toEqual([ours, 0]);
  });

  it('copies the photo, never the thumbnail nor what is ours already', () => {
    expect([`${SITE}/12_1.jpg`, `${SITE}/Thumbs/12_1.jpg`, 'https://images.prosforespantou.gr/marketin/3af3.jpg', null].map(isPhoto)).toEqual([true, false, false, false]);
  });

  it('reads so many pages a night, other ones each night', async () => {
    const night = async (day: string) => {
      const read = vi.fn(async (_url: string) => null);
      expect(await largePhotos(prisma([]), items(50), { read, pause: 0, maxPages: 10, day } as Options)).toEqual({ reused: 0, read: 10, failed: 0, left: 40 });
      return read.mock.calls.map(([url]) => url).join();
    };
    expect(await night('2026-12-24')).toBe(await night('2026-12-24'));
    expect(await night('2026-12-25')).not.toBe(await night('2026-12-24'));
  });
});
