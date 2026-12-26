import { describe, expect, it } from 'vitest';
import { shelfPack, trueSize, wholeName } from './chain-names';
import { parsePack, unitPrice } from './pack-info';
import { sameSize } from './packaging';

// Prices and cost_per_unit as the Γαλαξίας shop sent them on 2026-12-03.
describe('a case count that is no pack (Γαλαξίας)', () => {
  it('drops the count when the shop says the price buys ONE piece', () => {
    expect(shelfPack("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 12X550 ΓΡ", 4.14, 7.5272727)).toBe("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 550 ΓΡ");
    expect(shelfPack('KNORR NOODLES ΓΕΥΣΗ ΚΑΡΙ 11x70ΓΡ', 0.88, 12.571428)).toBe('KNORR NOODLES ΓΕΥΣΗ ΚΑΡΙ 70ΓΡ');
    expect(shelfPack('PASSATA ΓΚΡΕΚΑ 12x500gr (χαρτ.συσκ)', 0.87, 1.74)).toBe('PASSATA ΓΚΡΕΚΑ 500gr (χαρτ.συσκ)');
    expect(shelfPack('LACTA Ξυλάκι 20x90ml', 3.5, 53.435114)).toBe('LACTA Ξυλάκι 90ml');
  });

  it('then prices the item as one piece', () => {
    const name = shelfPack("HELLMANN'S ΚΕΤΣΑΠ ΚΛΑΣΣΙΚΗ TD 12X550 ΓΡ", 4.14, 7.5272727);
    expect(unitPrice(name, 3.1)).toEqual({ per: 'κιλό', value: 5.64 });
  });

  it('keeps real packs', () => {
    expect(shelfPack('ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 12x500ml', 2.25, 0.375)).toBe('ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 12x500ml');
    expect(shelfPack('Coca-Cola 8 x 330ml', 7.12, 2.6969697)).toBe('Coca-Cola 8 x 330ml');
    expect(shelfPack('BOSS ΞΥΛΑΚΙ MINI COLLECTION (8Χ50ML.)', 10.8, 39.56044)).toBe('BOSS ΞΥΛΑΚΙ MINI COLLECTION (8Χ50ML.)');
    expect(shelfPack('Fanta Πορτοκαλάδα 6 x 330ml', 5.15, 2.6010101)).toBe('Fanta Πορτοκαλάδα 6 x 330ml');
    // The shop says one tin here; 5,56 € is two. Small packs are never cases.
    expect(shelfPack('RIO mare Τόνος σε Ελαιόλαδο 2x160g', 5.56, 34.75)).toBe('RIO mare Τόνος σε Ελαιόλαδο 2x160g');
  });

  it('leaves the name alone without the shop figure', () => {
    expect(shelfPack('PERRIER 10x0,25lt', 6.59, null)).toBe('PERRIER 10x0,25lt');
    expect(shelfPack("HELLMANN'S ΚΕΤΣΑΠ 12X550 ΓΡ", null, 7.5)).toBe("HELLMANN'S ΚΕΤΣΑΠ 12X550 ΓΡ");
    expect(shelfPack('Γάλα 1lt', 1.5, 1.5)).toBe('Γάλα 1lt');
  });
});

