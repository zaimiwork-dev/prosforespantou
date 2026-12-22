import { describe, it, expect } from 'vitest';
import { netQuantity, parsePack, perUnitPrice, piecePrice, prettySize, sameNetSize, sizeConflict, sizeLinkAction, splitNameAndSize, storedSize, unitPrice } from './pack-info';

// €/κιλό-€/λίτρο — the shelf-label number. Names are real DB rows.
describe('unitPrice', () => {
  it('plain weights → €/κιλό', () => {
    expect(unitPrice('Lavazza Qualita Rossa Καφές Espresso Αλεσμένος 250γρ.', 6.05))
      .toEqual({ per: 'κιλό', value: 24.2 });
    expect(unitPrice('ΣΚΛΗΡΟ ΤΥΡΙ ΚΕΦΑΛΟΤΥΡΙ 400gr', 4.0)).toEqual({ per: 'κιλό', value: 10 });
  });

  it('multipack sizes multiply (6x400g = 2.4kg)', () => {
    expect(unitPrice('ΝΟΥΝΟΥ Kid Ρόφημα Γάλακτος Συμπυκνωμένο 6x400g', 6.15))
      .toEqual({ per: 'κιλό', value: 2.56 });
  });

  it('volumes → €/λίτρο, with decimal commas', () => {
    expect(unitPrice('ΔΕΛΤΑ μμμMilk Γάλα Υψηλής Παστερίωσης Ελαφρύ 1,5lt', 1.61))
      .toEqual({ per: 'λίτρο', value: 1.07 });
    expect(unitPrice('PALMOLIVE Plus Απορρυπαντικό Πιάτων Υγρό 750ml', 1.64))
      .toEqual({ per: 'λίτρο', value: 2.19 });
  });

  it('gift multibuys multiply a per-piece size ((9+3)×330ml = 3.96L)', () => {
    expect(unitPrice('Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)', 8.42))
      .toEqual({ per: 'λίτρο', value: 2.13 });
  });

  it('laundry doses beat volume (concentrates lie per-liter)', () => {
    expect(unitPrice('SKIP ΥΓΡΟ ΠΛΥΝΤ. ACTIVE CLEAN 70ΜΕΖ 3,5lt', 10.89))
      .toEqual({ per: 'μεζούρα', value: 0.16 });
  });

  it('diaper weight ranges are NOT pack sizes; falls to €/τεμ', () => {
    expect(unitPrice('Pampers Premium Care Πάνες Νο4 (9-14kg.) Jumbo Pack 52τεμ.', 13.49))
      .toEqual({ per: 'τεμ.', value: 0.26 });
  });

  it('sold-by-the-kilo names return the price as €/κιλό', () => {
    expect(unitPrice('ΓΚΟΥΝΤΑ ΦΡΑΤΖΟΛΑ ΓΕΡΜΑΝΙΑΣ ΤΟ ΚΙΛΟ', 8.9)).toEqual({ per: 'κιλό', value: 8.9 });
  });

  it('no quantity in the name → null', () => {
    expect(unitPrice('Μπύρα Fix Hellas Κουτί', 1.2)).toBeNull();
    expect(unitPrice(null, 1.2)).toBeNull();
  });

  it('tiny quantities are not nonsense (20x2γρ tea = 40g still honest)', () => {
    expect(unitPrice('Loyd Τσάι Αρωματικό Σε Πυραμίδες 20x2γρ.', 2.0))
      .toEqual({ per: 'κιλό', value: 50 });
  });
});

