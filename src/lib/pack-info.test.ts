import { describe, it, expect } from 'vitest';
import { shownSize, countAfterSize, eggCount, nameBeside, netQuantity, packAtEnd, parsePack, perUnitPrice, piecePrice, prettySize, sameNetSize, sameTin, sameTotalWeight, sizeConflict, sizeLinkAction, splitNameAndSize, storedSize, tinNote, unitPrice } from './pack-info';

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

  it('a size with something added is one size, an age is not part of it', () => {
    expect(splitNameAndSize('Pantene Σαμπουάν Αναδόμησης 400+100 ml')).toEqual({ title: 'Pantene Σαμπουάν Αναδόμησης', size: '400+100ml' });
    expect(splitNameAndSize('ΑΒ ΕΠΙΛΟΓΗ Γύρος Χοιρινός με Sauce 350g + 50g')).toEqual({ title: 'ΑΒ ΕΠΙΛΟΓΗ Γύρος Χοιρινός με Sauce', size: '350g+50g' });
    expect(splitNameAndSize("L'OREAL Κρέμα Ημέρας 55+ 50 ml")).toEqual({ title: "L'OREAL Κρέμα Ημέρας 55+", size: '50ml' });
  });

  it('leaves the name whole when there is no size, a one-word title, or a weight range', () => {
    expect(splitNameAndSize('Αυγά Φρέσκα Μεσαία')).toEqual({ title: 'Αυγά Φρέσκα Μεσαία', size: null });
    expect(splitNameAndSize('Γάλα 1lt')).toEqual({ title: 'Γάλα 1lt', size: null });
    expect(splitNameAndSize('Pampers Πάνες Νο4 (9-14kg)').size).toBeNull();
    expect(splitNameAndSize(null)).toEqual({ title: '', size: null });
  });
});

