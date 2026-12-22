import { describe, expect, it } from 'vitest';
import { isBarcode } from './barcode';

describe('isBarcode', () => {
  it('the number of a barcode, typed with or without spaces', () => {
    for (const q of ['5201054017432', '5 201054 017432', '40084107', ' 012345678905 ']) expect(isBarcode(q), q).toBe(true);
    for (const q of ['γάλα', '7up', '2026', '123456789', 'nan 1 800', '']) expect(isBarcode(q), q).toBe(false);
  });
});
