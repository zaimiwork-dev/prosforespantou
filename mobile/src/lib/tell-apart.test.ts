import { describe, expect, it } from 'vitest';
import { cardName, nameThatTells, sizeLine, tellApart, withoutNappyNo } from './tell-apart';

const names = (...list: string[]) => list.map((name, i) => ({ id: String(i), name }));
// A card that holds so many letters, for tests that do not care about pixels.
const room = (letters: number) => (t: string) => t.length <= letters;

describe('tellApart: where a name parts from one that begins the same', () => {
  it('gives the place of the word that differs', () => {
    const at = tellApart(names('GMUNDNER MILCH Γάλα Υψηλής Παστερίωσης Πλήρες', 'GMUNDNER MILCH Γάλα Υψηλής Παστερίωσης Ελαφρύ', 'Δέλτα Γάλα Πλήρες'));
    expect(at.get('0')).toEqual([5]);
    expect(at.get('1')).toEqual([5]);
    expect(at.has('2')).toBe(false);
  });
  it('the same name twice, or only another size, is nothing to tell apart', () => {
    expect(tellApart(names('Lacta Σοκολάτα Γάλακτος', 'LACTA Σοκολατα Γάλακτος')).size).toBe(0);
    expect(tellApart(names('Skip Απορρυπαντικό Ρούχων 30μεζ', 'Skip Απορρυπαντικό Ρούχων 60μεζ')).size).toBe(0);
  });
  it('another spelling of a word is the same word', () => {
    expect(tellApart(names('Dove Αποσμητικό Σώματος Σπρέι Original', 'Dove Αποσμητικό Σώματος Σπρέυ Fruity')).get('0')).toEqual([4]);
  });
  it('so is one with a Latin letter in it', () => {
    expect(tellApart(names('Νουνού Family Αγελαδινό Γάλα Πλήρες', 'Νουνού Family Aγελαδινό Γάλα Ελαφρύ')).get('0')).toEqual([4]);
  });
  it('a card far down the list does not rename what was read', () => {
    const far = [...names('Άλφα Βήτα Γάλα Ένα'), ...Array.from({ length: 40 }, (_, i) => ({ id: `x${i}`, name: `Μάρκα${i} κάτι άλλο` })), { id: 'z', name: 'Άλφα Βήτα Γάλα Δύο' }];
    expect(tellApart(far).size).toBe(0);
    expect(tellApart(far, Infinity).size).toBe(2);
  });
});

describe('nameThatTells: only words that say the kind give way', () => {
  it('keeps the name when the word is seen', () => {
    expect(nameThatTells('Lacta Σοκολάτα Γάλακτος Biscoff', [3], room(60))).toBe('Lacta Σοκολάτα Γάλακτος Biscoff');
  });
  it('the nearest to the word go first, and no more than it takes', () => {
    expect(nameThatTells("L'OREAL Κρέμα Προσώπου Ημέρας Age Perfect", [3], room(22))).toBe("L'OREAL Κρέμα Ημέρας Age Perfect");
    expect(nameThatTells('Dixan Απορρυπαντικό Πλυντηρίου Ρούχων Φρεσκάδα Ωκεανού', [4], room(32))).toBe('Dixan Απορρυπαντικό Φρεσκάδα Ωκεανού');
  });
  it('«Υψηλής Παστερίωσης» goes whole', () => {
    expect(nameThatTells('GMUNDNER MILCH Γάλα Υψηλής Παστερίωσης Πλήρες', [5], room(28))).toBe('GMUNDNER MILCH Γάλα Πλήρες');
  });
  it('never a taste, a form or what it is without', () => {
    // «Μήλο» is in the juice: without it the card would name another one.
    expect(nameThatTells('Όλυμπος Φρέσκος Χυμός Μήλο Πορτοκάλι Καρότο', [4], room(32))).toBe('Όλυμπος Φρέσκος Μήλο Πορτοκάλι Καρότο');
    expect(nameThatTells('Nutri Valley Granola Μαύρη Σοκολάτα Φουντούκι', [5], room(25))).toBeNull();
    expect(nameThatTells('Jacobs Καφές Φίλτρου με γεύση Φουντούκι', [5], room(33))).toBe('Jacobs Φίλτρου με γεύση Φουντούκι');
    expect(nameThatTells('Johnson’s Γαλάκτωμα Σώματος Γιαούρτι Καρύδα', [4], room(25))).toBeNull();
    expect(nameThatTells('Όλυμπος Γιαούρτι Χωρίς Λακτόζη Στραγγιστό 2%', [5], room(28))).toBeNull();
    expect(nameThatTells('Νουνού Συμπυκνωμένο Γάλα Ελαφρύ', [3], room(28))).toBe('Νουνού Συμπυκνωμένο Ελαφρύ');
  });
  it('the maker’s line, with a «…», only in what is not eaten', () => {
    expect(nameThatTells('Colgate Οδοντόκρεμα Total Active Prevention Fresh Mint', [5], room(28), true)).toBe('Colgate Total Active … Fresh Mint');
    expect(nameThatTells('My Gusto Dolcetto Salted Caramel Vegan', [5], room(20), true)).toBeNull();
  });
});

