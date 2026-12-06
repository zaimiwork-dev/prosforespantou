import { describe, expect, it } from 'vitest';
import { folderChains, parseWoltImage } from './wolt-image-codes';

const M = 'https://imageproxy.wolt.com/menu/menu-images/639b03123b75ae8b6fdeff22/687264a4-cf64-11f0-af73-064f913c0e1b_3864121_15201360528568_5201360528561.png';

describe('parseWoltImage', () => {
  it('reads the store item code and the barcode', () => {
    expect(parseWoltImage(M)).toEqual({ folder: '639b03123b75ae8b6fdeff22', code: '3864121', barcodes: ['5201360528561'] });
  });
  it('turns a leading-zero GTIN-14 into the GTIN-13 and keeps an 8-digit code', () => {
    const u = 'https://x/menu-images/6320336304cc96e875faae34/11111111-2222-3333-4444-555555555555_7723926_05205461232334_17009218.jpg';
    expect(parseWoltImage(u)?.barcodes).toEqual(['5205461232334', '17009218']);
  });
  it('keeps several products under one code apart (caller decides)', () => {
    const u = 'https://x/menu-images/639b03123b75ae8b6fdeff22/11111111-2222-3333-4444-555555555555_3024163_5201314075233_5201314083276.png';
    expect(parseWoltImage(u)?.barcodes).toHaveLength(2);
  });
  it('ignores bare object-id pictures and other links', () => {
    expect(parseWoltImage('https://x/menu-images/639b03123b75ae8b6fdeff22/68b57053d46898f073f66f90.png')).toBeNull();
    expect(parseWoltImage('https://www.sklavenitis.gr/media/1234_5201360528561.jpg')).toBeNull();
    expect(parseWoltImage(null)).toBeNull();
  });
});

describe('folderChains', () => {
  it('gives a folder to the store that holds its codes, else nobody', () => {
    const parsed = ['1', '2', '3', '4', '5', '6'].map((c) => ({ folder: 'f1', code: c, barcodes: ['x'] }))
      .concat(['1', '2', '3', '4', '5', '6'].map((c) => ({ folder: 'f2', code: c + '0', barcodes: ['x'] })));
    const codes = new Map([['masoutis', new Set(['1', '2', '3', '4', '5', '6'])], ['ab', new Set(['10', '20'])]]);
    const got = folderChains(parsed, codes);
    expect(got.get('f1')).toBe('masoutis');
    expect(got.has('f2')).toBe(false);
  });
});