// Names are real rows from the live DB.
describe('parsePack', () => {
  it('N+M Δώρο multibuys (the Βεργίνα case — photo shows 1 can, price buys 12)', () => {
    expect(parsePack('Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)')).toEqual({ units: 12, via: 'gift' });
    expect(parsePack('COCA COLA ΚΟΥΤΙ 330ML(5+1)Δ')).toEqual({ units: 6, via: 'gift' });
  });

  it('gift wording wins over the multipack factor when both appear', () => {
    // 6-pack where the promo is "5+1 δώρο" — both say 6; gift is the parse source
    expect(parsePack('ΜΠΥΡΑ ΝΥΜΦΗ ΚΟΥΤΙ LAGER 6*330ML (5+1)ΔΩΡΟ')).toEqual({ units: 6, via: 'gift' });
  });

  it('NxSize multipacks', () => {
    expect(parsePack('ΗΒΗ Go Χυμός 4 Φρούτων 6x250ml')).toEqual({ units: 6, via: 'multipack' });
    expect(parsePack('Μινέρβα Χωριό Τοματοχυμός 2x500γρ.')).toEqual({ units: 2, via: 'multipack' });
    expect(parsePack('Μπισκότα Βρώμης Crunchy Dipped Σοκολάτα Γάλακτος 8x20g')).toEqual({ units: 8, via: 'multipack' });
    expect(parsePack('Loyd Τσάι Αρωματικό Φρούτα Του Δάσους Σε Πυραμίδες 20x2γρ.')).toEqual({ units: 20, via: 'multipack' });
  });

  it('piece counts (τεμ / ρολά)', () => {
    expect(parsePack('Pampers Premium Care Πάνες Νο4 (9-14kg.) Jumbo Pack 52τεμ.')).toEqual({ units: 52, via: 'count' });
    expect(parsePack('My Home Ποτήρι Νερού Αναψυκτικού Διαφανές 270ml 50 Τεμάχια')).toEqual({ units: 50, via: 'count' });
    expect(parsePack('SOFTEX Χαρτί Υγείας 12 ρολά')).toEqual({ units: 12, via: 'count' });
  });

  it('single items and weight ranges parse as null (no false positives)', () => {
    expect(parsePack('Μεβγάλ Γάλα Protein Μπανάνα 330ml')).toBeNull();
    expect(parsePack('Lavazza Qualita Rossa Καφές Espresso Αλεσμένος 250γρ.')).toBeNull();
    // "(9-14kg)" must not read as 9+14
    expect(parsePack('Πάνες Βρακάκι Nο5 (11-16kg.) Jumbo')).toBeNull();
    expect(parsePack(null)).toBeNull();
  });
});

describe('perUnitPrice', () => {
  it('divides and formats', () => {
    expect(perUnitPrice(8.42, 12)).toBe('0.70');
    expect(perUnitPrice(13.49, 52)).toBe('0.26');
  });
  it('rejects missing price or single unit', () => {
    expect(perUnitPrice(null, 12)).toBeNull();
    expect(perUnitPrice(8.42, 1)).toBeNull();
  });
});

// The card prints the size on its own line; the title must not keep a piece of it.
describe('splitNameAndSize', () => {
  it('peels a trailing size off the name', () => {
    expect(splitNameAndSize('ΔΕΛΤΑ Γάλα Φρέσκο Πλήρες 1lt')).toEqual({ title: 'ΔΕΛΤΑ Γάλα Φρέσκο Πλήρες', size: '1lt' });
    expect(splitNameAndSize('ΝΟΥΝΟΥ Kid Ρόφημα Γάλακτος Συμπυκνωμένο 6x400g')).toEqual({ title: 'ΝΟΥΝΟΥ Kid Ρόφημα Γάλακτος Συμπυκνωμένο', size: '6x400g' });
    expect(splitNameAndSize('Lurpak Βούτυρο Ανάλατο 225γρ.')).toEqual({ title: 'Lurpak Βούτυρο Ανάλατο', size: '225γρ' });
  });

  it('keeps weight and volume together when a name gives both (ice cream)', () => {
    expect(splitNameAndSize('ΕΠΙΛΟΓΗ ΜΟΥ ΠΑΓΩΤΟ ΞΥΛ ΒΑΝ.ΕΠΙΚ ΣΟΚ ΥΓΕΙΑΣ 3*80ΓΡ/110ML')).toEqual({
      title: 'ΕΠΙΛΟΓΗ ΜΟΥ ΠΑΓΩΤΟ ΞΥΛ ΒΑΝ.ΕΠΙΚ ΣΟΚ ΥΓΕΙΑΣ',
      size: '3*80ΓΡ/110ML',
    });
    expect(splitNameAndSize('Κρι Κρι Παγωτό Βανίλια 1,5kg / 3lt')).toEqual({ title: 'Κρι Κρι Παγωτό Βανίλια', size: '1,5kg/3lt' });
  });

  it('leaves the name whole when there is no size, a one-word title, or a weight range', () => {
    expect(splitNameAndSize('Αυγά Φρέσκα Μεσαία')).toEqual({ title: 'Αυγά Φρέσκα Μεσαία', size: null });
    expect(splitNameAndSize('Γάλα 1lt')).toEqual({ title: 'Γάλα 1lt', size: null });
    expect(splitNameAndSize('Pampers Πάνες Νο4 (9-14kg)').size).toBeNull();
    expect(splitNameAndSize(null)).toEqual({ title: '', size: null });
  });
});