describe('«400+100 ml»: the unit once', () => {
  it('is 500 ml, not 100', () => {
    expect(netQuantity('Pantene Σαμπουάν Αναδόμησης 400+100 ml')).toEqual({ qty: 500, per: 'λίτρο' });
    expect(unitPrice('Mimikos Φιλέτο Στήθος Κοτόπουλο Ελληνικό Νωπό 650+130γρ. Δώρο', 7.8)).toEqual({ per: 'κιλό', value: 10 });
    expect(sameNetSize('Mimikos Φιλέτο Στήθος 650+130γρ. Δώρο', 'ΜΙΜΙΚΟΣ Φιλέτο Στήθος 650g + 130g Δώρο')).toBe(true);
    expect(netQuantity('Nivea Κρέμα Ημέρας 55+ 50ml')).toEqual({ qty: 50, per: 'λίτρο' });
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
  it('ice on a stick: «3τμχ 360ml» is what the three hold together (Market In, 12-25)', () => {
    const sticks = 'ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Παγωτό Ξυλάκι Βανίλια Σοκολάτα 3τμχ 360ml';
    expect(unitPrice(sticks, 1.99)).toEqual({ per: 'λίτρο', value: 5.53 });
    expect(netQuantity(sticks)).toEqual({ qty: 360, per: 'λίτρο' });
    expect(netQuantity('Παγωτό Πύραυλοι Vulcano 4Χ140ml')).toEqual({ qty: 560, per: 'λίτρο' });
    expect(netQuantity('Παγωτό Χωνάκι 6τεμ 120ml')).toEqual({ qty: 720, per: 'λίτρο' });
    expect(netQuantity('Coca Cola 6τεμ 330ml')).toEqual({ qty: 1980, per: 'λίτρο' });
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
    // The same shelf, the same words (persona test r9).
    expect(unitPrice('SANITAS Σακούλες Απορριμμάτων Αρωματικές Μικρές 46x56cm 30τεμ', 0.99)).toEqual({ per: 'τεμ.', value: 0.03 });
    expect(unitPrice('Sanitas Flex Σακούλες Απορριμμάτων 30lt 10τεμ', 1.49)).toEqual({ per: 'τεμ.', value: 0.15 });
    expect(unitPrice('Always Dailies Σερβιετάκια 50τεμ', 4.02)).toEqual({ per: 'τεμ.', value: 0.08 });
    expect(unitPrice('Septona Ωτοκαθαριστές Βιοδιασπώμενοι Σακουλάκι 100τεμ', 0.49)).toEqual({ per: '100 τεμ.', value: 0.49 });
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
  it('buckets, kettles, bowls and jars have no price per litre (2026-12-24)', () => {
    for (const n of ['ΝΕΙΛΟΣ Κουβάς Oβάλ 15L', 'CONCEPTUM Βραστήρας Inox 1.8lt', 'Μπωλ Σαλάτας Μεγάλο 2Lt', 'Et Plast Λεκάνη Νείλος 15 lt',
      'Δοχείο φαγητού γυάλινο με καπάκι ασφαλείας 1018ml', 'QUATTRO STAGIONI Βάζο 1lt 1 Τεμάχιο', 'Κούπα 330ML',
      'SAVIO Μπουκάλι Νερού Γυάλινο 1lt', 'GLOW & BEAUTY Θερμός με Χερούλι 900ml']) expect(unitPrice(n, 5), n).toBeNull();
    expect(unitPrice('Tessera Σκεύος Φαγητού Με Καπάκι 750ml 5τμχ', 2)).toEqual({ per: 'τεμ.', value: 0.4 });
  });
  it('what is kept in them, or made for them, still has one', () => {
    for (const n of ['HARPIC Υγρό Καθαριστικό Λεκάνης 750ml', 'KLINEX Power Foam Αφρός για Λεκάνη & Μπάνιο 750ml', 'Dill Διαλυτικό Αλάτων Βραστήρα 750ml.',
      'ΡΗΓΑΣ ΚΟΥΠΑ Nico Lazaridi Ερυθρός Οίνος 750ml', 'Kyknos Μαγιονέζα Γυάλινο Βάζο 750ml', 'Life Χυμός Μπουκάλι 750ml',
      'STR8 Σετ Eau De Toilette 750ml & Θερμός']) expect(unitPrice(n, 3), n).toEqual({ per: 'λίτρο', value: 4 });
    expect(unitPrice('ΟΛΥΜΠΟΣ ΓΙΑΟΥΡΤΙ ΣΤΡΑΓΓΙΣΤΟ 5% ΚΟΥΒΑΣ 5 KG', 20)).toEqual({ per: 'κιλό', value: 4 });
    expect(unitPrice('ΜΕΒΓΑΛ Φέτα Π.Ο.Π Τάπερ 400g', 4)).toEqual({ per: 'κιλό', value: 10 });
  });
  it('keeps the contents of what comes with a gift glass, and of «πανάκια» or beeswax cream', () => {
    expect(unitPrice("Hendrick's Τζιν 700ml Δώρο Ποτήρι", 36.96)).toEqual({ per: 'λίτρο', value: 52.8 });
    expect(unitPrice('WYBOROWA Βότκα 700ml +Ποτήρι Δώρο', 14)).toEqual({ per: 'λίτρο', value: 20 });
    expect(unitPrice('Le Petit Marseillais Κρέμα Χεριών Καραμέλα Αλάτι & Κερί Μέλισσας 75ml', 3)).toEqual({ per: 'λίτρο', value: 40 });
    expect(unitPrice('Άλτις Ελαιόλαδο Κλασσικό Δοχείο 3lt', 21)).toEqual({ per: 'λίτρο', value: 7 });
    expect(unitPrice('Soupline Μαλακτικά Πανάκια Στεγνωτηρίου Mistral 20τεμ.', 3)).toEqual({ per: 'τεμ.', value: 0.15 });
  });
});

describe('no contents: machines, towels, paper (2026-12-24)', () => {
  it('no price per litre for a machine or a bag, none per kilo for what is not sold by weight', () => {
    for (const n of ['MARGARIT Φούρνος Μικροκυμάτων Λευκός 700W 20L', 'Terra Air Fryer 10lt 2600W', 'FINO FOODBAGS MEDIUM 4L 50P', 'GLOW & BEAUTY Home Coffee Mug Ανοξείδωτο Μπλε 400ml',
      'Pal Ταψί Στρογγυλό Αντικολλητικό Νο 30 (600ΓΡ)', 'Pierre Cardin Πετσέτα Χεριών Βαμβάκι 600gr 30x50cm', 'E-PAPER Χαρτί Φωτοτυπικό Α4 80g 500 φύλλα', 'Cecotec Σίδερο Ατμού IronHero 210g/min Force 2600W', 'Γαλοπούλα Γαλλίας Νωπή έως 4kg Τυποποιημένη']) {
      expect(unitPrice(n, 10), n).toBeNull();
    }
    expect(unitPrice('Tesa Άγκιστρο Καρφί Έως 1kg 2τεμ', 10)).toEqual({ per: 'τεμ.', value: 5 });
  });

  it('but for what is cooked in them, or cleans them', () => {
    expect(unitPrice('ALFA ΚΙΧΙ ΤΑΨΙ ΠΡΑΣΟ 800ΓΡ.', 8)).toEqual({ per: 'κιλό', value: 10 });
    expect(unitPrice('Turci Spray Airfryer Τρούφα 180ml', 1.8)).toEqual({ per: 'λίτρο', value: 10 });
    expect(unitPrice('Μείγμα Λαχανικών για Τηγάνι 500g', 2)).toEqual({ per: 'κιλό', value: 4 });
    expect(unitPrice('Finish Καθαριστικό Πλυντηρίου Πιάτων 250ml', 2.5)).toEqual({ per: 'λίτρο', value: 10 });
  });

  it('reads a pack in brackets: «(5Χ75)ΓΡ.»', () => {
    expect(netQuantity('ORIENTAL EXPRESS ΝΟΥΝΤΛΣ EXPRESS ΟΙΚΟΓΕΝ.(5Χ75)ΓΡ.')).toEqual({ qty: 375, per: 'κιλό' });
    expect(sameNetSize('ORIENTAL EXPRESS ΝΟΥΝΤΛΣ EXPRESS ΟΙΚΟΓΕΝ.(5Χ75)ΓΡ.', 'ORIENTAL EXPRESS Noodles Οικογενειακά 375g')).toBe(true);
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
  it('My Market’s «1,480ml» is 1480 ml, its «0,504gr» of paper 504 g', () => {
    for (const [from, to] of [
      ['1.480ml', '1480ml'], ['1,480ml', '1480ml'], ['0,504gr', '504g'], ['1,248gr', '1248g'], ['2,990 ml', '2990ml'], ['1.968kg', '1,968kg'], ['2.250lt', '2,250lt'],
    ]) expect(prettySize(from), from).toBe(to);
    expect(prettySize('0,0176gr')).toBeNull();
    for (const t of ['1,5g', '5×0,3g', '20×1,6g', '0,5g']) expect(prettySize(t), t).toBe(t);
  });
  it('under one kilo or litre in g and ml, as the other stores say it', () => {
    for (const [from, to] of [
      ['0,7LT', '700ml'], ['0,70lt', '700ml'], ['0.75L', '750ml'], ['0,5λτ', '500ml'], ['6x0,33lt', '6×330ml'], ['0.220kg', '220g'], ['0,256kg', '256g'], ['0,05lt', '50ml'], ['~0,650kg', '~650g'],
    ]) expect(prettySize(from), from).toBe(to);
    for (const t of ['10,5lt', '1,5lt', '20kg']) expect(prettySize(t), t).toBe(t);
  });
  it('keeps what it does not know', () => {
    expect(prettySize('Νο4')).toBe('Νο4');
    expect(prettySize(null)).toBeNull();
  });
});

// Wrong-size links (audit 2026-12-13): an offer linked to a Product of another
// pack size. Names are real DB rows.
describe('one of several packs (2026-12-24)', () => {
  it('has no price per kilo: which pack the shopper takes is not known', () => {
    for (const n of ['Mars / Snickers / Twix 135g / 150g / 150g', 'Αλλαντικά 70g, 90g, 100g', 'My Kouzina Κοκκινόψαρα Ακέφαλα 300gr / 500gr Κατεψυγμένα FAO27', 'KINDER Bueno 5x43g / 5x39g']) {
      expect(unitPrice(n, 4)?.per === 'κιλό').toBe(false);
    }
  });
  it('one size said twice still has one', () => {
    expect(unitPrice('Παγωτό 3*80ΓΡ/110ML', 4.8)).toEqual({ per: 'κιλό', value: 20 });
    expect(unitPrice('Φέτες 2x100g/200g', 2)).toEqual({ per: 'κιλό', value: 10 });
  });
});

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

describe('Greek and Latin letters in one unit (2026-12-24)', () => {
  it('is the unit the shopper reads', () => {
    expect(netQuantity('ΚΡΑΣΙ ΛΕΥΚΟ 500\u039cL')).toEqual({ qty: 500, per: 'λίτρο' });  // Greek Μ
    expect(netQuantity('ΧΥΜΟΣ 1L\u03a4')).toEqual({ qty: 1000, per: 'λίτρο' });         // Greek Τ
    expect(parsePack('Υποσέντονα 25 \u0054εμάχια')).toEqual({ units: 25, via: 'count' }); // Latin T
    expect(parsePack('ΧΑΡΤΟΠΕΤΣΕΤΕΣ 10\u0054\u0045\u004d')).toEqual({ units: 10, via: 'count' });
    expect(netQuantity('Henninger Μπύρα 330ml (6\u0054\u0045M)')).toEqual({ qty: 1980, per: 'λίτρο' });
  });
  it('leaves other words alone', () => {
    expect(parsePack('Playmobil 3 Temple')).toBeNull();
    expect(netQuantity('Φ37 Μλαντεν')).toBeNull();
  });
});

describe('sizes the stores write in their own way (test walk of 2026-12-24)', () => {
  it('brandy: stars are not bottles', () => {
    expect(unitPrice('Metaxa 5* 700ml.', 15.9)).toEqual({ per: 'λίτρο', value: 22.71 });
    for (const n of ['Metaxa 7* 700ml.', 'ΜΕΤΑΞΑ 5 * 70 CL 38% NEW', 'ΓΑΤΣΙΟΥ BRANDY 3* 700ML']) {
      expect(parsePack(n), n).toBeNull();
      expect(netQuantity(n), n).toEqual({ qty: 700, per: 'λίτρο' });
    }
    expect(splitNameAndSize('Metaxa 5* 700ml.')).toEqual({ title: 'Metaxa 5*', size: '700ml' });
    expect(splitNameAndSize('ΓΑΤΣΙΟΥ BRANDY 3* 700ML')).toEqual({ title: 'ΓΑΤΣΙΟΥ BRANDY 3*', size: '700ML' });
    // Beer with an asterisk is still a pack.
    expect(parsePack('ΑΛΦΑ Μπύρα 6*330ml')?.units).toBe(6);
  });

  it('stock cubes: by the cube, never by the litre of soup or by the carton', () => {
    for (const n of ['Knorr Ζωμός Κότας 12 κύβοι 6lt', 'KNORR Ζωμός Κότας 12 κύβοι 120g', 'Maggi Zωμός Κότας 12τεμ 6lt', 'KNORR Κύβοι Ζωμού Λαχανικών 6 Lt 12 Τεμάχια']) {
      expect(unitPrice(n, 2.16), n).toEqual({ per: 'τεμ.', value: 0.18 });
    }
    for (const n of ['KNORR ΚΥΒΟΙ ΚΟΤΑΣ 12 Χ 6 ΛΤ', 'KNORR ΚΥΒΟΙ ΛΑΧΑΝΙΚΩΝ ΛΙΓΟΤ.ΑΛΑΤΙ 24x6ΛΤ', 'Knorr Κύβοι Κοτόπουλο 12/6lt']) {
      expect(unitPrice(n, 2.16), n).toBeNull();
      expect(netQuantity(n), n).toEqual({ qty: 6000, per: 'λίτρο' });
    }
    // The litres are the whole box, whatever the count beside them.
    expect(netQuantity('Knorr Ζωμός Μανιταριών 10τεμ 5lt')).toEqual({ qty: 5000, per: 'λίτρο' });
    expect(unitPrice('Knorr Ζωμός Κότας έτοιμος 500ml', 1.5)).toEqual({ per: 'λίτρο', value: 3 });
  });

  it('a word between the count and the «x»', () => {
    expect(unitPrice('Nestle FITNESS® Μπάρες Δημητριακών με Σοκολάτα (6 μπάρες*23,5g)', 2.28)).toEqual({ per: 'κιλό', value: 16.17 });
    expect(unitPrice('Taylors Τσάϊ Με Λεμόνι & Τζίντσερ 20φακ x2gr', 4.4)).toEqual({ per: 'κιλό', value: 110 });
    const teas = ['Lipton Μαύρο Τσάι Φρούτα του Δάσους 20 Πυραμίδες x 1.7 g', 'LIPTON ΜΑΥΡΟ ΤΣΑΙ ΛΕΜΟΝΙ ΠΥΡ. 20Τ*1.7ΓΡ'];
    for (const n of teas) { expect(netQuantity(n), n).toEqual({ qty: 34, per: 'κιλό' }); expect(prettySize(splitNameAndSize(n).size), n).toBe('20×1,7g'); }
    expect(netQuantity('ΒΙΕΝΝΕΖΙΚΗ ΜΠΑΓΚΕΤΑ 2Τ.Χ 120ΓΡ.')).toEqual({ qty: 240, per: 'κιλό' });
    expect(netQuantity('KINDER ΣΟΚΟΛΑΤΑ Χ.ΓΛΟΥΤΕΝΗ 8Τ*100ΓΡ')).toEqual({ qty: 100, per: 'κιλό' }); // eight bars in all
    expect(unitPrice('ECONOMY Χαρτί Υγείας 3 φύλλα DECOR 8 ρολλά x 100 γρ.', 2.4)).toEqual({ per: 'ρολό', value: 0.3 });
    for (const [n, title, size] of [
      ['Nestle FITNESS® Μπάρες με Σοκολάτα (6 μπάρες*23,5g)', 'Nestle FITNESS® Μπάρες με Σοκολάτα', '6×23,5g'],
      ['ΤΗΓΑΝΟΨΩΜΟ ΕΥΒΟΙΑΣ (2 τμχ Χ 225γρ)', 'ΤΗΓΑΝΟΨΩΜΟ ΕΥΒΟΙΑΣ', '2×225g'],
      ['Fino Τίλιο Κουτί 10 Φακελάκια x 1gr', 'Fino Τίλιο Κουτί', '10×1g'],
      ['Sheba Τροφή Γάτας 4τεμ x 85gr', 'Sheba Τροφή Γάτας', '4×85g'],
    ]) {
      const parts = splitNameAndSize(n);
      expect({ title: parts.title, size: prettySize(parts.size) }, n).toEqual({ title, size });
    }
  });

  it('nobody sells 330 litres or 500 kilos in one pack: a slip for ml and g', () => {
    expect(netQuantity('Coca Cola 8x330lt (Τα 500ml Δώρο)')?.qty).toBe(netQuantity('Coca Cola 8x330ml. (Τα 500ml. Δώρο)')?.qty);
    expect(netQuantity('7UP FREE PET 1500LT')).toMatchObject({ qty: 1500, per: 'λίτρο' });
    expect(netQuantity('De Cecco Penne Rigate No.41 Πέννες 500kg')).toMatchObject({ qty: 500, per: 'κιλό' });
    expect(netQuantity('Ariel Σκόνη 4,875kg')).toMatchObject({ qty: 4875 });
    expect(netQuantity('Πατάτες 25kg')).toMatchObject({ qty: 25000 });
  });

  it('70 CL, 300Γ, 1,5λιτ, 1 ΛΤ, 1 LIT', () => {
    for (const [n, qty, per] of [
      ['CUTTY SARK 70 CL ΟΥΙΣΚY', 700, 'λίτρο'], ['ΤΣΙΠΟΥΡΟ ΤΣΙΛΙΛΗ 20CL', 200, 'λίτρο'], ['ΜΕΤΑΞΑ 5 * 1 LIT', 1000, 'λίτρο'],
      ['ΒΙΤΑΜ COOK & BAKE 250Γ', 250, 'κιλό'], ['ΤΟΝΟΣ ΝΕΡΟ TRATA 3x80γ', 240, 'κιλό'],
      ['COLA ONE με stevia 1,5λιτ', 1500, 'λίτρο'], ['ΣΕΛΙ φυσικό μεταλλικό νερό 12x0,5λτ.', 6000, 'λίτρο'],
    ] as const) expect(netQuantity(n), n).toEqual({ qty, per });
    expect(splitNameAndSize('COLA ONE με stevia 1,5λιτ')).toEqual({ title: 'COLA ONE με stevia', size: '1,5λιτ' });
    expect(prettySize('1,5λιτ')).toBe('1,5lt');
    expect(prettySize('250Γ')).toBe('250g');
    // A slip for 500 ml, eggs sold by weight class, a unit word our own code adds, a bin.
    expect(netQuantity('ΧΥΜΟΣ 500CL')).toBeNull();
    expect(netQuantity('ΑΥΓΑ MEDIUM 53-63Γ')?.qty).not.toBe(53);
    expect(netQuantity('Κρασί Νο 5 Λίτρο')).toBeNull();
    expect(unitPrice('Κάδος απορριμμάτων μεταλλικός 5λιτ', 12.99)).toBeNull();
    // Eight to the carton, 3,32 € for one.
    expect(netQuantity('GO ON PROT.GRANOLA ΜΕ ΣΟΚΟΛ&ΚΑΡΥΔ.8X300Γ')).toBeNull();
  });

  it('doses written «45Μ», on detergents only', () => {
    expect(unitPrice('PLANET ΥΓ. ΠΛΥΝΤ. COLD FUSION 45Μ 2070ML', 7.92)).toEqual({ per: 'μεζούρα', value: 0.18 });
    expect(unitPrice('Αλουμινόχαρτο 50Μ', 3)).toBeNull();
  });

  it('titles that end cleanly', () => {
    for (const [n, title, size] of [
      ['ΑΒ ΕΠΙΛΟΓΗ Ρολό Χοιρινό Μπούτι ~2,35 κιλ', 'ΑΒ ΕΠΙΛΟΓΗ Ρολό Χοιρινό Μπούτι', '~2,35kg'],
      ['Soupline Μαλακτικό Mistral 17μεζ 12/1,4lt', 'Soupline Μαλακτικό Mistral 17μεζ', '1,4lt'],
      ['Borotalco Αποσμητικό Roll on 12/50 ml', 'Borotalco Αποσμητικό Roll on', '50ml'],
      ['ΧΕΝΙΑ ΚΑΛΑΜΠΟΚΙ ΓΛΥΚΟ 340ΓΡ.(Σ.Β.285ΓΡ.)', 'ΧΕΝΙΑ ΚΑΛΑΜΠΟΚΙ ΓΛΥΚΟ', '340g (στρ. 285g)'],
      ['Γκρέκα Τομάτες Ψιλοκομμένες 400gr (Στραγγιστό Βάρος 280gr)', 'Γκρέκα Τομάτες Ψιλοκομμένες', '400g (στρ. 280g)'],
      ['GEISHA Σαρδέλες σε Ηλιέλαιο 125gr Στρ.Βάρος 88gr', 'GEISHA Σαρδέλες σε Ηλιέλαιο', '125g (στρ. 88g)'],
      ['PERSIL Υγρό Black 14μεζ 700lt', 'PERSIL Υγρό Black 14μεζ', '700ml'],
      ['ΧΕΝΙΑ ΕΛΙΕΣ ΚΑΛΑΜ.ΦΕΤΕΣ ΒΑΖΟ 350Γ(ΣΒ 200', 'ΧΕΝΙΑ ΕΛΙΕΣ ΚΑΛΑΜ.ΦΕΤΕΣ ΒΑΖΟ', '350g'],
      ['RIO MARE ΤΟΝΟΣ ΠΙΚ.ΕΛ.2Χ120ΓΡ. ΣΒ2Χ104ΓΡ', 'RIO MARE ΤΟΝΟΣ ΠΙΚ.ΕΛ', '2×120g (στρ. 2×104g)'],
    ]) {
      const parts = splitNameAndSize(n);
      expect({ title: parts.title, size: prettySize(parts.size) }, n).toEqual({ title, size });
    }
    // Half a pack is a fraction, not a case.
    expect(splitNameAndSize('Αλεύρι για όλες τις χρήσεις 1/2 kg').title).not.toBe('Αλεύρι για όλες τις χρήσεις');
  });
});

// Names, prices and prices per litre or kilo as the stores printed them on 2026-12-24.
describe('packs, eggs, rolls and gifts in the stores\' own words (test walk of 2026-12-24)', () => {
  const each = (name: string, price: number) => unitPrice(name, price);

  it('«6ΑΔΑ» is six, and so is «330ml 6pack»', () => {
    expect(each('PEPSI REG.6ΑΔΑ SLEEK ΚΟΥΤΙ 330ML.', 4.08)).toEqual({ per: 'λίτρο', value: 2.06 });
    expect(each('PEPSI ΜΑΧ 6ΑΔΑ SLEEK ΚΟΥΤΙ 330CC', 4.08)).toEqual({ per: 'λίτρο', value: 2.06 });
    expect(each('ΘΕΟΝΗ ΦΥΣ.ΜΕΤΑΛ.ΝΕΡΟ 500ML.12ΑΔΑ', 2.4)).toEqual({ per: 'λίτρο', value: 0.4 });
    expect(each('Red Bull Energy Drink 250ml 4pack', 5)).toEqual({ per: 'λίτρο', value: 5 });
    // The weight of the whole packet.
    expect(netQuantity('MARS 2PACK 70ΓΡ')).toEqual({ qty: 70, per: 'κιλό' });
    expect(each('Χαρτομάντηλα Τσέπης 10Άδα 0,256kg', 1.5)?.per).not.toBe('λίτρο');
  });

  it('eggs go by the piece, however the store counts them', () => {
    for (const name of ['ΧΡΥΣΑ ΑΥΓΑ Ελευθέρας Βοσκής Ωμέγα 3 6άδα', 'Αυγά Αχυρώνα 6τεμ 53-63g', 'Χρυσά Αυγά Ελληνικά Αχυρώνα 53+ 6Τμχ', 'Αυγά Ελευθέρας Βοσκής 6x53-63γρ. 318γρ.', '6 ΑΥΓΑ ΑΧΥΡΩΝΑ']) {
      expect(eggCount(name), name).toBe(6);
      expect(each(name, 2.7), name).toEqual({ per: 'τεμ.', value: 0.45 });
    }
    for (const name of ['Λαζάνια με Αυγά 500g', 'Ασπράδι Αυγών 500ml', 'Kinder Αυγά Έκπληξη 3τεμ', 'Ζυμαρικά και αυγά 6τεμ']) expect(eggCount(name), name).toBeNull();
  });

  it('a count of two to five after the size belongs to the pack; a bigger one may be the carton', () => {
    expect(netQuantity('ΚΡΙ ΚΡΙ Επιδόρπιο Μπανάνα 170gr x2')).toEqual({ qty: 340, per: 'κιλό' });
    expect(netQuantity('TOPINE GEL ΧΛΩΡΙΟ 1250ML X 2TEMAXIA')).toEqual({ qty: 2500, per: 'λίτρο' });
    expect(each('Υγρομάντηλα Λεμόνι 15τμχ x4', 3)).toEqual({ per: '100 τεμ.', value: 5 });
    expect(each('Μωρομάντηλα 60τεμ 3 πακέτα', 3.6)).toEqual({ per: '100 τεμ.', value: 2 });
    expect(netQuantity('ΧΥΜΟΣ 435MLΧ12T')).toBeNull();
    expect(countAfterSize('ΧΥΜΟΣ 435MLΧ12T')).toBe(12);
    expect(netQuantity('ΖΥΜΑΡΙΚΑ 400GR.x6')).toEqual({ qty: 400, per: 'κιλό' });
    expect(countAfterSize('Θεόνη Μεταλλικό Νερό 1,5lt x 6')).toBe(6);
    expect(countAfterSize('ΘΕΟΝΗ Νερό 6x1.5lt')).toBeNull();
  });

  it('a gift counts: pieces, whole packs, grams, percent', () => {
    expect(each('Mythos Μπίρα 330ml 6+2τεμ Δώρο', 5.28)).toEqual({ per: 'λίτρο', value: 2 });
    expect(each('Σερβιέτες Ultra 10+10τεμ', 4)).toEqual({ per: 'τεμ.', value: 0.2 });
    expect(each('Μωρομάντηλα 60τεμ. 2+1 Δώρο', 3.6)).toEqual({ per: '100 τεμ.', value: 2 });
    expect(each('Υγρομάντηλα Promo (2+1) Λεμόνι 15 τεμαχίων', 1.8)).toEqual({ per: '100 τεμ.', value: 4 });
    expect(netQuantity('Κοτόπουλο Στήθος Φιλέτο 800g +35% Δωρεάν Προϊόν')).toEqual({ qty: 1080, per: 'κιλό' });
    expect(netQuantity('Κοτόπουλο Στήθος Φιλέτο 800gr +Δώρο 280gr')).toEqual({ qty: 1080, per: 'κιλό' });
    expect(splitNameAndSize('Κοτόπουλο Στήθος Φιλέτο 700γρ. + Δώρο 350γρ.').size).toBe('700γρ + δώρο 350γρ');
  });

  it('two things in one box have no price per litre, and keep their name whole', () => {
    const set = 'Bruno Banani Eau de Toilette 30ml & Deo Spray 150ml';
    expect(each(set, 12)).toBeNull();
    expect(splitNameAndSize(set)).toEqual({ title: set, size: null });
  });

  it('doses: a pack of two counts twice, a slip counts nothing', () => {
    expect(each('Ariel Υγρό Πλυντηρίου 2x59μεζ', 23.6)).toEqual({ per: 'μεζούρα', value: 0.2 });
    expect(each('Skip Υγρό Πλυντηρίου 344μεζ', 12)).toBeNull();
  });

  it('rolls in Γαλαξίας\' words', () => {
    for (const name of ['ΧΑΡΤΙ ΥΓΕΙΑΣ SILK 8ΑΡΙ', 'ZEWA DELUXE CAMOMILE ΡΥ 8ΤΕΜ.,3Φ AQT', 'ZEWA EXCLUSIVE ULTRASOFT ΡΟΛ.ΥΓ,8ΤΕΜ., 4p']) {
      expect(each(name, 8), name).toEqual({ per: 'ρολό', value: 1 });
    }
  });

  it('a cup holds, it does not contain; «120ΓP» is grams in two alphabets', () => {
    expect(each('ΧΑΡΤΙΝΑ ΚΥΠ. 250ML 10ΤΕΜ', 1.5)).toEqual({ per: 'τεμ.', value: 0.15 });
    expect(netQuantity('ΕΠΙΔΟΡΠΙΟ ΓΙΑΟΥΡΤΙΟΥ ME SMARTIES 120ΓP')).toEqual({ qty: 120, per: 'κιλό' });
  });

  it('one pack that multiplies and one total are the same weight; two bottles are not one big one', () => {
    expect(sameTotalWeight('BEN\'S Ρύζι Καστανό Σακουλάκι 4X125 gr', 'Ben\'s Original Ρύζι Καστανό 500g')).toBe(true);
    expect(sameTotalWeight('Oral B Pro Expert Duo Pack 2x75ml', 'Oral-B Pro-Expert Οδοντόκρεμα, 150ml')).toBe(true);
    expect(sameTotalWeight('Coca-Cola 2x1lt', 'Coca-Cola 6x330ml')).toBe(false);
    expect(sameTotalWeight('Coca-Cola 2x1lt', 'Coca-Cola 2lt')).toBe(false);
    expect(sameTotalWeight('Μπύρα 330ml (5+1 Δώρο)', 'Μπύρα 330ml')).toBe(false);
  });
});

// One barcode, two weights on the label: with the water, and drained (2026-12-25).
describe('one tin, two weights', () => {
  const full = 'Rio Mare Τόνος σε Νερό 2x160γρ.';
  const drained = 'RIO MARE Τόνος σε Νερό 2X112 gr';

  it('tuna, corn, olives and pickles are the same tin; biscuits of two weights are not', () => {
    expect(sameTin(full, drained)).toBe(true);
    expect(sameTin('Green Giant Καλαμπόκι 340g', 'GREEN GIANT Καλαμπόκι 285 gr')).toBe(true);
    expect(sameTin('Παπαδοπούλου Μπισκότα 160γρ', 'ΠΑΠΑΔΟΠΟΥΛΟΥ Μπισκότα 112 gr')).toBe(false);
    expect(sameTin(full, 'RIO MARE Τόνος σε Νερό 3X112 gr')).toBe(false); // another pack
    expect(sameTin(full, 'Rio Mare Τόνος σε Νερό 2x155γρ.')).toBe(false); // that is no water
    expect(sameTin('Ντοματίνια 400g', 'Ντοματίνια 240g')).toBe(false);
    expect(sameTin('Φάρμα Κουκάκη Τυρί Κρέμα Με Ελιές 175γρ.', 'ΦΑΡΜΑ ΚΟΥΚΑΚΗ ΤΥΡΙ ΚΡΕΜΑ ΜΕ ΕΛΙΕΣ 150ΓΡ')).toBe(false);
    expect(sameTin('KNORR Μανιταρόσουπα Quick Soup 45g', 'Knorr Quick Soup Σούπα Μανιταριών 54gr')).toBe(false);
    expect(sameTin('Πιπεριές Κεράσι με Κρέμα Τυριών 150gr', 'Πιπεριές Κεράσι Με Κρέμα Τυριών 270γρ.')).toBe(true);
  });

  it('a name that states both weights says it itself', () => {
    const both = 'Geisha Τόνος Σε Νερό 2Χ160gr (Στρ.Βάρος 224gr)';
    expect(sameTin('GEISHA ΤΟΝΟΣ ΚΟΜΜΕΝΟΣ ΝΕΡΟΥ 2Χ160ΓΡ.', both)).toBe(true);
    expect(sameTin('GEISHA ΤΟΝΟΣ ΝΕΡΟΥ 224ΓΡ', both)).toBe(true);
    expect(tinNote('GEISHA ΤΟΝΟΣ ΝΕΡΟΥ 224ΓΡ', both)).toBeNull();
  });

  it('the row says which weight its store prints', () => {
    expect(tinNote(full, drained)).toBe('2×112g στραγγισμένο');
    expect(tinNote(drained, full)).toBe('2×160g, 2×112g στραγγισμένο');
    expect(tinNote(full, 'Rio Mare Τόνος Νερού 2x160g')).toBeNull();
    expect(nameBeside(full, drained)).toBe('RIO MARE Τόνος σε Νερό, 2×112g στραγγισμένο');
    expect(nameBeside(full, 'Rio Mare Τόνος Νερού 2x160g')).toBe('Rio Mare Τόνος Νερού 2x160g');
    expect(nameBeside(full, null)).toBeNull();
  });

  it('with one barcode a pack and its total are the same drink or soap too', () => {
    expect(sameTotalWeight('Fairy Υγρό Πιάτων 2x730ml', 'FAIRY Υγρό Πιάτων 1460ml')).toBe(false);
    expect(sameTotalWeight('Fairy Υγρό Πιάτων 2x730ml', 'FAIRY Υγρό Πιάτων 1460ml', true)).toBe(true);
    expect(sameTotalWeight('Fairy Υγρό Πιάτων 2x730ml', 'FAIRY Υγρό Πιάτων 1600ml', true)).toBe(false);
  });

  it('«Intensity 8» is a strength, not eight capsules', () => {
    expect(parsePack("L'OR Espresso Intensity 8 Κάψουλες 50τεμ")?.units).toBe(50);
  });
});

describe('packs that were read as one piece, or as their last part (140 names by eye, 2026-12-25)', () => {
  const at12 = (name: string) => unitPrice(name, 12);
  const net = (name: string) => netQuantity(name)?.qty ?? null;

  it('free rolls are in the pack', () => {
    expect(at12('Χαρτί Κουζίνας 4+2 ρολά')).toEqual({ per: 'ρολό', value: 2 }); // was 6
    expect(at12('Χαρτί Υγείας 12+4 Ρολά Δώρο')).toEqual({ per: 'ρολό', value: 0.75 });
    expect(at12('Χαρτί Υγείας 8 ρολά +2 Δώρο')).toEqual({ per: 'ρολό', value: 1.2 });
    expect(at12('Χαρτί Υγείας 16 ρολά 1.968kg')).toEqual({ per: 'ρολό', value: 0.75 });
  });

  it('«5+1» beside a volume counts cans, with or without «δώρο»', () => {
    for (const name of ['Βεργίνα Μπύρα Κουτί 5+1 330ml', 'Βεργίνα Μπύρα Κουτί 330ml (5+1)', 'Βεργίνα Μπύρα Κουτί 330ml 5+1 Δώρο']) {
      expect(at12(name), name).toEqual({ per: 'λίτρο', value: 6.06 }); // was 36,36 without the word
    }
    expect(sameNetSize('Βεργίνα Μπύρα Κουτί 5+1 330ml', 'ΒΕΡΓΙΝΑ ΜΠΥΡΑ 6X330ML')).toBe(true);
  });

  it('… and an age, a sun factor or an oil is no pack', () => {
    expect(net('ALMIRON GUM 1+ 1L')).toBe(1000);
    expect(net('Κρέμα Ημέρας 55+ 50ml')).toBe(50);
    expect(net('Nivea Sun SPF50+40ml')).toBe(40);
    expect(net('Omega 3+6 250ml')).toBe(250);
  });

  it('«εξάδα» and «six pack» are six', () => {
    for (const name of ['Coca Cola 330ml εξάδα', 'Heineken Six Pack 330ml', 'HEINEKEN SIXPACK 330ML']) expect(net(name), name).toBe(1980);
    expect(net('Νερό Ecosix 1.5lt')).toBe(1500);
  });

  it('adds a gift to every bottle paid for', () => {
    expect(net('Σαμπουάν 2x400ml +100ml Δώρο')).toBe(900); // was 500
    expect(net('Αναψυκτικό 2x1lt+1lt Δώρο')).toBe(3000);
    expect(net('Ρύζι 1KG+250G ΔΩΡΟ')).toBe(1250);
  });

  it('«4+1lt Δώρο» are five litres', () => {
    expect(net('Ελαιόλαδο Εξαιρετικό 4+1lt Δώρο')).toBe(5000); // was 1000
    expect(net('Σκυλοτροφή 10+2kg Δώρο')).toBe(12000);
  });

  it('no price it cannot back up', () => {
    expect(at12('Κοτόπουλο Στήθος 1,4kg-1,8kg')).toBeNull();
    expect(net('Κοτόπουλο Στήθος 1,4kg-1,8kg')).toBe(1400); // still not the 500 g pack
    expect(at12('Οδοντογλυφίδες 1200τεμ')).toBeNull(); // was priced as 200
    expect(at12('Ποικιλία 4 Μεζέδων 500g')).toEqual({ per: 'κιλό', value: 24 }); // was €/μεζούρα
    expect(at12('Skip Σκόνη 45 μεζούρες')?.per).toBe('μεζούρα');
  });
});

describe('shownSize', () => {
  it.each([
    ['Henninger Μπίρα Lager 500ml.', '1 l', '500ml'],
    ['Χρυσά Αυγά Φρέσκα Μεσαία 15x63-73γρ.', '500 g', '15τεμ.'],
    ['ΧΡΥΣΑ ΑΥΓΑ Φρέσκα Αυγά Αχυρώνα 6 Τεμάχια', '6 τμχ', '6τεμ.'],
    ['BONDUELLE Μανιτάρια Κομμένα 3x115g', '115 g', '3×115g'],
    ['Lipton Τσάι Ράσμπερυ % Μούρα 20 Φακελάκια 1.6gr', '20x1.6gr', '20×1,6g'],
    ['PURIO Σακούλες απορριμμάτων αρωματικές 25L', '30 τεμ.', '25lt · 30τεμ.'],
    // The name has no size: the one on file, unless it is a blank.
    ['ΓΑΛΠΟ Γάλα πλήρες', '1 L', '1lt'],
    ['Πορτοκάλια Ελληνικά Α΄ Ποιότητα', '1 g', null],
    ['Tena Pants Plus Extra Large Πάνες Ακράτειας 12τεμ', '1 τμχ', null],
    // What the price buys always stays.
    ['Ταλαγάνι Τυρί Σχάρας (Περίπου 700g)', 'Το κιλό', 'Το κιλό'],
    ['Marchoc Κακάο 12x100gr', 'Η συσκευασία', 'Η συσκευασία'],
  ])('%s + %s → %s', (name, filed, shown) => {
    expect(shownSize(name, filed)).toBe(shown);
  });

  it('reads a capital I as the 1 of a kilo (Γαλαξίας)', () => {
    expect(unitPrice('ΜΑΝΔΡΕΚΑΣ ΣΤΡΑΓΓΙΣΤΟ ΓΙΑΟΥΡΤΙ ΑΓΕΛΑΔΟΣ 2% IKG', 3.16)).toEqual({ per: 'κιλό', value: 3.16 });
  });
});

describe('packAtEnd: what the pack holds, for the size line of a card', () => {
  it('the count a card used to cut off', () => {
    expect(packAtEnd('SKIP Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Active Clean 100 πλύσεις')).toEqual({ title: 'SKIP Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Active Clean', size: '100 πλύσεις' });
    expect(packAtEnd('LENOR Συμπυκνωμένο Μαλακτικό Sensitive 59 Μεζούρες').size).toBe('59 μεζούρες');
    expect(packAtEnd('Soupline Μαλακτικό Συμπυκνωμένο Jasmine 58μεζ .').size).toBe('58 μεζούρες');
    expect(packAtEnd('Septona Μωρομάντηλα Refresh Πράσινο Μήλο 60τμχ')).toEqual({ title: 'Septona Μωρομάντηλα Refresh Πράσινο Μήλο', size: '60τεμ.' });
    expect(packAtEnd('BABY CARE Μωρομάντηλα Χαμομήλι 3x72 Τεμάχια').size).toBe('3×72τεμ.');
    expect(packAtEnd('Neomat Σκόνη 60+20 μεζ').size).toBe('60+20 μεζούρες');
    expect(packAtEnd('Pampers Πάνες Splashers Carry Pack 4-5 (11τεμ)')).toEqual({ title: 'Pampers Πάνες Splashers Carry Pack 4-5', size: '11τεμ.' });
  });
  it('a gift behind the size', () => {
    expect(packAtEnd('ΝΗΣΟΣ Μπίρα Pilsner 5x330ml +1 Δώρο')).toEqual({ title: 'ΝΗΣΟΣ Μπίρα Pilsner', size: '5x330ml + 1 δώρο' });
    expect(packAtEnd('Βεργίνα Μπύρα Lager 6x330ml (5+1 Δώρο)').size).toBe('6x330ml (5+1 δώρο)');
    expect(packAtEnd('ΑΓΡΟΙΚΙΑ Παριζάκι XXL 1kg+200g δώρο').size).toBe('1kg + 200g δώρο');
    // Two sizes and no «+»: which one is the gift is not ours to say.
    expect(packAtEnd('COCA COLA Αναψυκτικό Cola Κουτί 8x330ml 500ml Δώρο').size).toBeNull();
  });
  it('a weight stays as it was, and a single piece says nothing', () => {
    expect(packAtEnd('Barilla Μακαρόνια No5 500g')).toEqual(splitNameAndSize('Barilla Μακαρόνια No5 500g'));
    expect(packAtEnd('GLADE Αρωματικό Κερί Moment Of Zen 1 Τεμάχιο').size).toBeNull();
    expect(packAtEnd('AIM Οδοντόβουρτσα Kids Παιδική 6-13 Ετών').size).toBeNull();
    // A nappy's number is not how many there are.
    expect(packAtEnd('Babylino Πάνες Νο4+12τεμ').size).toBeNull();
    expect(packAtEnd('Babylino Sensitive Πάνες Νο4+ 12τεμ').size).toBe('12τεμ.');
  });
  it('eggs', () => {
    expect(packAtEnd('Χρυσά Αυγά Φρέσκα Μεσαία 6x53-63γρ.')).toEqual({ title: 'Χρυσά Αυγά Φρέσκα Μεσαία', size: '6×53-63g' });
    expect(packAtEnd('My Kouzina Αυγά 15τεμ 53-63gr Medium')).toEqual({ title: 'My Kouzina Αυγά Medium', size: '15×53-63g' });
  });
  it('washes and rolls before the litres and the grams', () => {
    expect(packAtEnd('Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων Active Clean 100μεζ 4,5lt')).toEqual({ title: 'Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων Active Clean', size: '100 μεζούρες · 4,5lt' });
    expect(packAtEnd('Zewa Deluxe Χαρτί Υγείας Delicate Care 3Φύλλων 8τεμ 704γρ.')).toEqual({ title: 'Zewa Deluxe Χαρτί Υγείας Delicate Care 3Φύλλων', size: '8 ρολά · 704γρ' });
    expect(packAtEnd('Kleenex Capitonne Χαρτί Υγείας 18άρι 1,268kg').size).toBe('18 ρολά · 1,268kg');
    expect(prettySize(packAtEnd('Soupline Μαλακτικό Συμπυκνωμένο Βανίλια 58μεζ 1,16lt').size)).toBe('58 μεζούρες · 1,16lt');
    expect(shownSize('Soupline Μαλακτικό Συμπυκνωμένο Βανίλια 58μεζ 1,16lt', null)).toBe('58 μεζούρες · 1,16lt');
    // Pieces of what is not a roll may be in all or each: the weight stays alone.
    expect(packAtEnd('Kinder Μπάρες Σοκολάτας 8τεμ 100gr')).toEqual({ title: 'Kinder Μπάρες Σοκολάτας 8τεμ', size: '100gr' });
  });
  it('nappies whose number stands behind the pieces', () => {
    expect(packAtEnd('Pampers Πάνες Premium Care Pants Mega Pack (58τεμ) Νο4')).toEqual({ title: 'Pampers Πάνες Premium Care Pants Mega Pack Νο4', size: '58τεμ.' });
    expect(packAtEnd('Pampers Πάνες Premium Care Jumbo Box 68τεμ Νο2').size).toBe('68τεμ.');
    expect(packAtEnd('Babylino Sensitive Pants Πάνες Monthly Pack No4 168τεμ (7-13Kg)').size).toBe('168τεμ.');
  });
  it('one piece says nothing, and leaves the name', () => {
    expect(packAtEnd('KOLESTON Βαφή Μαλλιών 7/1 Μεσαίο Ξανθό Σαντρέ 1 Τεμάχιο')).toEqual({ title: 'KOLESTON Βαφή Μαλλιών 7/1 Μεσαίο Ξανθό Σαντρέ', size: null });
    expect(packAtEnd('SANITAS Μεμβράνη 100 Φύλλα 1 Τεμάχιο').size).toBe('100 φύλλα');
  });
  it('the catalogue says it too, when nothing is on file', () => {
    expect(shownSize('OMO Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Τροπικά Λουλούδια 50 πλύσεις', null)).toBe('50 πλύσεις');
    expect(shownSize('Barilla Μακαρόνια No5', null)).toBeNull();
  });
  it('finds the size when words stand behind it', () => {
    expect(packAtEnd('Πίνδος Cordon Bleu Κοτόπουλο 370gr 20% Φθηνότερα')).toEqual({ title: 'Πίνδος Cordon Bleu Κοτόπουλο 20% Φθηνότερα', size: '370gr' });
    expect(packAtEnd('Βεργίνα Weiss Μπίρα Φιάλη 500ml. (Επιστρεφόμενη Φιάλη)')).toEqual({ title: 'Βεργίνα Weiss Μπίρα Φιάλη (Επιστρεφόμενη Φιάλη)', size: '500ml' });
    expect(packAtEnd('Rogers Chips με Πάπρικα 150gr /Χωρίς Γλουτένη')).toEqual({ title: 'Rogers Chips με Πάπρικα Χωρίς Γλουτένη', size: '150gr' });
    expect(packAtEnd('Κοτόπουλο Στήθος MIMIKOS φιλέτο 650g +20% Δωρεάν Προϊόν')).toEqual({ title: 'Κοτόπουλο Στήθος MIMIKOS φιλέτο', size: '650g + 20% δώρο' });
    expect(packAtEnd('Mimikos Φιλέτο Κοτόπουλο Νωπό 650+130γρ. Δώρο').title).toBe('Mimikos Φιλέτο Κοτόπουλο Νωπό');
    expect(prettySize(packAtEnd('AGRINO Ρύζι Basmati Ινδίας 1kgr').size)).toBe('1kg');
    expect(prettySize(packAtEnd('ΚΡΙΚΡΙ Γιαούρτι Στραγγιστό 5% 1κιλό').size)).toBe('1kg');
    expect(packAtEnd('Coca-Cola 2x1lt')).toEqual({ title: 'Coca-Cola', size: '2x1lt' });
  });
  it('but leaves a set, a second size and a gift of another thing alone', () => {
    for (const name of ['JAMESON Ουίσκι Black Barrel 700ml + Ποτήρια Δώρο', 'ULRIC DE VARENS Eau de Toilette 100ml & Αποσμητικό Σπρέι 200ml', 'SWISS HAUS Μπλέντερ με Κανάτα 1.5lt 500W',
      'Pierre Cardin Πετσέτα Χεριών Βαμβάκι 600gr 30x50cm', 'Γάλα 1lt'])
      expect(packAtEnd(name)).toEqual({ title: name, size: null });
  });
});

describe('sizes that cannot be true (persona test r11, 2027-01-01)', () => {
  it('a plug-in refill holds millilitres', () => {
    const airwick = 'Airwick Ανταλλακτικό Ηλ. Συσκεύης Linen & White Orchid 19lt';
    expect(packAtEnd(airwick).size).toBe('19ml');
    expect(unitPrice(airwick, 3.96)).toEqual(unitPrice(airwick.replace('19lt', '19ml'), 3.96));
    expect(packAtEnd('ECONOMY Φυτόχωμα για φυτά εξωτερικού χώρου 10lt').size).toBe('10lt');
  });
  it('the litres of stock cubes are soup, not the price of a litre', () => {
    expect(unitPrice('Knorr Κύβοι Βοδινό Με Λιγότερο Αλάτι 6lt', 2.16)).toBeNull();
    expect(unitPrice('Knorr Κύβοι Για Όσπρια 12τεμ 6lt', 2.16)).toEqual({ per: 'τεμ.', value: 0.18 });
    expect(unitPrice('Knorr Κύβοι Κότας 109g', 2.18)).toEqual({ per: 'κιλό', value: 20 });
    expect(unitPrice('Knorr Σπιτικός Ζωμός Κότας 1lt', 2.16)).toEqual({ per: 'λίτρο', value: 2.16 });
  });
});
