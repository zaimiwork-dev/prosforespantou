import { describe, it, expect } from 'vitest';
import { dimensions, giftInGrams, packCount, samePack, sameProvenPack, sameSize, sameSizeByName, statedPieces } from './packaging';

describe('packCount', () => {
  it('reads multibuy bundles', () => {
    expect(packCount('Coca Cola 330ml. 5+1Δώρο')).toBe(6);
    expect(packCount('ΓΙΩΤΗΣ ΚΡΕΜΑ ΚΑΡΑΜΕΛΕ 4Χ100ΓΡ.')).toBe(4); // Greek Χ (Γαλαξίας)
    expect(packCount('ΜΠΥΡΑ ΝΥΜΦΗ ΚΟΥΤΙ LAGER 6*330ML')).toBe(6);
    expect(packCount('Nutri Valley 6x250ml')).toBe(6);
  });

  it('single units default to 1', () => {
    expect(packCount('ΒΕΡΓΙΝΑ ΜΠΥΡΑ ΚΟΥΤΙ 330ML')).toBe(1);
    expect(packCount(null)).toBe(1);
  });

  it('does not read sun factors or glued codes as multibuys', () => {
    // "SPF50+ 40ml" used to parse as a 50+40=90 multibuy and break samePack
    // for identical sunscreens (2026-06-12 mapping audit).
    expect(packCount('Nivea Sun Face Mat Look Cream SPF50+ 40ml')).toBe(1);
    expect(packCount('Carroten Αντηλιακή Κρέμα Sensicare SPF50+ 50ml.')).toBe(1);
  });

  it('does not read an age or an extra amount as pieces', () => {
    // A cream «for 105 pieces» was shown at no other store (2026-12-24).
    expect(packCount("L'OREAL Κρέμα Ημέρας Wrincle Expert 55+ 50 ml")).toBe(1);
    expect(packCount('Nivea Sun Primer Serum SPF 50+ 30ml')).toBe(1);
    expect(packCount('ALMIRON GUM 1+ 1L')).toBe(1);
    expect(packCount('Pantene Σαμπουάν Αναδόμησης 400+100 ml')).toBe(1);
    expect(samePack("L'OREAL Κρέμα Ημέρας Wrincle Expert 55+ 50 ml", "L'oreal Paris Wrinkle Expert 55+ Κρέμα Ημέρας 50ml.")).toBe(true);
    expect(packCount('Βεργίνα Μπύρα Κουτί 5+1 330ml')).toBe(6);
    expect(packCount('Ποτήρια 9 + 3 Δώρο')).toBe(12);
  });
});

describe('samePack', () => {
  it('same sunscreen with and without the SPF plus agrees', () => {
    expect(samePack('NIVEA SUN UV FACE LUMINOUS 630 SPF50+ 40ML', 'Nivea Sun Face Luminous 630 SPF50 40ml')).toBe(true);
  });

  it('multipack vs single still disagrees', () => {
    expect(samePack('Μακεδονικός Χαλβάς Με Σοκολάτα 16x40gr', 'Μακεδονικός Χαλβάς Με Σοκολάτα 40γρ.')).toBe(false);
  });
});