describe('net size (persona test round 2, 2026-12-02)', () => {
  const kg = 'ΦΑΓΕ Total Γιαούρτι Στραγγιστό 2% Χωρίς λακτόζη 1kg';
  it('reads grams/millilitres, multipacks and gift packs', () => {
    expect(netQuantity(kg)).toEqual({ qty: 1000, per: 'κιλό' });
    expect(netQuantity('ΦΑΓΕ Total 3x200g')).toEqual({ qty: 600, per: 'κιλό' });
    expect(netQuantity('Βεργίνα Μπίρα Κουτί 330ml 5+1 Δώρο')).toEqual({ qty: 1980, per: 'λίτρο' });
    expect(netQuantity('Γάλα φρέσκο')).toBeNull();
  });
  it('a 1kg tub is not a 500g tub; unknown sizes are no opinion', () => {
    expect(sameNetSize(kg, 'ΦΑΓΕ TOTAL 2% 500ΓΡ.')).toBe(false);
    expect(sameNetSize(kg, 'Φάγε Total 1000gr')).toBe(true);
    expect(sameNetSize(kg, 'ΦΑΓΕ Total Στραγγιστό 2% Χωρίς Λακτόζη')).toBe(true);
    expect(sameNetSize('Γάλα 1lt', 'Γάλα 1L')).toBe(true);
  });
  it('a small weight beside a count may be one piece or all: the price of a piece (12-22)', () => {
    expect(unitPrice('Healthy Habits Bars 4τεμ 35gr', 3.52)).toEqual({ per: 'τεμ.', value: 0.88 });
    expect(unitPrice('Whiskas Duo Υγρή Τροφή Γάτας 12τεμ 85gr', 6.78)).toEqual({ per: 'τεμ.', value: 0.57 });
    expect(unitPrice('Γιαούρτι Στραγγιστό 2% 170gr 3τεμ', 2.53)).toEqual({ per: 'τεμ.', value: 0.84 });
    // Totals stay per kilo, and so do coffee and what the store writes with an x.
    expect(unitPrice('Alfa Τορτίγια 6τεμ 370gr', 1.73)).toEqual({ per: 'κιλό', value: 4.68 });
    expect(unitPrice('Kinder Σοκολάτα 200gr 16τεμ', 2.99)).toEqual({ per: 'κιλό', value: 14.95 });
    expect(unitPrice('Lavazza Κάψουλες Espresso Crema 57gr 10τεμ', 4.26)).toEqual({ per: 'κιλό', value: 74.74 });
    expect(unitPrice('Τηγανόψωμο Ευβοίας (2 τμχ Χ 225γρ)', 3.35)).toEqual({ per: 'κιλό', value: 7.44 });
    expect(unitPrice('Sheba Φακελάκι 4τεμ x 85gr', 3.4)).toEqual({ per: 'κιλό', value: 10 });
  });
  it('toilet paper in «τεμ.» is priced per roll (round 4)', () => {
    expect(unitPrice('SOFTEX Classic Cotton Χαρτί Υγείας 3 Φύλλων 8τεμ 624g', 2.77)).toEqual({ per: 'ρολό', value: 0.35 });
    expect(unitPrice('ZEWA Χαρτί Κουζίνας 2 τεμ.', 2.4)).toEqual({ per: 'ρολό', value: 1.2 });
  });

  it('capsules are pieces and rolls are priced per roll', () => {
    expect(unitPrice('ARIEL Pods Big One Alpine 21 κάψουλες', 9.98)).toEqual({ per: 'τεμ.', value: 0.48 });
    expect(unitPrice('CARE Χαρτί Υγείας 4 Φύλλα 16 Ρολά 1.968kg', 5.52)).toEqual({ per: 'ρολό', value: 0.35 });
  });

  // Persona round 6 (12-07).
  it('packs × pieces count every piece; tiny pieces are priced per 100', () => {
    // Lidl wipes 3×54 at 2,15 € showed 0,72 €/τεμ. — the price of one pack.
    expect(unitPrice('BABYCARE Μωρομάντηλα Sensitive Plus Triple Pack 3 x 54 τεμ.', 2.15)).toEqual({ per: '100 τεμ.', value: 1.33 });
    expect(unitPrice('Babycare Sensitive Plus Μωρομάντηλα 3x54τεμ.', 2.64)).toEqual({ per: '100 τεμ.', value: 1.63 });
    expect(unitPrice('BabyCare Sensitive Plus Μωρομάντηλα TRIPLE PACK 162 τεμαχίων (3X54)', 2.22)).toEqual({ per: '100 τεμ.', value: 1.37 });
    expect(unitPrice('Babycare Family Μωρομάντηλα Karite 90τεμ.', 1.49)).toEqual({ per: '100 τεμ.', value: 1.66 });
    expect(unitPrice('Pampers Premium Care Νο4 (9-14kg) 2x52τεμ', 26)).toEqual({ per: 'τεμ.', value: 0.25 });
  });

  it('My Market\'s «8άρι» / «18άρι» are rolls, not kilos (persona round 8, Γιώργος)', () => {
    expect(unitPrice('Kleenex Capitonne Χαρτί Υγείας 18άρι 1,268kg', 8.9)).toEqual({ per: 'ρολό', value: 0.49 });
    expect(unitPrice('Softex Silk Χαρτί Υγείας 3 φύλλων 8άρι 0,760kg', 3.75)).toEqual({ per: 'ρολό', value: 0.47 });
    expect(unitPrice('Zewa Χαρτί Κουζίνας 2άρι', 2.4)).toEqual({ per: 'ρολό', value: 1.2 });
    // not paper: «3άρι» elsewhere stays what it was
    expect(unitPrice('Παξιμάδια Κρίθινα 3άρι 600g', 3)?.per).toBe('κιλό');
  });

  it('wet toilet paper is not rolls', () => {
    expect(unitPrice('Zewa Sensitive Υγρό Χαρτί Υγείας 42τεμ', 1.96)).toEqual({ per: '100 τεμ.', value: 4.67 });
    expect(unitPrice('SOFTEX Classic Cotton Χαρτί Υγείας 3 Φύλλων 8τεμ 624g', 2.77)?.per).toBe('ρολό');
  });

  it('«21Mεζ» with a Latin M counts 21 capsules', () => {
    // Fell back to the catalogue's 29 capsules: 0,34 €/τεμ. beside 0,48 at Σκλαβενίτης.
    expect(unitPrice('Ariel Big One Απορρυπαντικό Πλυντηρίου Ρούχων Κάψουλες Alpine 21Mεζ', 9.95)).toEqual({ per: 'τεμ.', value: 0.47 });
    expect(unitPrice('Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων Spring Fresh 52mez', 12.48)).toEqual({ per: 'μεζούρα', value: 0.24 });
  });
});