// Names, prices and €/λίτρο as bazaar-online.gr and galaxias.shop print them (2026-12-24).
describe('a size written before the count', () => {
  it('Bazaar: a real pack, turned round', () => {
    expect(shelfPack('7Up Γκαζόζα Χωρίς Ζάχαρη 330mlx6', 5.09, 2.57)).toBe('7Up Γκαζόζα Χωρίς Ζάχαρη 6x330ml');
    expect(shelfPack('Amstel Free Μπύρα Κουτί Sleek 330mlx4 +2 Δώρο', 3.52, 2.67)).toBe('Amstel Free Μπύρα Κουτί Sleek 4x330ml +2 Δώρο');
    expect(shelfPack('Βαπ λεμονάδα 330MLx4(+2 δώρο) / Pet', 2.4, 1.21)).toBe('Βαπ λεμονάδα 4x330ML(+2 δώρο) / Pet');
    expect(shelfPack('Misko Σπαγγέτι Ολικής Νο6 Οικογενειακή Συσκευασία 500gr x2τμχ', 2.25, 2.25)).toBe('Misko Σπαγγέτι Ολικής Νο6 Οικογενειακή Συσκευασία 2x500gr');
    expect(shelfPack('Bebo Μαργαρίνη Light Μερίδες 10gr x 400τμχ', 22.5, 5.63)).toBe('Bebo Μαργαρίνη Light Μερίδες 400x10gr');
    expect(shelfPack('Χλωρίνη® KLINEX Ultra Regular 750ml X2 - Giga Pack', 3.1, null)).toBe('Χλωρίνη® KLINEX Ultra Regular 2x750ml - Giga Pack');
  });

  it('a carton of packs: the pack stays, the carton goes', () => {
    expect(shelfPack('Γεμιστά Σοκολάτας (200gx3)x12', 3.85, 6.4166666666667)).toBe('Γεμιστά Σοκολάτας (3x200g)');
    expect(shelfPack('Γεμιστά Σοκολάτας (200gx3)x12', 3.85, null)).toBe('Γεμιστά Σοκολάτας (3x200g)x12');
  });

  it('then the price per litre and the pack are right', () => {
    const name = shelfPack('7Up Γκαζόζα Χωρίς Ζάχαρη 330mlx6', 5.09, 2.57);
    expect(unitPrice(name, 5.09)).toEqual({ per: 'λίτρο', value: 2.57 });
    expect(sameSize(name, '7UP Free Γκαζόζα Χωρίς ζάχαρη 6x330ml')).toBe(true);
    expect(parsePack('ΑΛΦΑ Χωρίς Αλκοόλ Μπύρα Κουτί 5x330ml(+1 free)')?.units).toBe(6);
  });

  it('without the shop figure a big count stays as written, and other «x» are left alone', () => {
    expect(shelfPack('Πτι-Μπερ με Σοκολάτα 200gx12', 1.2, null)).toBe('Πτι-Μπερ με Σοκολάτα 200gx12');
    expect(shelfPack('STELLA ΚΟΦΤΟ 1/2KG.x10', 0.9, 1.8)).toBe('STELLA ΚΟΦΤΟ 1/2KG.x10');
    expect(shelfPack('Σακούλες 45L 52x75cm', 1.5, 3)).toBe('Σακούλες 45L 52x75cm');
    expect(shelfPack('Χαρτί 150g x 30cm', 1.5, 3)).toBe('Χαρτί 150g x 30cm');
  });
});