// Stated piece counts (2026-09-16). Fairy Platinum 19τεμ and 30τεμ shared one
// Product record and rendered as each other's price rival at 8.99€ vs 17.98€.
describe('statedPieces', () => {
  it('reads a plain count', () => {
    expect(statedPieces('Fairy Platinum Κάψουλες Πλυντηρίου Πιάτων 30τεμ.')).toBe(30);
    expect(statedPieces('Χαρτί Υγείας Cotton 12 ρολά')).toBe(12);
    expect(statedPieces('Snack Σκύλων Schmackos Multi Mix 20 Τεμάχια')).toBe(20);
  });

  it('multiplies a multipack written in pieces', () => {
    expect(statedPieces('Septona Μωρομάντηλα 4x12τεμ')).toBe(48);
    expect(statedPieces('Babycare Μωρομάντηλα 3x100τεμ.')).toBe(300);
  });

  it('says nothing when the name states nothing', () => {
    expect(statedPieces('Fairy Υγρό Πιάτων 900ml')).toBeNull();
    expect(statedPieces('ΝΩΜΑ Αυγά φρέσκα Μ')).toBeNull();
    expect(statedPieces(null)).toBeNull();
  });

  it('ignores a count glued to a word', () => {
    expect(statedPieces('Κρέμα SPF50 Αντηλιακό')).toBeNull();
  });

  // 2026-11-22: the AI comparison check found Ariel Pods «21 κάψουλες» shown
  // as the same item as «40 Μεζ.» — dose words were not read at all.
  it('reads doses, capsules and tablets as pieces, in either script', () => {
    expect(statedPieces('ARIEL Pods Big One Απορρυπαντικό Alpine 21 κάψουλες')).toBe(21);
    expect(statedPieces('Ariel Big One Κάψουλες Alpine 40 Μεζ.')).toBe(40);
    expect(statedPieces('Ariel Υγρό Απορρυπαντικό Alpine 60Mεζ')).toBe(60);
    expect(statedPieces('Ariel Υγρό Απορρυπαντικό Alpine 80mez. 3,6lt.')).toBe(80);
    expect(statedPieces('OMO Σκόνη Τροπικά Λουλούδια 65 πλύσεις')).toBe(65);
    expect(statedPieces('Finish Quantum 60 tabs')).toBe(60);
    expect(statedPieces('Softex Silk Χαρτί Υγείας 3 φύλλων 8άρι 0,760kg')).toBe(8);
  });

  it('adds a bonus written as N+M doses', () => {
    expect(statedPieces('Skip Υγρό 60+20 μεζ.')).toBe(80);
  });

  it('does not read a word that only starts like a unit', () => {
    expect(statedPieces('Μεζεδάκια 2 μεζεδάκια')).toBeNull();
    expect(statedPieces('Παιχνίδι 3 αριθμοί')).toBeNull();
  });
});

describe('samePack with dose counts', () => {
  it('keeps the same dose count apart from how it is written', () => {
    expect(samePack('ARIEL Pods Big One Alpine 21 κάψουλες', 'Ariel Big One Κάψουλες Alpine 21Mεζ')).toBe(true);
    expect(samePack('OMO Σκόνη 65 πλύσεις', 'Omo Σκόνη 65μεζ 3,64kg')).toBe(true);
    expect(samePack('Softex Silk 8τεμ 760g', 'Softex Silk 8άρι 0,760kg')).toBe(true);
  });

  it('refuses a different dose count', () => {
    expect(samePack('ARIEL Pods Big One Alpine 21 κάψουλες', 'Ariel Big One Κάψουλες Alpine 40 Μεζ.')).toBe(false);
    expect(samePack('Ariel Υγρό Alpine 60Mεζ', 'Ariel Υγρό Alpine 80mez. 3,6lt.')).toBe(false);
  });
});

describe('samePack with stated pieces', () => {
  it('separates two pack sizes of the same product', () => {
    expect(samePack('Fairy Platinum Κάψουλες 19τεμ.', 'Fairy Platinum Κάψουλες 30τεμ.')).toBe(false);
    expect(samePack('Schmackos Multi Mix 5 Τεμάχια', 'Schmackos Multi Mix 20 Τεμάχια')).toBe(false);
  });

  it('still compares when only one chain prints the count', () => {
    expect(samePack('Fairy Platinum Κάψουλες 30τεμ.', 'FAIRY Platinum Κάψουλες Πλυντηρίου Πιάτων')).toBe(true);
  });

  // packCount reads «4x12» as a 4-unit multipack, so these two spellings of
  // 48 wipes never met. statedPieces multiplies them out and they do now.
  it('matches two spellings of the same 48 pieces', () => {
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 48τεμ')).toBe(true);
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 4x12τεμ Value')).toBe(true);
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 3x12τεμ')).toBe(false);
  });

  it('keeps the multibuy rule', () => {
    expect(samePack('Μπίρα Κουτί 330ml (9+3 Δώρο)', 'Μπίρα Κουτί 330ml')).toBe(false);
  });
});

