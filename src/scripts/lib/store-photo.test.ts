import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { smallCopy, storePhoto } from './store-photo.mjs';

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 0.5 } } }).png().toBuffer();
afterEach(() => vi.restoreAllMocks());

describe('smallCopy', () => {
  it('400px on the longer side, webp, see-through stays see-through', async () => {
    const m = await sharp((await smallCopy(await photo(600, 1200)))!).metadata();
    expect([m.format, m.width, m.height, m.hasAlpha]).toEqual(['webp', 200, 400, true]);
  });
  it('a smaller photo is not blown up, and no photo gives none', async () => {
    expect((await sharp((await smallCopy(await photo(120, 90)))!).metadata()).width).toBe(120);
    expect(await smallCopy(Buffer.from('<html>blocked</html>'))).toBeNull();
  });
});

describe('storePhoto', () => {
  it('stores both, the photo first', async () => {
    const upload = vi.fn(async () => {});
    await storePhoto({ upload }, 'ab/1.jpg', await photo(800, 800), 'image/png');
    expect(upload.mock.calls.map((c: unknown[]) => [c[0], c[2]])).toEqual([['ab/1.jpg', 'image/png'], ['s400/ab/1.webp', 'image/webp']]);
  });
  it('a small copy that fails does not lose the photo; a photo that fails is told', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bytes = await photo(800, 800);
    await expect(storePhoto({ upload: vi.fn(async (k: string) => { if (k.startsWith('s400/')) throw new Error('HTTP 500'); }) }, 'ab/1.jpg', bytes, 'image/png')).resolves.toBeUndefined();
    await expect(storePhoto({ upload: vi.fn(async () => { throw new Error('HTTP 500'); }) }, 'ab/1.jpg', bytes, 'image/png')).rejects.toThrow('HTTP 500');
  });
});
