import { describe, expect, it } from 'vitest';
import { conditionHelp, isSizeText, isSlogan, isSoldOutOnline, noteLeft, priceCondition, nameWithNote, splitNote, stickerText, withoutSoldOut, withSoldOut } from './sticker';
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
  it('a price only members pay says so (Lidl Plus, 2026-12-24)', () => {
    expect(priceCondition('Με Lidl Plus, έως 3 συσκευασίες · 1 Kg')).toBe('Με Lidl Plus');
    expect(priceCondition('Με Lidl Plus')).toBe('Με Lidl Plus');
    expect(priceCondition('Με ΑΒ Plus · 1+1 Δώρο')).toBe('Με ΑΒ Plus');
    expect(stickerText('Με ΑΒ Plus · 1+1 Δώρο')).toBe('Με ΑΒ Plus · 1+1 Δώρο');
    for (const t of ['1 Kg', 'Με 6€-100 ΑΒ Plus πόντοι', 'Με ΑΒ Plus πόντους', 'Με Lidl Pluses', '', null]) expect(priceCondition(t), String(t)).toBeNull();
    expect(nameWithNote('Ελληνικές πατάτες', 'Με Lidl Plus, έως 7 Kg · Το κιλό')).toBe('Ελληνικές πατάτες (με Lidl Plus)');
    expect(nameWithNote('Ελληνικές πατάτες', 'Το κιλό')).toBe('Ελληνικές πατάτες');
    expect(stickerText('Με Lidl Plus · 1 Kg')).toBe('Με Lidl Plus');
  });
  it('a price of the e-shop alone says so (My Market «WEB ONLY», 2026-12-24)', () => {
    for (const t of ['Μόνο online', 'Μόνο online · 1+1 Δώρο', 'Μόνο online · 4x35gr']) expect(priceCondition(t), t).toBe('Μόνο online');
    for (const t of ['Μόνο 1,99 €', 'ΜΟΝΟ', 'Μόνο onlinecard', 'SUPER ΤΙΜΗ']) expect(priceCondition(t), t).toBeNull();
    expect(stickerText('Μόνο online')).toBe('Μόνο online');
    expect(nameWithNote('Oral-B Pro 2000', 'Μόνο online')).toBe('Oral-B Pro 2000 (μόνο online)');
  });
  it('sold out in the e-shop: said first, and nothing else about the offer is lost (2026-12-31)', () => {
    for (const was of [null, 'Το κιλό', 'SUPER ΤΙΜΗ', '1+1 Δώρο · 4x35gr', 'Με ΑΒ Plus · 1+1 Δώρο']) {
      const now = withSoldOut(was);
      expect(isSoldOutOnline(now), now).toBe(true);
      expect(withSoldOut(now)).toBe(now); // every night the same
      expect(withoutSoldOut(now)).toBe(was);
      expect(splitNote(now)).toEqual(splitNote(was));
      expect(stickerText(now)).toBe(stickerText(was));
    }
    expect(priceCondition(withSoldOut('SUPER ΤΙΜΗ · Το κιλό'))).toBe('Εξαντλημένο online');
    expect(priceCondition(withSoldOut('Με ΑΒ Plus · 1+1 Δώρο'))).toBe('Με ΑΒ Plus, εξαντλημένο online');
    expect(nameWithNote('Μακρής Γραβιέρα', withSoldOut('Το κιλό'))).toBe('Μακρής Γραβιέρα (εξαντλημένο online)');
    for (const t of ['Το κιλό', 'Εξαντλημένο', '', null]) expect(isSoldOutOnline(t), String(t)).toBe(false);
  });
  it('«1KG+250G ΔΩΡΟ» is 1,25 kg', () => {
    expect(netQuantity('ΝΩΜΑ Ρύζι Καρολίνα 1KG+250G ΔΩΡΟ')).toEqual({ qty: 1250, per: 'κιλό' });
    expect(unitPrice('ΝΩΜΑ Ρύζι Καρολίνα 1KG+250G ΔΩΡΟ', 1.45)).toEqual({ per: 'κιλό', value: 1.16 });
  });
});

describe('«Επιλεγμένα καταστήματα» (persona test r9): something to know, not a badge', () => {
  it('goes under the name, with the unit after it', () => {
    expect(stickerText('Επιλεγμένα καταστήματα')).toBeNull();
    expect(priceCondition('Επιλεγμένα καταστήματα')).toBe('Σε επιλεγμένα καταστήματα');
    expect(priceCondition('Επιλεγμένα καταστήματα · Το κιλό')).toBe('Σε επιλεγμένα καταστήματα');
    expect(priceCondition('Εξαντλημένο online · Επιλεγμένα καταστήματα')).toBe('Σε επιλεγμένα καταστήματα, εξαντλημένο online');
  });
  it('is explained on the offer\'s page', () => {
    expect(conditionHelp(null)).toBeNull();
    expect(conditionHelp('Με Lidl Plus')).toBeNull();
    expect(conditionHelp('Σε επιλεγμένα καταστήματα')).toMatch(/^Δεν ισχύει σε όλα τα καταστήματα/);
    expect(conditionHelp('Εξαντλημένο online')).toMatch(/^Στο e-shop έχει τελειώσει/);
    expect(conditionHelp('Μόνο online')).toMatch(/^Ισχύει στο e-shop/);
  });
});

describe('noteLeft: the page says each thing once (owner 2027-01-01)', () => {
  it('nothing for a slogan, the badge itself or a bare condition', () => {
    for (const [note, badge] of [['SUPER ΤΙΜΗ', '−5%'], ['1 + 1 δώρο', '1 + 1 ΔΩΡΟ'], ['-20%', '−20%'], ['Μόνο online', 'ΜΟΝΟ ONLINE'], ['Σε επιλεγμένα καταστήματα', null], ['Με ΑΒ Plus · 1+1 Δώρο', 'ΜΕ ΑΒ PLUS · 1+1 ΔΩΡΟ'], [null, null]] as const) {
      expect(noteLeft(note, badge)).toBeNull();
    }
  });
  it('keeps a limit and a deal the badge does not show', () => {
    expect(noteLeft('Με Lidl Plus, έως 4 Kg', '−30%')).toBe('Έως 4 Kg');
    expect(noteLeft('-20% στα 2', '−10%')).toBe('-20% στα 2');
    expect(noteLeft('2 προϊόντα _ 68 AB Plus πόντοι', null)).toBe('2 προϊόντα: 68 AB Plus πόντοι');
  });
  it('knows the slogan in any letters, and only alone', () => {
    expect(isSlogan('SUPER ΤΙΜΗ')).toBe(true);
    expect(isSlogan('Super τιμή')).toBe(true);
    expect(isSlogan('SUPER ΤΙΜΗ στα 2')).toBe(false);
    expect(isSlogan(null)).toBe(false);
  });
});