// Both directions found by a CI resolver run on 2026-09-16, where a stated
// piece count is better evidence than the pack multiplier.
describe('samePack — a stated count beats the multiplier', () => {
  it('matches «6τεμ» with «6*330ML»', () => {
    expect(samePack('Fanta Exotic Zero 330ml 6τεμ', 'FANTA EXOTIC ZERO KOYTI 6*330ML')).toBe(true);
  });

  it('is not fooled by a printed dimension', () => {
    expect(samePack(
      'Septona Dry Plus Υποσέντονα 90Χ60cm 15τεμ',
      'SEPTONA Υποσέντονα Dry Plus Regular 90x60cm 15 Τεμάχια',
    )).toBe(true);
    expect(samePack(
      'Sanitas Σακούλες Απορριμμάτων 70x95cm 8τεμ',
      'Sanitas Σακούλες Απορριμμάτων Γίγας 8τεμ.',
    )).toBe(true);
  });

  it('still refuses two different stated counts', () => {
    expect(samePack('Fairy Platinum Κάψουλες 19τεμ.', 'Fairy Platinum Κάψουλες 30τεμ.')).toBe(false);
  });
});

describe('a multipack with a free piece (2026-12-24)', () => {
  it('is the pack that says «5+1»', () => {
    for (const n of ['ΦΙΞ Μπύρα 5x330ml +1 Δώρο', 'ΦΙΞ Μπύρα 5x330ml (+1 Δώρο)', 'ΦΙΞ Μπύρα 5 x 330ml + 1 δώρο']) expect(packCount(n), n).toBe(6);
    expect(packCount('AMSTEL Μπύρα 4x330ml (+2 Δώρο)')).toBe(6);
    expect(packCount('Μπάρες 3x30gr (+1 Δώρο)')).toBe(4);
    expect(sameSize('ΦΙΞ Ελλάς Μπύρα Lager 5x330ml +1 Δώρο', 'Φιξ Μπύρα Κουτί 330ml. 5+1Δώρο')).toBe(true);
    expect(sameSize('ΦΙΞ Ελλάς Μπύρα Lager 5x330ml +1 Δώρο', 'ΦΙΞ Ελλάς Μπύρα Lager 5x330ml')).toBe(false);
  });
  it('needs the word: a sheet has a turn-up, not a gift', () => {
    expect(packCount('Κατωσέντονο 110x200+30cm')).toBe(1);
    expect(samePack('Κατωσέντονο 110x200+30cm', 'Κατωσέντονο 160x200+30cm')).toBe(false);
    expect(packCount('Σαμπουάν 2x400ml +100ml Δώρο')).toBe(2);
  });
});

describe('pieces in mixed letters (2026-12-24)', () => {
  it('«25 Tεμάχια», «10TEM» with Latin letters', () => {
    expect(statedPieces('Υποσέντονα 25 \u0054εμάχια')).toBe(25);
    expect(statedPieces('ΧΑΡΤΟΠΕΤΣΕΤΕΣ 10\u0054\u0045\u004d')).toBe(10);
    expect(samePack('Υποσέντονα 25 \u0054εμάχια', 'Υποσέντονα 30τεμ.')).toBe(false);
  });
});

describe('names that hid a pack from the comparison (2026-12-24)', () => {
  it('five stars are one bottle', () => {
    expect(packCount('Metaxa 5* 700ml.')).toBe(1);
    expect(sameSize('Metaxa 5* 700ml.', 'METAXA Μπράντι 5 Αστέρων 700ml')).toBe(true);
    expect(sameSize('Metaxa 5* 700ml.', 'ΜΕΤΑΞΑ 5 * 20 CL')).toBe(false);
  });

  it('cubes count, the carton does not', () => {
    expect(statedPieces('KNORR Ζωμός Κότας 12 κύβοι 120g')).toBe(12);
    expect(sameSize('KNORR ΚΥΒΟΙ ΚΟΤΑΣ 12 Χ 6 ΛΤ', 'Knorr Ζωμός Κότας 12 κύβοι 6lt')).toBe(true);
    expect(sameSize('Knorr Ζωμός Κότας 24 κύβοι', 'KNORR Ζωμός Κότας 12 κύβοι 120g')).toBe(false);
    expect(sameSize('KNORR ΚΥΒΟΙ ΚΟΤΑΣ 24 Χ 3 ΛΤ', 'KNORR ΚΥΒΟΙ ΚΟΤΑΣ 12 Χ 6 ΛΤ')).toBe(false);
  });
});

