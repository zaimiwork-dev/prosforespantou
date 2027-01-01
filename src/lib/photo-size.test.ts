import { describe, expect, it } from 'vitest';
import { smallKey, smallPhoto } from './photo-size';

describe('photo-size', () => {
  it('the small copy sits beside, always webp', () => {
    expect(smallKey('ab/3af38a066bfaa6687503.jpg')).toBe('s400/ab/3af38a066bfaa6687503.webp');
    expect(smallKey('wolt/1d4bf1.JPEG')).toBe('s400/wolt/1d4bf1.webp');
    expect(smallPhoto('https://images.prosforespantou.gr/lidl/ed22.png')).toBe('https://images.prosforespantou.gr/s400/lidl/ed22.webp');
  });
  it('never a small copy of a small copy, nor of a data file', () => {
    expect(smallKey('s400/ab/3af38a.webp')).toBeNull();
    expect(smallKey('search/index.json')).toBeNull();
    expect(smallKey('index.bin')).toBeNull();
  });
  it('photos of other servers stay as they are', () => {
    for (const u of ['https://www.market-in.gr/Images/Products/1.jpg', 'https://images.prosforespantou.gr.evil.example/ab/1.jpg', '', null, undefined]) expect(smallPhoto(u)).toBeNull();
  });
});