describe('piecePrice (owner 2026-12-03: per piece in small letters)', () => {
  const piece = (name: string, price: number) => piecePrice(name, price, unitPrice(name, price));

  it('prices one can, bottle or bar of a pack', () => {
    expect(piece('Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)', 8.42)).toEqual({ units: 12, value: 0.7 });
    expect(piece('ΑΜΣΤΕΛ Μπίρα 6x330ml', 5.4)).toEqual({ units: 6, value: 0.9 });
    expect(piece('ΖΑΓΟΡΙ Νερό 6x1,5lt', 1.98)).toEqual({ units: 6, value: 0.33 });
    expect(piece('LACTA Σοκολάτα 4x100g', 4.4)).toEqual({ units: 4, value: 1.1 });
  });

  it('«5x330ml +1 Δώρο» is six cans (persona test r3)', () => {
    expect(piece('ΦΙΞ Ελλάς Μπίρα Lager 5x330ml +1 Δώρο', 5.4)).toEqual({ units: 6, value: 0.9 });
    expect(unitPrice('ΦΙΞ Ελλάς Μπίρα Lager 5x330ml +1 Δώρο', 5.4)).toEqual({ per: 'λίτρο', value: 2.73 });
    expect(piece('ΦΙΞ Ελλάς Μπίρα Lager 3x500ml +1 Δώρο', 4.42)).toEqual({ units: 4, value: 1.11 });
    expect(piece('Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)', 8.42)).toEqual({ units: 12, value: 0.7 });
    expect(piece('FIX Μπύρα 5% Vol. 8x330 ml', 8.69)).toEqual({ units: 8, value: 1.09 });
  });

  it('says nothing for one piece, or when the small line is already per piece', () => {
    expect(piece('ΦΑΓΕ Total 2% 500g', 2.97)).toBeNull();
    expect(piece('ARIEL Pods Big One Alpine 21 κάψουλες', 9.98)).toBeNull(); // €/τεμ. already
    expect(piece('CARE Χαρτί Υγείας 16 Ρολά 1.968kg', 5.52)).toBeNull(); // €/ρολό already
    expect(piece('SKIP Υγρό 3x20μεζ', 12)).toBeNull(); // per wash is the one to compare
    expect(piecePrice('ΑΜΣΤΕΛ Μπίρα 6x330ml', 5.4, null)).toBeNull();
    expect(piece('SOFTEX Classic Χαρτομάντιλα Γραφείου 100τεμ 126g', 1.47)).toBeNull(); // 0,01 € a tissue
  });
});