describe('the same pack in the stores\' own words (test walk of 2026-12-24)', () => {
  it('«6ΑΔΑ» is «6x330ml», never the single can', () => {
    expect(sameSize('PEPSI REG.6ΑΔΑ SLEEK ΚΟΥΤΙ 330ML.', 'PEPSI Αναψυκτικό Cola Κουτί 6X330 ml')).toBe(true);
    expect(sameSize('PEPSI REG.6ΑΔΑ SLEEK ΚΟΥΤΙ 330ML.', 'PEPSI Cola Κουτί 330ml')).toBe(false);
    expect(sameSize('ΒΛΑΧΑΣ ΓΑΛΑ ΕΒΑΠΟΡΕ 6ΑΔΑ 410ΓΡ', 'Βλάχας Γάλα Εβαπορέ 6x410g')).toBe(true);
    // A name without any size has no opinion on the ten packets.
    expect(sameSize('Zewa Softis Χαρτομάντηλα Τσέπης 10άδα', 'ZEWA Softis Χαρτομάντηλα Τσέπης')).toBe(true);
    expect(statedPieces('ZEWA SOFTIS 9Τ.10ΑΔΑ')).toBe(10);
  });

  it('eggs without a count still match, another count does not', () => {
    expect(sameSize('ΧΡΥΣΑ ΑΥΓΑ ΕΛΕΥΘΕΡΑΣ ΒΟΣΚΗΣ Ω3 6ΑΔΑ 53ΓΡ', 'Χρυσά Αυγά Ελευθέρας Βοσκής 6x53-63γρ. 318γρ.')).toBe(true);
    expect(samePack('Αυγά Αχυρώνα 6τεμ', 'Αυγά Αχυρώνα')).toBe(true);
    expect(samePack('Αυγά Αχυρώνα 6τεμ', 'Αυγά Αχυρώνα 10άδα')).toBe(false);
  });

  it('a count after the size', () => {
    expect(sameSize('7Up Γκαζόζα Χωρίς Ζάχαρη 330mlx6', '7UP Free Γκαζόζα Χωρίς ζάχαρη 6x330ml')).toBe(true);
    expect(sameSize('Θεόνη Μεταλλικό Νερό 1,5lt x 6', 'ΘΕΟΝΗ ΦΥΣ.ΜΕΤΑΛ.ΝΕΡΟ 1,5LT.6ΑΔΑ')).toBe(true);
    expect(sameSize('ΒΑΝΙΛΙΑ ΣΕ ΣΚΟΝΗ 1,5g x 5 τμχ', 'Βανίλια 5x0,3γρ')).toBe(true);
    expect(statedPieces('Septona Υγρομάντηλα 15τμχ x4')).toBe(60);
    expect(packCount('Βαπ λεμονάδα 330mlx4(+2 δώρο)')).toBe(6);
  });

  it('tea bags, sachets, and what is no count', () => {
    expect(statedPieces('LIPTON ΜΤ ΠΥΡ ΛΕΜΟΝΙ 20Τ NEW')).toBe(20);
    expect(statedPieces('Τσάι Μαύρο 20 Φακελάκια')).toBe(20);
    expect(statedPieces('NESCAFE CAPPUCCINO 7Sac 99.4g')).toBe(7);
    expect(statedPieces('ΧΑΛΙ 15 Τ.Μ.')).toBeNull();
    expect(statedPieces('ΦΙΛΤΡΟ ΝΟ3 ΦΑΚΕΛΑΚΙ')).toBeNull();
    expect(statedPieces('KINDER Bueno 5τεμ')).toBe(5); // a word that ends in «no»
    expect(packCount('Μαγιό Πάνα Spiderman 3+ 2τεμ')).toBe(1);
    expect(statedPieces('Μωρομάντηλα 60τεμ. 2+1 Δώρο')).toBe(180);
  });

  it('four bags of rice are the packet of 500 g only for one barcode, never by name', () => {
    expect(sameSize('BEN\'S Ρύζι 4x125g', 'Ben\'s Ρύζι 500g')).toBe(true);
    expect(sameSizeByName('BEN\'S Ρύζι 4x125g', 'Ben\'s Ρύζι 500g')).toBe(false);
    expect(sameSize('Σαπούνι 5x50g', 'Σαπούνι 3τεμ 250g')).toBe(false);
  });

  it('a count after the size is a pack of that size, a count before it is what is inside (2026-12-25)', () => {
    const pair: [string, string] = ['Aperol Spritz 200ml 3τεμ', 'APEROL Spritz 200ml'];
    expect(sameSizeByName(...pair)).toBe(false); // 8,80 € and 3,45 €
    expect(sameSizeByName(pair[1], pair[0])).toBe(false);
    expect(sameSizeByName('Lacta Γκοφρέτα Φουντούκι 31gr 3τεμ', 'LACTA Γκοφρέτα Φουντούκι 31γρ')).toBe(false);
    expect(sameSize(...pair)).toBe(true); // one barcode says otherwise: stores leave the count out
    expect(sameSizeByName('KANAKI Βάση Πίτσας 2τεμ 300g', 'KANAKI Βάση Πίτσας 300g')).toBe(true);
    expect(sameSizeByName('Καραμολέγκος Πίτες Μεγάλες 820gr 10τμχ', 'ΚΑΡΑΜΟΛΕΓΚΟΣ Πίτες Μεγάλες 820g')).toBe(true); // 1,60 € at both
    expect(sameSizeByName('Ηβη Σόδα 330ml 6τεμ', 'ΗΒΗ σόδα 6x330ml')).toBe(true);
    expect(sameSizeByName('Zewa Softis 80τεμ', 'Zewa Softis')).toBe(true);
  });
});