// Names, prices and cost_per_unit of galaxias.shop, and what the other stores call the same barcode (2026-12-24).
describe('a carton count, settled by the other stores', () => {
  it('everyone sells one piece: the count goes', () => {
    expect(shelfPack('VANISH Oxi Action Gel Χωρίς Χλώριο 3x750ml', 9.08, 12.1067, ['VANISH Υγρό Oxi Action Gel 750ml', 'Vanish Pink Gel 750ml'])).toBe('VANISH Oxi Action Gel Χωρίς Χλώριο 750ml');
    expect(shelfPack('DETTOL Απολυμαντικό Ρούχων 3x1,5lt', 6.98, null, ['Dettol Απολυμαντικό Για Ρούχα 1,5lt'])).toBe('DETTOL Απολυμαντικό Ρούχων 1,5lt');
    expect(shelfPack('KNORR ΣΠΙΤΙΚΟΣ ΖΩΜΟΣ ΚΟΤΑΣ 8Χ112 ΓΡ', 2.16, null, ['KNORR Σπιτικός Ζωμός Κότας 112g'])).toBe('KNORR ΣΠΙΤΙΚΟΣ ΖΩΜΟΣ ΚΟΤΑΣ 112 ΓΡ');
    // «2x36g» of the others is 72 g in all: two blocks, not two boxes.
    expect(shelfPack('DUCK AQUA BLUE 2x72g', 2.85, 39.5833, ['DUCK Wc Aqua Blue 2x36g', 'Duck Aqua Blue 2 Θήκες 72gr'])).toBe('DUCK AQUA BLUE 72g');
  });

  it('they sell the pack: it stays, whatever the shop\'s own figure says', () => {
    expect(shelfPack('RIO mare Τόνος σε Ελαιόλαδο 2x160g', 5.56, 34.75, ['RIO MARE Τόνος σε Ελαιόλαδο 2x160g'])).toBe('RIO mare Τόνος σε Ελαιόλαδο 2x160g');
    expect(shelfPack('NESQUIK SNACK SUPER CHOCO 4X28ΓΡ', 2.38, 21.25, ['Nesquik Snack Super Choco 28gr 4τεμ'])).toBe('NESQUIK SNACK SUPER CHOCO 4X28ΓΡ');
    expect(shelfPack('BARILLA SPAGHETTI No5 2Χ500GR', 1.9, 1.9, ['Barilla Σπαγγέτι Νο5 500gr x2'])).toBe('BARILLA SPAGHETTI No5 2Χ500GR');
  });

  it('nobody else sells it: the shop\'s figure to the gram, or a price no pack could have', () => {
    expect(shelfPack('Ηλιελαιο ΓΑΛΑΞΙΑΣ 3*5lt', 10.2, 2.04, [])).toBe('Ηλιελαιο ΓΑΛΑΞΙΑΣ 5lt');
    expect(shelfPack('BISCOMANIA ΓΚΟΦΡ.ΚΡ.ΦΟΥΝΤΟΥΚΙ 12Χ250G', 1.24, null, [])).toBe('BISCOMANIA ΓΚΟΦΡ.ΚΡ.ΦΟΥΝΤΟΥΚΙ 250G');
    expect(shelfPack('ΚΗΡΗΘΡΟΝ ΜΕΛΙ ΣΕ STΙCK 10Χ10ΓΡ.', 1.24, null, [])).toBe('ΚΗΡΗΘΡΟΝ ΜΕΛΙ ΣΕ STΙCK 10Χ10ΓΡ.');
    // Stars and rolls are no cartons.
    expect(shelfPack('ΓΑΤΣΙΟΥ BRANDY 3* 700ML', 12.47, 17.8143, [])).toBe('ΓΑΤΣΙΟΥ BRANDY 3* 700ML');
    expect(shelfPack('ΓΑΛΑΞΙΑΣ ΡΟΛΟ ΚΟΥΖΙΝΑΣ DECOR 2Χ760ΓΡ', 2.97, 3.9079, [])).toBe('ΓΑΛΑΞΙΑΣ ΡΟΛΟ ΚΟΥΖΙΝΑΣ DECOR 2Χ760ΓΡ');
  });

  it('trays and packs of pieces', () => {
    expect(shelfPack('KINDER PINGUI Τ.4x9τεμ.', 3.04, 25.3333, ['KINDER Pingui 4x30g'])).toBe('KINDER PINGUI 4τεμ.');
    expect(shelfPack('NUTELLA B-READY T.2 X 24ΤΕΜ', 1.4, 31.8182, [])).toBe('NUTELLA B-READY 2ΤΕΜ');
    expect(shelfPack('DETTOL Πανάκια Λεμόνι 6x30 τεμάχια', 2.56, 0.085333, [])).toBe('DETTOL Πανάκια Λεμόνι 30 τεμάχια');
    expect(shelfPack('LIBRESSE ULTRA NIGHT WING 10X8pcs', 2.56, null, ['Libresse Ultra Night Wing Large+ 8τεμ.'])).toBe('LIBRESSE ULTRA NIGHT WING 8pcs');
    expect(shelfPack('Μωρομάντηλα 3x54τεμ', 4.2, null, ['Μωρομάντηλα 162 Τεμάχια'])).toBe('Μωρομάντηλα 3x54τεμ');
    expect(shelfPack('Μωρομάντηλα 3x54τεμ', 4.2, null)).toBe('Μωρομάντηλα 3x54τεμ');
  });

  it('stock cubes, and a count after a dot', () => {
    expect(shelfPack('KNORR ΚΥΒΟΙ ΚΟΤΑΣ 12 Χ 6 ΛΤ', 2.68, 0.446667, ['Knorr Ζωμός Κότας 12 κύβοι 6lt'])).toBe('KNORR ΚΥΒΟΙ ΚΟΤΑΣ 6 ΛΤ');
    expect(shelfPack('GO ON PROT.GRANOLA BROWNIE&CHERR.8X300Γ', 5.12, 17.0667, [])).toBe('GO ON PROT.GRANOLA BROWNIE&CHERR.300Γ');
  });
});