describe('mapping-audit formats (12-06)', () => {
  it('reads a volume with a piece count as volume per piece, a weight as the total', () => {
    expect(sameNetSize('Τσίκι Σόδα Ροδάκινο 6x330ml', 'Τσίκι Σόδα Ροδάκινο 330ml (6τεμ)')).toBe(true);
    expect(netQuantity('Ferrero Rocher 24τεμ 300g')).toEqual({ qty: 300, per: 'κιλό' });
    expect(unitPrice('Τσίκι Σόδα 330ml (6τεμ)', 3.9)).toEqual({ per: 'λίτρο', value: 1.97 });
  });
  it('«1.480ml» is a thousands dot', () => {
    expect(sameNetSize('Omino Bianco Υγρό 37μεζ 1.480ml', 'Omino Bianco Υγρό 37mez. 1,48lt.')).toBe(true);
    expect(netQuantity('Γάλα 1,5lt')).toEqual({ qty: 1500, per: 'λίτρο' });
  });
});

describe('size readings (mapping audit, 12-06)', () => {
  it('matches the same pack written different ways', () => {
    expect(sameNetSize('Trata Τόνος Καπνιστός 80g x 3', 'TRATA ΤΟΝΟΣ ΚΑΠΝΙΣΤΟΣ 3*80ΓΡ')).toBe(true);
    expect(sameNetSize('Nestle Fitness Μπάρες Cappuccino 4x23.5gr', 'Nestle Fitness Bars Cappuccino 4τεμ 23,5gr')).toBe(true);
    expect(sameNetSize('Μisko Σπαγγετίνη Νο10 500gr x4τμχ', 'MISKO ΝΟ10 ΟΙΚΟΓ.ΣΥΣΚΕΥΑΣΙΑ 4*500ΓΡ')).toBe(true);
    expect(sameNetSize('Omino Bianco Υγρό 37μεζ 1,480ml', 'OMINO BIANCO ΥΓΡΟ 1.48L')).toBe(true);
  });
  it('still tells real sizes apart', () => {
    expect(sameNetSize('Amita Φρουτοποτό Βύσσινο 1lt', 'Amita Φρουτοποτό Βύσσινο 1,5lt.')).toBe(false);
    expect(sameNetSize('Noxzema Roll-On 50ml.', 'Noxzema Roll-On 75ml.')).toBe(false);
    expect(sameNetSize('ΦΑΓΕ Total 2% 1kg', 'ΦΑΓΕ Total 2% 500g')).toBe(false);
    expect(sameNetSize('ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Πλήρες 400g', 'Νουνού Γάλα Συμπυκνωμένο 6x400γρ.')).toBe(false);
  });
});