describe('centimetres are a size, not a number of packs (2026-12-24)', () => {
  it('reads the sides, longest first', () => {
    expect(dimensions('ELEF ΣΑΚΟΙ ΑΠΟΡ.ΜΕΓΑΛΕΣ ΑΡΩΜ.58Χ72 ΧΕΡΟΥ')).toEqual([72, 58]);
    expect(dimensions('ΛΕΚΑΝΗ ΟΒΑΛ 48x34x17 13LT.No 1146')).toEqual([48, 34, 17]);
    expect(dimensions('Hansaplast Επιθέματα XXL 6x9cm 5τεμ.')).toEqual([9, 6]);
    expect(dimensions('Tessera Καλαμάκια Χάρτινα 0,5x21cm 25τμχ')).toEqual([21, 0.5]);
    expect(dimensions('Καλαμάκια 220mm x 7mm 20τεμ')).toEqual([22, 0.7]);
    for (const name of ['Μπάρες 6x23', 'Μπάρες 24x50g', 'TENA Pants 2x24pcs', 'Χαρτομάντηλα 20x30τεμ', 'Coca-Cola 6x330ml', 'Οδοντικό Νήμα 2x40m']) expect(dimensions(name), name).toBeNull();
  });

  it('bags with and without their size are compared, two sizes of a towel are not', () => {
    expect(packCount('ELEF ΣΑΚΟΙ ΑΠΟΡ.ΜΕΓΑΛΕΣ ΑΡΩΜ.58Χ72 ΧΕΡΟΥ')).toBe(1);
    expect(sameSize('ELEF ΣΑΚΟΙ ΑΠΟΡ.ΜΕΓΑΛΕΣ ΑΡΩΜ.58Χ72 ΧΕΡΟΥ', 'ELEF Σακούλες Απορριμμάτων Μεγάλες 55L Αρωματικές 20 Τεμάχια')).toBe(true);
    expect(sameSize('Πετσέτα Μπλε 50x90cm', 'Πετσέτα Μπλε 70x140cm')).toBe(false);
    expect(sameSize('Χαρτοπετσέτες Λευκές 33x33 20τεμ', 'Χαρτοπετσέτες Λευκές 24x24cm 20τεμ')).toBe(false);
    expect(sameSize('Septona Υποσέντονα 90Χ60cm 15τεμ', 'SEPTONA ΥΠΟΣΕΝΤΟΝΑ 15ΤΕΜ. 60Χ90')).toBe(true);
    expect(sameSizeByName('Πετσέτα Μπλε 50x90cm', 'Πετσέτα Μπλε')).toBe(false);
    expect(sameSizeByName('Sanitas Σακούλες Μεσαίες 50x55cm 20τεμ', 'SANITAS Σακούλες Μεσαίες 30L 20τεμ')).toBe(true);
  });
});

