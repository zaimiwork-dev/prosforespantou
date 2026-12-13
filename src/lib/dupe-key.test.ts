import { describe, expect, it } from 'vitest';
import { canonicalGtin, isStoreWeightCode, normalizeName, strictKey } from './dupe-key';

describe('canonicalGtin', () => {
  it('treats zero-padded and short forms as one code', () => {
    expect(canonicalGtin('0000087157857')).toBe(canonicalGtin('87157857'));
    expect(canonicalGtin('0000080177616')).toBe(canonicalGtin('80177616'));
  });
  it('treats the GTIN-14 form as its EAN-13', () => {
    expect(canonicalGtin('35201415207695')).toBe(canonicalGtin('5201415207694'));
  });
  it('keeps different products apart', () => {
    expect(canonicalGtin('5201415207694')).not.toBe(canonicalGtin('5201415207717'));
    expect(canonicalGtin('5202353004819')).not.toBe(canonicalGtin('5202353004826'));
  });
  it('ignores store weight codes, blanks and junk', () => {
    expect(isStoreWeightCode('2969207000000')).toBe(true);
    expect(canonicalGtin('2969207000000')).toBeNull();
    expect(canonicalGtin('2106812000000')).toBeNull();
    expect(isStoreWeightCode('5201415207694')).toBe(false);
    expect(canonicalGtin(null)).toBeNull();
    expect(canonicalGtin('')).toBeNull();
    expect(canonicalGtin('abc')).toBeNull();
    expect(canonicalGtin('0000000000000')).toBeNull();
  });
});

describe('normalizeName', () => {
  it('folds case, accents, final sigma and punctuation', () => {
    expect(normalizeName('Heinz Μαγιονέζα Top-Down 220ml.')).toBe(normalizeName('HEINZ ΜΑΓΙΟΝΕΖΑ TOP DOWN 220ML'));
    expect(normalizeName('Καρότα Εγχώρια')).toBe('καροτα εγχωρια');
  });
});

describe('strictKey', () => {
  const k = (name: string, unitInfo?: string, browseCat = 'dairy') => strictKey({ name, unitInfo, browseCat });
  it('matches the same item written two ways', () => {
    expect(k('Lacta Σοκολάτα Γάλακτος N1166 85γρ.')).toBe(k('LACTA Σοκολάτα Γάλακτος N1166 85γρ'));
    expect(k('Ακτινίδια Εγχώρια', undefined, 'fresh')).toBe(k('ΑΚΤΙΝΙΔΙΑ ΕΓΧΩΡΙΑ', undefined, 'fresh'));
  });
  it('keeps stage numbers apart (Sanilac 1/2/3)', () => {
    const a = k('Sanilac 1 Γάλα Παιδικό 400 g');
    const b = k('Sanilac 2 Γάλα Παιδικό 400 g');
    const c = k('Sanilac 3 Γάλα Παιδικό 400 g');
    expect(new Set([a, b, c]).size).toBe(3);
  });
  it('keeps fat percentages apart (Μεβγάλ 0% vs 2%)', () => {
    expect(k('Μεβγάλ Only Επιδόρπιο Γιαουρτιού 0% Λιπαρά Χωρίς Λακτόζη 3x200γρ.'))
      .not.toBe(k('Μεβγάλ Only Επιδόρπιο Γιαουρτιού 2% Λιπαρά Χωρίς Λακτόζη 3x200γρ'));
  });
  it('keeps different sizes apart', () => {
    expect(k('Νερό Φυσικό Μεταλλικό 6x1.5lt')).not.toBe(k('Νερό Φυσικό Μεταλλικό 12x500ml'));
  });
  it('does not key sizeless items outside produce', () => {
    expect(k('Μπάλα ποδοσφαίρου')).toBeNull();
    expect(k('Μήλα Γκόλντεν', undefined, 'fresh')).not.toBeNull();
  });
  it('falls back to unitInfo for the size', () => {
    expect(k('Dove Αφρόλουτρο', '400ml')).toContain('|400ml');
  });
});