describe('no contents: nappies and containers (round 6, per-kilo sort)', () => {
  it('nappies go per piece, never per kilo of the baby', () => {
    expect(unitPrice('Pampers Premium Care πάνα Μέγεθος 3 (6kg-10kg) - 78 Πάνες', 17.23)).toEqual({ per: 'τεμ.', value: 0.22 });
    expect(unitPrice('PAMPERS Πάνες βρακάκι Μαγιό Μωρού Splashers Νο5-6 14kg+ 10 Τεμάχια', 6.22)).toEqual({ per: 'τεμ.', value: 0.62 });
    expect(unitPrice('Babylino Sensitive Extra Large Plus Πάνες N.7 15kg+ 36τεμ', 10.39)).toEqual({ per: 'τεμ.', value: 0.29 });
    // the product record's «1,319 kg» is no help either
    expect(unitPrice('Pampers Premium Care πάνα Μέγεθος 1 (2kg-5kg) - 72 Πάνες 1,319 kg', 13.89)).toEqual({ per: 'τεμ.', value: 0.19 });
  });
  it('a cup or a food box states a capacity, not contents', () => {
    expect(unitPrice('OKI DOKI Crystal Ποτήρια Διάφανα 430ml 36τεμ', 1.6)).toEqual({ per: '100 τεμ.', value: 4.44 });
    expect(unitPrice('Chef Basics Φαγητοδοχείο Παραλληλόγραμμο 1600ml', 6.01)).toBeNull();
    expect(unitPrice('Ready2U Καρότσι Λαικής 33lt', 8.9)).toBeNull();
    expect(unitPrice('Bic Καλσόν Panty Slim & Support 40L Honey', 5.29)).toBeNull();
  });
  it('keeps the contents of what comes with a gift glass, and of «πανάκια» or beeswax cream', () => {
    expect(unitPrice("Hendrick's Τζιν 700ml Δώρο Ποτήρι", 36.96)).toEqual({ per: 'λίτρο', value: 52.8 });
    expect(unitPrice('WYBOROWA Βότκα 700ml +Ποτήρι Δώρο', 14)).toEqual({ per: 'λίτρο', value: 20 });
    expect(unitPrice('Le Petit Marseillais Κρέμα Χεριών Καραμέλα Αλάτι & Κερί Μέλισσας 75ml', 3)).toEqual({ per: 'λίτρο', value: 40 });
    expect(unitPrice('Άλτις Ελαιόλαδο Κλασσικό Δοχείο 3lt', 21)).toEqual({ per: 'λίτρο', value: 7 });
    expect(unitPrice('Soupline Μαλακτικά Πανάκια Στεγνωτηρίου Mistral 20τεμ.', 3)).toEqual({ per: 'τεμ.', value: 0.15 });
  });
});

describe('prettySize (round 6: the same pack written three ways)', () => {
  it('writes every store the same way', () => {
    expect(prettySize('3Χ200ΓΡ')).toBe('3×200g');
    expect(prettySize('3x200gr')).toBe('3×200g');
    expect(prettySize('3*200g')).toBe('3×200g');
    expect(prettySize('600g')).toBe('600g');
    expect(prettySize('1.5LT')).toBe('1,5lt');
    expect(prettySize('1,5L')).toBe('1,5lt');
    expect(prettySize('500ML')).toBe('500ml');
    expect(prettySize('1ΚΙΛΟ')).toBe('1kg');
    expect(prettySize('6x330ml')).toBe('6×330ml');
    expect(prettySize('52ΤΕΜ')).toBe('52τεμ.');
  });
  it('keeps a thousands dot and what it does not know', () => {
    expect(prettySize('1.480ml')).toBe('1.480ml');
    expect(prettySize('Νο4')).toBe('Νο4');
    expect(prettySize(null)).toBeNull();
  });
});

