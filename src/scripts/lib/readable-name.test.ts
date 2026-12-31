import { describe, expect, it } from 'vitest';
import { cutWords, readableName } from './readable-name.mjs';

describe('readableName (persona test r9: Γαλαξίας cuts its names)', () => {
  it.each([
    ['GO ON PR.CRIP ΜΠΑΡ.PENU&CAR.50ΓΡ', 'Go On Μπάρα Πρωτεΐνης Peanut & Caramel 50γρ'],
    ['KNORR ΖΩΜΟΣ ΕΚΧ. ΛΕΥΚΟΥ ΚΡΑΣΙΟΥ 104ΓΡ', 'Knorr Σπιτικός Ζωμός Εκχύλισμα Λευκού Κρασιού 4x26γρ'],
    ['HD ΣΕΤ ΒΑΦ. Νο10.1 ΚΑΤΑΞΑΝΘ ΣΑΝΤΡΕ 60ML', 'Farcom HD Color Βαφή Μαλλιών No.10.1. Κατάξανθο Σαντρέ 60ml'],
  ])('%s → %s', (own, record) => { expect(readableName(own, record)).toBe(record); });

  it.each([
    ['its name is whole', 'ΓΑΛΑ ΔΕΛΤΑ 1LT', 'Δέλτα Γάλα Φρέσκο 1lt'],
    ['a size «ΓΡ.» is no cut word', 'ΜΕΛΙΣΣΑ ΣΠΑΓΓΕΤΙ 500ΓΡ.', 'Μέλισσα Σπαγγέτι 500γρ'],
    ['another size', 'ΜΕΛΙΣΣΑ ΧΡ.ΕΠΙΛΟΓΗ ΠΕΝΝΕΣ 500ΓΡ', 'Μέλισσα Χρυσή Επιλογή Πέννες 1kg'],
    ['the size would be lost', 'ΜΕΛΙΣΣΑ ΧΡ.ΕΠΙΛΟΓΗ ΠΕΝΝΕΣ 500ΓΡ', 'Μέλισσα Χρυσή Επιλογή Πέννες'],
    ['the record is cut too', 'GO ON PR.CRIP 50ΓΡ', 'Go On Πρωτ. Μπάρα 50γρ'],
    ['the record is all capitals', 'LOREAL MEN EXP.CARBON 400ML', 'LOREAL MEN EXPERT CARBON 400ML'],
    ['the gift would be lost', 'ΑΠΟΣΤΟΛΑΚΗ ΤΣΙΠΟΥΡΟ Χ.ΓΛ.40% 0,7L.+ΔΩΡΟ ΠΟΤΗΡΙ', 'Αποστολάκη Τσίπουρο χωρίς Γλυκάνισο, 700 ml'],
    ['another shade', 'EXCELLENCE No 7.77 ΣΟΚΟΛ. ΦΩΤΕΙΝΟ 48ML', "L'oreal Paris Excellence Βαφή Μαλλιών No7.7 Καστανό Μελί 48ml"],
    ['other scents', 'AROMA B.MILK BIO OLIVE.OIL,BALSAM, CALENDULA 300ML', 'AROMA Γαλάκτωμα Σώματος Bio Honey Yogurt 300ml'],
    ['no record', 'GO ON PR.CRIP 50ΓΡ', null],
  ])('keeps the store\'s own: %s', (_why, own, record) => { expect(readableName(own, record)).toBe(own); });

  it('counts cut words, not units', () => {
    expect(cutWords('SEPTONA KIDS ΣΑΜΠ.& ΑΦΡ.ΑΓΟΡΙΑ 750ML')).toBe(2);
    expect(cutWords('ΖΥΜΑΡΙΚΑ 500ΓΡ. 2 ΤΕΜ.')).toBe(0);
  });
});