describe('sameProvenPack: items that one barcode joins', () => {
  it('reads the drained weight and a total that by name alone would be another size', () => {
    for (const [a, b] of [['Τόνος σε Νερό 2x160γρ.', 'Τόνος σε Νερό 2X112 gr'], ['Fairy Υγρό Πιάτων 2x730ml', 'Fairy Υγρό Πιάτων 1460ml']]) {
      expect(sameSize(a, b), a).toBe(false);
      expect(sameProvenPack(a, b), a).toBe(true);
    }
    expect(sameProvenPack('Ελιές Καλαμών 500g', 'Ελιές Καλαμών 1kg')).toBe(true); // the bucket's drained half: the barcode is the proof
    expect(sameProvenPack('ΦΑΓΕ Total 1kg', 'ΦΑΓΕ Total 3x200g')).toBe(false);
    expect(sameProvenPack('Coca-Cola 330ml', 'Coca-Cola 6x330ml')).toBe(false);
  });

  it('pyramids of tea are pieces', () => {
    expect(statedPieces('LIPTON Τσάι Πράσινο 20 Πυραμίδες')).toBe(20);
    expect(sameSize('LIPTON Τσάι Πράσινο 20 Πυραμίδες', 'Lipton Πράσινο Τσάι 20x1,7g')).toBe(true);
    expect(sameSize('LIPTON Τσάι Πράσινο 20 Πυραμίδες', 'Lipton Πράσινο Τσάι 10φακ')).toBe(false);
  });
});

describe('six cans are not one (2026-12-25)', () => {
  it('in whatever words the store says six', () => {
    for (const six of ['Coca Cola Κουτί 330ml εξάδα', 'Coca Cola Κουτί Six Pack 330ml', 'Coca Cola Κουτί 5+1 330ml', 'Coca Cola Κουτί 330ml (5+1)']) {
      expect(sameSizeByName(six, 'Coca Cola Κουτί 330ml'), six).toBe(false);
      expect(sameSizeByName(six, 'Coca Cola Κουτί 6x330ml'), six).toBe(true);
    }
  });
});

describe('a gift in percent, written in grams for the AI (persona test r11)', () => {
  it('only behind a size, and only when it is free', () => {
    expect(giftInGrams('Κοτόπουλο Στήθος MIMIKOS φιλέτο 650g +20% Δωρεάν Προϊόν')).toBe('Κοτόπουλο Στήθος MIMIKOS φιλέτο 650g +130g Δωρεάν Προϊόν');
    expect(giftInGrams('Νιτσιάκος Φιλέτο Στήθος 700gr (+50%Δωρεάν Προϊόν)')).toBe('Νιτσιάκος Φιλέτο Στήθος 700gr (+350grΔωρεάν Προϊόν)');
    for (const same of ['Κρέμα 200ml -20%', 'Total 2% 1kg', 'Γιαούρτι 150g +30% Πρωτεΐνη']) expect(giftInGrams(same)).toBe(same);
  });
});