// Wrong-size links (audit 2026-12-13): an offer linked to a Product of another
// pack size. Names are real DB rows.
describe('sizeConflict', () => {
  const p = (name: string, unitInfo: string | null = null) => ({ name, unitInfo });

  it('real wrong links conflict', () => {
    expect(sizeConflict('Parodontax Καθημερινή Προστασία Οδοντόκρεμα 500ml', p('Parodontax Οδοντόκρεμα Καθημερινή Προστασία 560ml')).conflict).toBe(true);
    expect(sizeConflict('TOTAL Γιαούρτι Στραγγιστό 2% 1kg', p('TOTAL Γιαούρτι Στραγγιστό 2% 3x200g')).conflict).toBe(true);
    expect(sizeConflict('ΓΙΩΤΗΣ ΜΙΓΜΑ ΓΙΑ MUFFINS 500ΓΡ.', p('Γιώτης Μίγμα για Muffins 300g')).conflict).toBe(true);
    expect(sizeConflict('NUTRI VALLEY ΑΦΡΑΤ.ΓΚΟΦΡ.ΦΑΚΗ 135ΓΡ.', p('Nutri Valley Αφράτες Γκοφρέτες Φακή Minions Cr. Pillows 375ΓΡ')).conflict).toBe(true);
    expect(sizeConflict('Le Petit Marseillais Αφρόλουτρο 250ml', p('Le Petit Marseillais Αφρόλουτρο 300ml')).conflict).toBe(true);
  });

  it('leaflet case packs against a single unit conflict', () => {
    expect(sizeConflict("HELLMANN'S ΑΠΑΛΗ ΜΟΥΣΤΑΡΔΑ 12X250 ΓΡ", p("Hellmann's Απαλή Μουστάρδα, 250 g")).conflict).toBe(true);
    expect(sizeConflict('KNORR ΣΠΙΤΙΚΟΣ ΖΩΜΟΣ ΚΟΤΑΣ 8Χ112 ΓΡ', p('Knorr Σπιτικός Ζωμός Κότας 4 Μερίδες, 112 g')).conflict).toBe(true);
    expect(sizeConflict('FRISKIES FUNTASTIX 6x175g', p('Friskies Funtastix 175gr')).conflict).toBe(true);
  });

  it('approximate / sold-by-weight is no conflict', () => {
    expect(sizeConflict('ΑΒ ΒΙΟ Αχλάδια ~800 γρ', p('ΑΒ ΒΙΟ Αχλάδια', '1 kg')).conflict).toBe(false);
    expect(sizeConflict('BIOGRECO Κοτόπουλο Φιλέτο περίπου 580 γρ', p('Biogreco Κοτόπουλο Φιλέτο', '350 g')).conflict).toBe(false);
  });

  it('canned: net vs drained weight of the same can is no conflict', () => {
    expect(sizeConflict('RIO mare Τόνος σε Ελαιόλαδο 160g', p('Rio Mare Τόνος σε Ελαιόλαδο 104ΓΡ')).conflict).toBe(false);
    expect(sizeConflict('TRATA ΤΟΝΟΣ ΝΕΡΟΥ 2Χ160ΓΡ.', p('Trata Τόνος Νερού 2X112 gr')).conflict).toBe(false);
    expect(sizeConflict('RIO mare Τόνος al Naturale 2x160g', p('Rio Mare Τόνος σε Νερό 2 x 112 g')).conflict).toBe(false);
    // …but a different number of cans is still a conflict
    expect(sizeConflict('RIO mare Τόνος σε Ελαιόλαδο 2x160g', p('Rio Mare Τόνος σε Ελαιόλαδο 104ΓΡ')).conflict).toBe(true);
  });

  it('same pack written differently is no conflict', () => {
    expect(sizeConflict('PEPSI TWIST 6ΑΔΑ SLEEK ΚΟΥΤΙ 330ML', p('Pepsi Twist 6x330ml')).conflict).toBe(false);
    expect(sizeConflict('MISKO Σπαγγέτι Νο6 2x500g', p('Misko Σπαγγέτι Νο6 500gr x2τμχ', '2.13€/κιλ')).conflict).toBe(false);
    expect(sizeConflict('Endless GoodMood Χαρτί Υγείας 62gr 2φυλλο 8 ρολά', p('Endless GoodMood Χαρτί Υγείας 2φυλλο 8x62gr')).conflict).toBe(false);
    expect(sizeConflict('AROMATICS Αφρόλουτρο 2Χ650ml', p('Aromatics Αφρόλουτρο 650ml x2 Family Pack')).conflict).toBe(false);
    expect(sizeConflict('SERENATA TWIN ΥΓΕΙΑΣ 30ΓΡ.3ΑΔΑ', p('Serenata Twin Υγείας 3x30gr')).conflict).toBe(false);
  });

  it('same piece count with a small weight difference is no conflict', () => {
    expect(sizeConflict('Starbucks Veranda Blend 18 κάψουλες καφέ 101g', p('Starbucks Veranda Blend Κάψουλες 18τεμ 94gr')).conflict).toBe(false);
  });

  it('junk unitInfo (a unit price, or under 5 ml) is ignored', () => {
    expect(sizeConflict('Parodontax Οδοντόκρεμα 500ml', p('Parodontax Οδοντόκρεμα', '1 ml')).conflict).toBe(false);
    expect(sizeConflict('Misko Μακαρόνια 500g', p('Misko Μακαρόνια', '2.13€/κιλ')).conflict).toBe(false);
    expect(sizeConflict('Ελαιόλαδο Κορωνέικη 1lt', p('Ελαιόλαδο Κορωνέικη', '1.97€/λιτ')).conflict).toBe(false);
    // a sane unitInfo does count when the name states no size
    expect(sizeConflict('Parodontax Οδοντόκρεμα 500ml', p('Parodontax Οδοντόκρεμα', '560 ml')).conflict).toBe(true);
    // «2 Pack», «(6TEM)», typos in the unit and cut-off names are not sizes
    expect(sizeConflict('Colgate Οδοντόκρεμα 2 Pack 100ml.', p('Colgate Οδοντόκρεμα 2x100ml.')).conflict).toBe(false);
    expect(sizeConflict('HENNINGER Μπίρα 6x330ml', p('Henninger Μπιρα κουτι 330ml (6TEM)')).conflict).toBe(false);
    expect(sizeConflict('Knorr Ζωμός Κότας 4x28kg', p('Knorr Ζωμός Κότας 4x28γρ.', '112 g')).conflict).toBe(false);
    expect(sizeConflict('Persil Υγρό 14μεζ 700lt', p('Persil Υγρό 700ml')).conflict).toBe(false);
  });

  it('nappies: kg is the baby, not the pack', () => {
    expect(sizeConflict('Pampers Active Baby Πάνες Νο4 72 τεμ', p('Pampers Active Baby (2kg-5kg) - 72 Πάνες', '1,319 kg')).conflict).toBe(false);
  });

  it('no size on either side, or different kinds, is no opinion', () => {
    expect(sizeConflict('Φέτα ΠΟΠ', p('Φέτα ΠΟΠ 400g')).conflict).toBe(false);
    expect(sizeConflict('Ζάχαρη 1kg', p('Ζάχαρη')).conflict).toBe(false);
    expect(sizeConflict('Γάλα 1lt', p('Γάλα 1kg')).conflict).toBe(false);
  });
});

