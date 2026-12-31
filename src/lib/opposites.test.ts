import { describe, expect, it } from 'vitest';
import { saysOpposite } from './opposites';
import { areComparableNames, variantConflict } from './offer-similarity';

// Real names from the stores (2026-12-24).
describe('saysOpposite', () => {
  it.each([
    ['bubbles', 'ΖΑΓΟΡΙ Νερό Φυσικό Μεταλλικό Pet 1,5Lt Με Ανθρακικό', 'ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 1.5L'],
    ['bubbles', 'AQUA CARPATICA Ανθρακούχο Νερό 1,5lt', 'AQUA CARPATICA Νερό Φυσικό Μεταλλικό 1.5lt'],
    ['bubbles', 'FANTA Πορτοκαλάδα με Ανθρακικό 1,5lt', 'Fanta Πορτοκαλάδα Χωρίς Ανθρακικό 1,5lt'],
    ['wine', 'Κτήμα Γεροβασιλείου Κρασί Λευκό 750ml.', 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Ερυθρός Οίνος ΠΓΕ 750ml'],
    ['fat', 'ROYAL Γάλα Μακράς Διάρκειας Πλήρες 1lt', 'ROYAL ΓΑΛΑ UHT 1,5% ΕΛΑΦΡΥ 1LT.'],
    ['meat', 'ΤΟΥ ΜΠΑΜΠΑ Γύρος Χοιρινός 330g', 'ΤΟΥ ΜΠΑΜΠΑ Του Μπσμπά Γύρος Κοτόπουλο Κατεψυγμένο 330gr'],
    ['pasta', 'ΜΑΚΒΕΛ λαζάνια 500γρ', 'Μάκβελ Λαζανάκι 500g'],
    ['laundry', 'Ariel Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Alpine 44 Μεζ.', 'Ariel All In 1 Pods Απορρυπαντικό Πλυντηρίου Ρούχων Alpine 44τεμ. 809,60γρ.'],
    ['nappy', "SEPTONA Calm n' Care Πάνες Maxi Nο4 8-13Kg 52τεμ", "Septona Calm N' Care Βρεφικές Πάνες Midi No3 (4-9kg.) 60τεμ."],
  ])('%s: two products', (about, a, b) => {
    expect(saysOpposite(a, b)).toBe(about);
    expect(saysOpposite(b, a)).toBe(about);
    expect(areComparableNames(a, b)).toBe(false);
  });

  it.each([
    // One of the two says nothing about it.
    ['Βίκος Πορτοκαλάδα 330ml', 'ΒΙΚΟΣ Πορτοκαλάδα με Ανθρακικό 330ml'],
    ['Κτήμα Γεροβασιλείου Λευκό 750ml', 'ΓΕΡΟΒΑΣΙΛΕΙΟΥ 0,75LT'],
    // Always sparkling, so some stores do not write it.
    ['Ξυνό Νερό Φιάλη 1lt', 'Ξυνό Νερό Φλώρινας Ανθρακούχο Νερό 1lt.'],
    ['ΣΟΥΡΩΤΗ ΦΙΑΛΗ 750ML', 'Σουρωτή Ανθρακούχο Νερό 750ml.'],
    // Both names carry both words.
    ['Καπνιστή Γαλοπούλα Βραστή 160g', 'Γαλοπούλα Βραστή 160g'],
    // «χωρίς ζάχαρη» and «zero» are the same thing.
    ['Coca-Cola Zero 330ml', 'Coca-Cola Χωρίς Ζάχαρη 330ml'],
  ])('«%s» / «%s»: no contradiction', (a, b) => {
    expect(saysOpposite(a, b, { slips: true })).toBeNull();
  });

  it('fat and cocoa: another percentage is another product, a rounded one is not', () => {
    expect(saysOpposite('ΦΑΓΕ Total Γιαούρτι Στραγγιστό 0% 1kg', 'ΦΑΓΕ TOTAL 5% 1KG')).toBe('percent');
    expect(saysOpposite('ΟΛΥΜΠΟΣ Φρέσκο Γάλα 1,5% 1lt', 'Όλυμπος Γάλα Φρέσκο 3,7% Λιπαρά 1lt')).toBe('percent');
    expect(saysOpposite('ION Σοκολάτα Υγείας 70% κακάο 90g', 'ION Σοκολάτα Υγείας 85% Κακάο 90gr')).toBe('percent');
    for (const [a, b] of [
      ['Φάρμα Κουκάκη Φρέσκο Γάλα 3,9% Λιπαρά 1lt.', 'Κουκάκη Γάλα Φρέσκο Πλήρες 3,7% Λιπάρα 1lt'],
      ['ΦΑΓΕ TOTAL 5% 1KG', 'Φάγε Total Γιαούρτι Στραγγιστό 1Kg'],
      ['ΝΟΥΝΟΥ Γάλα Ελαφρύ 1,5% 1lt', 'ΝΟΥΝΟΥ Γάλα Ελαφρύ 1lt (-20% Φθηνότερα)'],
      ['ΔΕΛΤΑ Γάλα 1,5% 1lt', 'ΔΕΛΤΑ Γάλα 1lt +35% Δωρεάν'],
      ['MYTHOS Μπύρα 4,7% 500ml', 'Mythos Μπίρα 5,8% 500ml'],
    ]) expect(saysOpposite(a, b), a).toBeNull();
  });

  it('bottle and can, white and wholemeal: only where no barcode proves the pair', () => {
    const [bottle, can] = ['AMSTEL Μπύρα Lager Φιάλη 500ml', 'AMSTEL Μπύρα Lager Κουτί 500ml'];
    expect(saysOpposite(bottle, can)).toBeNull();
    expect(saysOpposite(bottle, can, { slips: true })).toBe('container');
    // One barcode, and My Market writes «Κουτί» on Γαλαξίας's «Φιάλη».
    expect(variantConflict('Μπύρα Φιάλη Stella Artois 6 x 330ml', 'Stella Artois Μπίρα Κουτί 6x330ml')).toBe(false);
  });

  it('wholegrain and gluten-free pasta and alcohol-free beer: a silent name means the ordinary one', () => {
    expect(saysOpposite('BARILLA ΣΠΑΓΓΕΤΙ ΟΛ.ΑΛΕΣΗΣ N.5 500ΓΡ', 'BARILLA Σπαγγέτι Νο5 500g')).toBe('wholegrain');
    expect(saysOpposite('Barilla Σπαγγέτι No.5 Χωρίς Γλουτένη 400gr', 'BARILLA Σπαγγέτι Νο5 400g')).toBe('gluten');
    expect(saysOpposite('Corona Μπίρα Φιάλη Cero 0.0 330ml', 'CORONA ΜΠΥΡΑ ΦΙΑΛΗ OW 330ML')).toBe('alcohol');
    for (const [a, b] of [
      ['ΜΕΛΙΣΣΑ ΣΠΑΓΓΕΤΙ ΟΛΙΚ.ΑΛΕΣΗΣ 500ΓΡ.', 'MELISSA Σπαγγέτι Ολικής Άλεσης No6 500g'],
      // Sauces, milk and bread: stores leave it out all the time.
      ['BARILLA Έτοιμη Σάλτσα Ζυμαρικών Pesto Genovese 190γρ', 'BARILLA Σάλτσα Ζυμαρικών Pesto Χωρίς γλουτένη 190g'],
      ['ΔΕΛΤΑ Ρόφημα Αμυγδάλου 1 lt', 'ΔΕΛΤΑ Αμύγδαλο Ρόφημα Χωρίς γλουτένη Χωρίς λακτόζη 1lt'],
      ['Heineken Μπίρα 10x330ml', 'HEINEKEN Μπύρα 10x330ml 5,0%'],
    ]) expect(saysOpposite(a, b), a).toBeNull();
  });

  it('a missing name says nothing', () => {
    expect(saysOpposite(null, 'Κρασί Λευκό')).toBeNull();
    expect(saysOpposite('', '')).toBeNull();
  });
});