// Names, prices, cost_per_unit and unit_measurement as galaxias.shop sent them on 2026-12-24.
describe('a name the shop cut off in the middle of the size (Γαλαξίας)', () => {
  const litre = (price: number, perUnit: number, elsewhere: string[] = []) => ({ price, perUnit, measure: 'Λίτρο', elsewhere });
  const kilo = (price: number, perUnit: number, elsewhere: string[] = []) => ({ price, perUnit, measure: 'Κιλό', elsewhere });

  it('its own price per litre or kilo says what the number was', () => {
    expect(wholeName('ΓΑΛΑΞΙΑΣ ΚΡΕΜ/ΝΟ ΜΕΛΙ/ΓΑΛΑ ΑΝΤΛΙΑ 400Μ', litre(1.12, 2.8))).toBe('ΓΑΛΑΞΙΑΣ ΚΡΕΜ/ΝΟ ΜΕΛΙ/ΓΑΛΑ ΑΝΤΛΙΑ 400ML');
    expect(wholeName('ΦΑΡΜΑ ΚΟΥΚΑΚΗ ΚΕΦΙΡ ΑΝ.ΠΟΡΤ.ΛΕΜ.ΜΑΡ.330', litre(1.32, 4))).toBe('ΦΑΡΜΑ ΚΟΥΚΑΚΗ ΚΕΦΙΡ ΑΝ.ΠΟΡΤ.ΛΕΜ.ΜΑΡ.330ML');
    expect(wholeName('ΓΑΛΑΞΙΑΣ ΚΡΕΜΟΣΑΠΟΥΝΟ ΑΝΤ/ΚΟ ΜΕΛΙ-ΓΑΛΑ 1', litre(1.69, 1.69))).toBe('ΓΑΛΑΞΙΑΣ ΚΡΕΜΟΣΑΠΟΥΝΟ ΑΝΤ/ΚΟ ΜΕΛΙ-ΓΑΛΑ 1LT');
    expect(wholeName('ΝΙΤΣΙΑΚΟΣ ΜΠΡΙΖΟΛΑ ΛΑΙΜ.ΧΟΙΡ.Μ/Ο ΕΛΛ 700', kilo(7.5, 10.7142857))).toBe('ΝΙΤΣΙΑΚΟΣ ΜΠΡΙΖΟΛΑ ΛΑΙΜ.ΧΟΙΡ.Μ/Ο ΕΛΛ 700ΓΡ');
    expect(wholeName('CIUFFI ΚΡΟΚΕΤΑ ΓΑΤΑΣ ADULTO RAFFINATO 2K', kilo(4.75, 2.375))).toBe('CIUFFI ΚΡΟΚΕΤΑ ΓΑΤΑΣ ADULTO RAFFINATO 2KG');
    expect(wholeName('ΓΑΛΑΞΙΑΣ ΜΠΑΡΕΣ FEELGOOD ΣΟΚ.ΓΑΛΑΚ. 6Χ23', kilo(1.9, 13.7681159))).toBe('ΓΑΛΑΞΙΑΣ ΜΠΑΡΕΣ FEELGOOD ΣΟΚ.ΓΑΛΑΚ. 6Χ23ΓΡ');
  });

  it('or another store with the same barcode does', () => {
    const planet = { price: 2.25, perUnit: null, measure: null, elsewhere: ['Planet Καθαριστικό Τζαμιών Crystal Ice Ανταλλακτικό 750ml'] };
    expect(wholeName('PLANET ΥΓ.ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750', planet)).toBe('PLANET ΥΓ.ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750ML');
    expect(wholeName('ΠΑΠΟΥΤΣΑΝΗΣ ΣΑΠ.ΠΡΑΣΙΝΟ ΕΛΑΙΟΛΑΔΟ 4Χ125', { price: 2.58, elsewhere: ['ΠΑΠΟΥΤΣΑΝΗΣ Σαπούνι Πράσινο 4x125g'] })).toBe('ΠΑΠΟΥΤΣΑΝΗΣ ΣΑΠ.ΠΡΑΣΙΝΟ ΕΛΑΙΟΛΑΔΟ 4Χ125ΓΡ');
  });

  it('nobody says it: the name stays as the shop wrote it', () => {
    for (const [name, facts] of [
      ['PLANET ΥΓ.ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750', { price: 2.25 }],
      ['PLANET ΥΓ.ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750', litre(2.25, 4.5)], // half a litre: another number
      ['PLANET ΥΓ.ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750', { price: 2.25, elsewhere: ['Planet Crystal Ice 500ml'] }],
      ['NIVEA SUN UV Face Mat - Look Cream SPF50', litre(16.47, 329.4)],
      ['ΒΑΣΗ ΕΛ ΓΚΡΕΚΟ® CV300', litre(4.64, 15.4666667)],
      ['Oral-B Satin Tape Οδοντικό νήμα, Κηρωμένο, Γεύση μέντας 50m', { price: 3.98, perUnit: 0.0796, measure: 'Μέτρο', elsewhere: ['Oral-B Satin Tape 50ml'] }],
      ['ΔΗΜΗΤΡΙΟΥ ΚΡΕΜΑ 160-180 ΓΡ.', { price: 1.18, elsewhere: ['Δημητρίου Κρέμα 180γρ'] }],
      ['LIPTON ΑΦ ΦΑΚ ΧΑΜΟΜΗΛΙ 10Τ', kilo(0.9, 90, ['Lipton Χαμομήλι 10g'])],
      ['Chupa Chups Crazy Dips Strawberry 12x24', kilo(0.35, 25)],
      ['ΓΑΛΑ ΦΡΕΣΚΟ 1LT', litre(1.5, 1.5)],
      ['ΠΑΓΩΤΟ ΒΑΝΙΛΙΑ 250Γ', { price: 3, elsewhere: ['Παγωτό Βανίλια 250ml'] }], // grams there, a volume here
    ] as const) expect(wholeName(name, facts), name).toBe(name);
  });

  it('pieces without a word, once the other stores or the price per piece count them', () => {
    const pieces = (n: number) => ({ price: 9, elsewhere: [`Άλλο κατάστημα ${n}τεμ`] });
    expect(wholeName('ZEWA DELUXE ΕΠΙΤΡ. ΧΑΡ/ΛΑ 18x90 3-PLY', pieces(90))).toBe('ZEWA DELUXE ΕΠΙΤΡ. ΧΑΡ/ΛΑ 90ΤΕΜ. 3-PLY');
    expect(wholeName('ZEWA DELUXE CAMOMILE ΡΥ 7X8,3Φ AQT', pieces(8))).toBe('ZEWA DELUXE CAMOMILE ΡΥ 8ΤΕΜ.,3Φ AQT');
    expect(wholeName('ZEWA EXCLUSIVE ULTRASOFT ΡΟΛ.ΥΓ,7Χ8R, 4p', pieces(8))).toBe('ZEWA EXCLUSIVE ULTRASOFT ΡΟΛ.ΥΓ,8ΤΕΜ., 4p');
    expect(wholeName('LIBRESSE Ultra Long wing ew 12x(2x8)DUO', pieces(16))).toBe('LIBRESSE Ultra Long wing ew 2x8ΤΕΜ.DUO');
    expect(wholeName('AIM ΟΔ/ΤΣΑ WHITESYST ΜΕΤΡΙΑ (2X1)', pieces(2))).toBe('AIM ΟΔ/ΤΣΑ WHITESYST ΜΕΤΡΙΑ (2ΤΕΜ.)');
    expect(wholeName('ΚΑΛΑΜΑΚΙ ΠΟΛΛ.ΧΡ.JUMBO ΠΟΛΥΧΡ.220*7*20', { price: 0.7, perUnit: 0.0031818, measure: 'Τεμάχιο', elsewhere: ['Καλαμάκια Jumbo 20τεμ'] })).toBe('ΚΑΛΑΜΑΚΙ ΠΟΛΛ.ΧΡ.JUMBO ΠΟΛΥΧΡ.20ΤΕΜ.');
    expect(wholeName('ΓΑΛΑΞΙΑΣ ΣΑΚΟΙ ΑΠΟΡ.ΚΙΤΡΙΝ.ΚΟΡΔ.52Χ75 10', { price: 1.4, perUnit: 0.14, measure: 'Τεμάχιο' })).toBe('ΓΑΛΑΞΙΑΣ ΣΑΚΟΙ ΑΠΟΡ.ΚΙΤΡΙΝ.ΚΟΡΔ.52Χ75 10ΤΕΜ.');
    // Centimetres, a barrel of two counts, stores that disagree: left alone.
    expect(wholeName('SOFTEX ΧΑΡ/ΤΕΣ LINETTES 33X33 ΑΣΠΡΕΣ 3Φ', pieces(40))).toBe('SOFTEX ΧΑΡ/ΤΕΣ LINETTES 33X33 ΑΣΠΡΕΣ 3Φ');
    expect(wholeName('FERRERO KINDER BUENO (T2X5) 215gr', pieces(5))).toBe('FERRERO KINDER BUENO (T2X5) 215gr');
    expect(wholeName('DEMAK UP DISCS 18Χ50Δ', { price: 3, elsewhere: ['Demak Up 50τεμ', 'Demak Up 70τεμ'] })).toBe('DEMAK UP DISCS 18Χ50Δ');
  });

  it('then the carton goes as before', () => {
    const facts = kilo(1.33, 26.6, ['GO ON Μπάρα Πρωτεΐνης Φιστίκι Καραμέλα 50g']);
    expect(shelfPack(wholeName('GO ON PR.CRIP ΜΠΑΡ.PENU&CAR.24Χ50Ρ', facts), 1.33, 26.6, facts.elsewhere)).toBe('GO ON PR.CRIP ΜΠΑΡ.PENU&CAR.50ΓΡ');
    const maggi = kilo(2.3, 17.96875, ['MAGGI Noodles Sweet & Sour 128g']);
    expect(shelfPack(wholeName('MAGGI MGASIA Noodles SweetAndSour 8x128gXM', maggi), 2.3, 17.96875, maggi.elsewhere)).toBe('MAGGI MGASIA Noodles SweetAndSour 128g');
  });
});

