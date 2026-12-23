import { describe, expect, it } from 'vitest';
import { keyOf, oneAlphabet, saysMaker, wordsOf } from './dm-words.mjs';

const same = (a: string, b: string) => keyOf(wordsOf(a)) === keyOf(wordsOf(b));

describe('oneAlphabet', () => {
  it('gives a word the alphabet its other letters have', () => {
    expect(oneAlphabet('ΑΛΛΑΤΙΝH')).toBe('ΑΛΛΑΤΙΝΗ'); // a Latin H
    expect(oneAlphabet('Koυλούρι')).toBe('Κουλούρι');
    expect(oneAlphabet('ΤΗΕ FAMOUS GROUSE')).toBe('THE FAMOUS GROUSE'); // Greek ΤΗΕ
    expect(oneAlphabet('ΦΕΤΑ OCEANA')).toBe('ΦΕΤΑ OCEANA');
  });
});

describe('the words of a name', () => {
  it('are the same whatever the order, the accents, the capitals or the alphabet', () => {
    expect(same('ΔΕΡΜΙΣΗΣ κουραμπιέδες 320γρ', 'Κουραμπιέδες Δερμισης 320γρ')).toBe(true);
    expect(same('OLYMP ελιές 400γρ', 'ΟLΥΜΡ ελιές 400γρ')).toBe(true);
    expect(same('μπύρα 330ml', 'μπύρα 500ml')).toBe(false);
  });
  it('count packs and gifts one way', () => {
    expect(same('τόνος 160γρ 2τεμ', 'τόνος 2x160γρ')).toBe(true);
    expect(same('FIX μπύρα 3+1 Δώρο 4x500ml', 'FIX μπύρα 500ml')).toBe(true);
    expect(same('Μήλα (το κιλό)', 'Μήλα')).toBe(true);
    expect(same('παγωτό 2 λίτρα', 'ΠΑΓΩΤΟ 2lt')).toBe(true);
    expect(same('αλεύρι 1kg', 'αλεύρι 1κιλ.')).toBe(true);
    expect(same('χαρτί 8 ρολά', 'χαρτί 8 φύλλα')).toBe(false);
  });
  it('tell whether a text names the maker', () => {
    expect(saysMaker("McVitie's Tartlets", 'McVITIES')).toBe(true);
    expect(saysMaker('Ήβη Σόδα 330ml', 'ΗΒΗ')).toBe(true);
    expect(saysMaker('Evergreen Δαμάσκηνα', 'ΚΑΡΠΟΙ ΖΩΗΣ')).toBe(false);
    expect(saysMaker('Δαμάσκηνα', null)).toBe(false);
  });
});
