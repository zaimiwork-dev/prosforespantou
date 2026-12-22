import { describe, expect, it } from 'vitest';
import { isSizeText, splitNote, stickerText } from './sticker';
import { netQuantity, unitPrice } from './pack-info';

describe('sticker vs pack size (persona test round 2, 2026-12-03)', () => {
  it('a pack size is never a promo badge', () => {
    for (const t of ['650 g', 'Το κιλό', '4 x 85 g', '1 L', 'Κάθε συσκ. 100 g', '162 G (9 ΤΕΜ.)']) {
      expect(isSizeText(t)).toBe(true);
      expect(stickerText(t)).toBeNull();
    }
  });
  it('what the price is for is never a badge either (53 Lidl offers, 2026-12-22)', () => {
    for (const t of ['Κάθε συσκευασία', 'Η συσκευασία', 'Το τεμάχιο', 'Ανά τεμ.', 'Το λίτρο', 'Συσκ. 3 Κg', 'Συσκ. ~1,2kg']) expect(stickerText(t), t).toBeNull();
  });
  it('a sticker and a unit together: each to its own place', () => {
    expect(splitNote('SUPER ΤΙΜΗ · Το κιλό')).toEqual({ sticker: 'SUPER ΤΙΜΗ', unit: 'Το κιλό' });
    expect(stickerText('1+1 Δώρο · Το κιλό')).toBe('1+1 Δώρο');
    expect(splitNote('Λευκό · Κόκκινο')).toEqual({ sticker: 'Λευκό · Κόκκινο', unit: null });
    expect(splitNote('Το κιλό')).toEqual({ sticker: null, unit: 'Το κιλό' });
    expect(splitNote('  ')).toEqual({ sticker: null, unit: null });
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
