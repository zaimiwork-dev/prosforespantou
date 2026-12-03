import { describe, expect, it } from 'vitest';
import { isSizeText, stickerText } from './sticker';
import { netQuantity, unitPrice } from './pack-info';

describe('sticker vs pack size (persona test round 2, 2026-12-03)', () => {
  it('a pack size is never a promo badge', () => {
    for (const t of ['650 g', 'Το κιλό', '4 x 85 g', '1 L', 'Κάθε συσκ. 100 g', '162 G (9 ΤΕΜ.)']) {
      expect(isSizeText(t)).toBe(true);
      expect(stickerText(t)).toBeNull();
    }
  });
  it('real stickers stay', () => {
    for (const t of ['SUPER ΤΙΜΗ', '1+1', '-25%', '2+1 ΔΩΡΟ']) expect(stickerText(t)).toBe(t);
    expect(stickerText('a'.repeat(25))).toBeNull();
  });
  it('«1KG+250G ΔΩΡΟ» is 1,25 kg', () => {
    expect(netQuantity('ΝΩΜΑ Ρύζι Καρολίνα 1KG+250G ΔΩΡΟ')).toEqual({ qty: 1250, per: 'κιλό' });
    expect(unitPrice('ΝΩΜΑ Ρύζι Καρολίνα 1KG+250G ΔΩΡΟ', 1.45)).toEqual({ per: 'κιλό', value: 1.16 });
  });
});