describe('cardName', () => {
  const card = { width: 88, base: 14, min: 12, lines: 3 };
  it('a name with no double stays as it is, unless it does not fit', () => {
    expect(cardName('GMUNDNER MILCH Πλήρες Γάλα', undefined, card).text).toBe('GMUNDNER MILCH Πλήρες Γάλα');
    expect(cardName('GMUNDNER MILCH Υψηλής Παστερίωσης Πλήρες', undefined, card).text).toBe('GMUNDNER MILCH Πλήρες');
  });
  it('shows the word that differs in three lines', () => {
    expect(cardName('GMUNDNER MILCH Υψηλής Παστερίωσης Πλήρες', [4], card)).toEqual({ text: 'GMUNDNER MILCH Πλήρες', size: 14 });
  });
  it('of two cartons, whole and light: the phrase goes, not the word that matters', () => {
    const [a, b] = ['Νουνού Family Γάλα Υψηλής Παστερίωσης Πλήρες 3,6%', 'Νουνού Family Γάλα Υψηλής Παστερίωσης Ελαφρύ 1,5%'];
    const wide = { width: 134, base: 19, min: 15, lines: 3 };
    expect(cardName(a, [3, 5], wide).text).toBe('Νουνού Family Γάλα Πλήρες 3,6%');
    expect(cardName(b, [3, 5], wide).text).toBe('Νουνού Family Γάλα Ελαφρύ 1,5%');
  });
  it('a name too long for its card goes without the words that say nothing', () => {
    const wide = { width: 149, base: 17, min: 13.6, lines: 3 };
    const shown = (name: string) => cardName(name, undefined, wide).text;
    expect(shown('SOUPLINE Μαλακτικό Ρούχων Συμπυκνωμένο Μανόλια & Λεβάντα')).toBe('SOUPLINE Μαλακτικό Μανόλια & Λεβάντα');
    expect(shown('Skip Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Spring Fresh')).toBe('Skip Υγρό Ρούχων Spring Fresh');
    expect(shown('Finish Quantum All In 1 Ταμπλέτες Πλυντηρίου Πιάτων Λεμόνι')).toBe('Finish Quantum All In 1 Ταμπλέτες Πιάτων Λεμόνι');
    // What fits stays whole, and so does what the word tells: a gel for the dishwasher is not for the sink.
    expect(shown('Skip Απορρυπαντικό Ρούχων Υγρό')).toBe('Skip Απορρυπαντικό Ρούχων Υγρό');
    expect(shown('Somat Excellence Απορρυπαντικό Πλυντηρίου Πιάτων Gel Lemon')).toContain('Πλυντηρίου Πιάτων');
    expect(shown('Όλυμπος Μεγαλώνω Γάλα Κατσικίσιο Χωρίς Λακτόζη')).toContain('Κατσικίσιο');
  });
  it('writes it a little smaller when that is enough, never under the least', () => {
    const r = cardName('Δέλτα Καθημερινά Φρέσκο Πλήρες', [3], card);
    expect(r.size).toBeGreaterThanOrEqual(12);
    expect(r.size).toBeLessThanOrEqual(14);
  });
});

describe('sizeLine: a nappy’s number is never cut', () => {
  it('puts it before the pieces', () => {
    expect(sizeLine('PAMPERS Πάνες Μωρού Premium Care Νο4 68 Τεμάχια', '68τεμ.')).toBe('Νο4, 68τεμ.');
    expect(sizeLine('BABYLINO Sensitive Πάνες Cotton Soft Νο5+ Junior Plus 12-17kg 42τεμ', '42τεμ.')).toBe('Νο5+, 42τεμ.');
    expect(sizeLine('Babylino Πάνες Sensitive Swimpants No 5-6 14+kg 14τεμ', '14τεμ.')).toBe('Νο5-6, 14τεμ.');
    expect(sizeLine('Babylino Πάνες Monthly Pack Cotton Soft Pants Maxi N4 7-13kg 132τεμ', '132τεμ.')).toBe('Νο4, 132τεμ.');
    expect(sizeLine('Pampers Premium Care Πάνες Μέγεθος 1 (2kg - 5kg), 50 Πάνες', null)).toBe('Νο1');
  });
  it('and takes it out of the name, where it was said twice', () => {
    expect(withoutNappyNo('PAMPERS Πάνες Μωρού Premium Care Νο4')).toBe('PAMPERS Πάνες Μωρού Premium Care');
    expect(withoutNappyNo('Babylino Πάνες Sensitive Maxi N.4 7-13kg')).toBe('Babylino Πάνες Sensitive Maxi 7-13kg');
    expect(withoutNappyNo('Barilla Μακαρόνια No5')).toBe('Barilla Μακαρόνια No5');
  });
  it('touches nothing else', () => {
    expect(sizeLine('Barilla Μακαρόνια No5 500g', '500g')).toBe('500g');
    expect(sizeLine('Pampers Πάνες Splashers Carry Pack 4-5 (11τεμ)', '11τεμ.')).toBe('11τεμ.');
    expect(sizeLine('Γάλα', null)).toBe('');
  });
});