describe('sizeLinkAction', () => {
  it('allows without a conflict, refuses name-based links, only logs GTIN-proven ones', () => {
    expect(sizeLinkAction(false, false)).toBe('allow');
    expect(sizeLinkAction(true, false)).toBe('allow');
    expect(sizeLinkAction(false, true)).toBe('refuse');
    expect(sizeLinkAction(true, true)).toBe('log');
  });
});

describe('storedSize', () => {
  it('keeps a size, never an old price per kilo', () => {
    expect(storedSize('650 g')).toBe('650 g');
    expect(storedSize(' 1,5 lt ')).toBe('1,5 lt');
    expect(storedSize('13.25€/κιλ')).toBeNull();
    expect(storedSize('0.069€/μεζ')).toBeNull();
    expect(storedSize('-')).toBeNull();
    expect(storedSize(null)).toBeNull();
  });
});

describe('kilos as the stores write them (2026-12-22)', () => {
  it('a Greek Κ, «kgr», «κιλού»', () => {
    for (const n of ['Ρύζι 1Κg', 'Ρύζι 1kgr', 'Ρύζι 1 κιλού', 'Ρύζι 1κιλό']) expect(netQuantity(n), n).toEqual({ qty: 1000, per: 'κιλό' });
    expect(netQuantity('Πατάτες 2,5ΚGR')).toEqual({ qty: 2500, per: 'κιλό' });
  });
  it('«12» then the bare word «Κιλό» is not 12 kg', () => {
    expect(unitPrice('Tortillas 320gx12 Κιλό', 1.8)).not.toEqual({ per: 'κιλό', value: 0.15 });
  });
  it('a bare unit word on the product record is not its size', () => {
    for (const t of ['Κιλό', 'Λίτρο', 'Τεμάχιο', 'Κάθε συσκευασία']) expect(storedSize(t), t).toBeNull();
    expect(storedSize('Το κιλό')).toBe('Το κιλό');
  });
});