// Γαλαξίας' own figure (regular price / cost_per_unit) of 2026-12-24.
describe('trueSize: a size that the shop\'s own figure and another witness contradict', () => {
  const kilo = (price: number, perUnit: number, elsewhere: string[] = []) => ({ price, perUnit, measure: 'Κιλό', elsewhere });
  const each = (price: number, all: number, elsewhere: string[] = []) => ({ price, perUnit: price / all, measure: 'Τεμάχιο', elsewhere });

  it('an exact multiple is the pack nobody wrote', () => {
    expect(trueSize('Αλλατίνη Choco Bloom 35gr Οικογενειακή Συσκευασία', kilo(4.24, 20.190476))).toBe('Αλλατίνη Choco Bloom 6x35gr Οικογενειακή Συσκευασία');
    expect(trueSize('Αλλατίνη Φαρίνα 500gr Οικογενειακή Συσκευασία', kilo(2.06, 1.373333))).toBe('Αλλατίνη Φαρίνα 3x500gr Οικογενειακή Συσκευασία');
    expect(trueSize('SERENATA TWIN ΥΓΕΙΑΣ 30ΓΡ.3ΑΔΑ', kilo(1.55, 17.222222, ['Serenata Twin Γκοφρέτα Υγείας 3x30gr']))).toBe('SERENATA TWIN ΥΓΕΙΑΣ 3x30gr 3ΑΔΑ');
  });

  it('otherwise another store must state the same quantity', () => {
    const biscuits = 'DIGESTIVE Με Μαύρη Σοκολάτα (2x250g)x12';
    expect(trueSize(biscuits, kilo(3.98, 9.95, ['ΠΑΠΑΔΟΠΟΥΛΟΥ Μπισκότα Digestive Μαύρη Σοκολάτα 2x200g']))).toBe('DIGESTIVE Με Μαύρη Σοκολάτα 2x200g');
    expect(trueSize(biscuits, kilo(3.98, 9.95))).toBe(biscuits);
    expect(trueSize(biscuits, kilo(3.98, 9.95, ['ΠΑΠΑΔΟΠΟΥΛΟΥ Digestive 2x250g']))).toBe(biscuits);
    expect(trueSize('NESCAFÉ GOLD MOCHA 8x18g', kilo(3.5, 25.735294, ['Nescafe Gold Mocha 8x17g']))).toBe('NESCAFÉ GOLD MOCHA 8x17g');
  });

  it('left alone: the drained weight, a gift, the shop\'s blank, no figure', () => {
    for (const [name, facts] of [
      ['RIO MARE ΤΟΝΟΣ ΝΕΡΟΥ 2Χ160ΓΡ.', kilo(5.2, 23.214286, ['Rio Mare Τόνος Νερού 2x112g'])],
      ['GEISHA ΤΟΝΟΣ ΚΟΜΜΕΝΟΣ ΝΕΡΟΥ 2Χ160ΓΡ.', kilo(6.36, 28.392857, ['Geisha Τόνος Σε Νερό 2Χ160gr (Στρ.Βάρος 224gr)'])],
      ['ECHO +25ML Δ. ΚΡ.ΧΕΡΙΩΝ ΕΠΑΝΟΡΘ.ΣΩΛ.75ML', { price: 2.05, perUnit: 20.5, measure: 'Λίτρο' }],
      ['BARILLA ΜΑΚΑΡΟΝΙΑ Ν5 500ΓΡ', kilo(1.29, 1.29)],
      ['ΡΥΖΙ ΚΑΡΟΛΙΝΑ 500ΓΡ', { price: 1.29, perUnit: null, measure: null }],
    ] as const) expect(trueSize(name, facts), name).toBe(name);
  });

  it('pieces: the shop\'s count and another store\'s must agree', () => {
    expect(trueSize('LIBRESSE P/L NORMAL', each(3.04, 32, ['Libresse Σερβιετάκια Normal 32τεμ.']))).toBe('LIBRESSE P/L NORMAL 32ΤΕΜ.');
    expect(trueSize('LIBRESSE P/L NORMAL', each(3.04, 32, ['Libresse Σερβιετάκια Normal 30τεμ.']))).toBe('LIBRESSE P/L NORMAL');
    expect(trueSize('LIBRESSE P/L NORMAL', each(3.04, 32))).toBe('LIBRESSE P/L NORMAL');
    expect(trueSize('SEPTONA Χ3 ΜΩΡ/ΛΑ DERMASOFT FAMILY100ΤΕΜ', each(5.34, 300, ['Septona Μωρομάντηλα Dermasoft Family 3x100τεμ']))).toBe('SEPTONA Χ3 ΜΩΡ/ΛΑ DERMASOFT FAMILY 3x100ΤΕΜ');
    expect(trueSize('ΣΕΡΒΙΕΤΕΣ NORMAL 32', each(3.04, 32, ['Σερβιέτες 32τεμ.']))).toBe('ΣΕΡΒΙΕΤΕΣ NORMAL 32');
  });
});
