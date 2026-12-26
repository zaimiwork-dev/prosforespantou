import { describe, expect, it } from 'vitest';
import { oneAlphabet } from './one-alphabet';
import { normalizeSearchText } from './search-rank';

const latin = (s: string) => /^[\x20-\x7e]*$/.test(s);
const greek = (s: string) => !/[A-Za-z]/.test(s);

describe('oneAlphabet', () => {
  it('a Greek word with Latin letters becomes Greek', () => {
    for (const w of ['Mπύρα', 'Yγρό', 'Mε', 'Aπό', 'Xωρίς', 'Kάψουλες', 'Ρυζoγκοφρέτες', 'Σκύλωv', 'Σxοινί', 'κοκtέιλ', 'ΧΑΡΤINO', 'KAΠΑΚΙ', 'ZEΛΕ', 'Kρι', 'KΡΙ', 'ΝΩMA'])
      expect(greek(oneAlphabet(w)), w).toBe(true);
    expect(oneAlphabet('Mπύρα')).toBe('Μπύρα');
    expect(oneAlphabet('Σκύλωv')).toBe('Σκύλων');
  });

  it('a Latin word with Greek letters becomes Latin', () => {
    for (const w of ['Νutella', 'Τoblerone', 'Μaybelline', 'Βio', 'ΒΙC', 'Τhe', 'Μy', 'Ιt', 'Οn', 'ΗΕRΕFΟRD', '1LΤ', '300ΜL', '5Κg'])
      expect(latin(oneAlphabet(w)), w).toBe(true);
    expect(oneAlphabet('Νutella Πραλίνα')).toBe('Nutella Πραλίνα');
  });

  it('capitals that could be either follow the rest of the name', () => {
    expect(greek(oneAlphabet('IATΡ. ΜΑΣΚΑ ΠΡΟΣΤΑΣΙΑΣ'))).toBe(true);
    expect(greek(oneAlphabet('ΠΕΤΣΕΤΑΚΙΑ ΔΑΝΤΕΛΕΝΙΑ 10ΤEM'))).toBe(true);
    expect(latin(oneAlphabet('ΝΑPPY BIRTHDAY'))).toBe(true);
  });

  it('leaves everything else alone', () => {
    for (const s of ['Nescafe Κλασικός 100γρ', 'Μάσκα 20Δx18 εκ', 'ProteinΚαραμέλα', 'Μμμmilk', 'Coca-Cola 6x330ml', '', 'Schär Ψωμί'])
      expect(oneAlphabet(s)).toBe(s);
    expect(oneAlphabet('Nescafe Kλασικός')).toBe('Nescafe Κλασικός');
  });
});

describe('search text of such names', () => {
  it('reads as it is typed', () => {
    expect(normalizeSearchText('ΦΙΞ Άνευ Mπύρα Λεμόνι')).toBe('φιξ ανευ μπυρα λεμονι');
    expect(normalizeSearchText('Νutella')).toBe('nutella');
    expect(normalizeSearchText('COROΛA Λάδι')).toBe('corola λαδι');
    expect(normalizeSearchText('PeneloΠe')).toBe('penelope');
  });

  it('keeps names that hold two words of two alphabets', () => {
    expect(normalizeSearchText('Μμμmilk')).toBe('μμμmilk');
    expect(normalizeSearchText('ProteinΚαραμέλα')).toBe('proteinκαραμελα');
  });
});
