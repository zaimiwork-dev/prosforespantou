import { describe, it, expect } from 'vitest';
import { isBrowsePath } from './browse-tree';
import { ESSENTIALS, essentialContenders, makerKey, makersInName, matchesEssential, pickEssentials, isRecognised, type Recognition } from './weekly-essentials';

const def = (id: string) => {
  const d = ESSENTIALS.find((e) => e.id === id);
  if (!d) throw new Error(`no essential ${id}`);
  return d;
};

// Every name below is a real active offer from 2026-09-15.
describe('matchesEssential — the false positives measured on the live set stay out', () => {
  it('milk: real milk in, soap / chocolate / condensed / plant drinks out', () => {
    const milk = def('milk');
    const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
    expect(matchesEssential(milk, 'GMUNDNER MILCH Γάλα Υψηλής Παστερίωσης Ελαφρύ 1lt', DAIRY)).toBe(true);
    expect(matchesEssential(milk, 'ΔΕΛΤΑ ΓΑΛΑ ΤΟΥ ΤΟΠΟΥ ΜΑΣ ΠΛΗΡΕΣ 1.5L', DAIRY)).toBe(true);
    expect(matchesEssential(milk, 'Palmolive Naturals Κρεμοσάπουνο Μέλι & Γάλα 300ml.', 'Προσωπική Φροντίδα')).toBe(false);
    expect(matchesEssential(milk, 'ΙΟΝ ΣΟΚΟΦΡΕΤΑ ΓΑΛΑΚΤΟΣ ΜΕ STEVIA 38ΓΡ', DAIRY)).toBe(false);
    expect(matchesEssential(milk, 'ΝΟΥΝΟΥ KID ΓΑΛΑ ΣΥΜΠ/ΝΟ 6*400ΓΡ', DAIRY)).toBe(false);
    expect(matchesEssential(milk, 'ΔΕΛΤΑ MILKO ΜΠΟΥΚΑΛΙ 450ML', DAIRY)).toBe(false);
  });

  it('feta: the cheese in, pies / sauces / spreads that contain feta out', () => {
    const feta = def('feta');
    const CHEESE = 'Τυριά & Αλλαντικά';
    expect(matchesEssential(feta, 'Φέτα ΔΩΔΩΝΗ ΠΟΠ σε Άλμη 1kg', CHEESE)).toBe(true);
    expect(matchesEssential(feta, 'Μασούτης Από Τον Τόπο Μας Τυρί Φέτα ΠΟΠ 900γρ.', CHEESE)).toBe(true);
    expect(matchesEssential(feta, 'Χρυσή Ζύμη Στριφτάρι Μακεδονίτικο Με Τυρί Μυζήθρα & Φέτα ΠΟΠ 800γρ.', CHEESE)).toBe(false);
    expect(matchesEssential(feta, 'Κύκνος Έτοιμη Σάλτσα Τομάτας Με Φέτα & Ρίγανη 350γρ.', CHEESE)).toBe(false);
    expect(matchesEssential(feta, 'Ήπειρος Αλειφωτή Με Φέτα 200gr', CHEESE)).toBe(false);
    expect(matchesEssential(feta, 'Melissa Τορτελίνι Με Φέτα 250γρ.', CHEESE)).toBe(false);
  });

  it('laundry: detergent in, softener out (including a Latin-M «Mαλακτικό»)', () => {
    const laundry = def('laundry');
    const CLEAN = 'Είδη Καθαρισμού & Σπιτιού';
    expect(matchesEssential(laundry, 'Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων Spring Fresh 100mez. 4,5lt.', CLEAN)).toBe(true);
    expect(matchesEssential(laundry, 'Lenor Mαλακτικό Ρούχων Ανοιξιάτικη Aύρα 59μεζ 1,20lt', CLEAN)).toBe(false);
    expect(matchesEssential(laundry, 'Softex Μαλακτικό Ρούχων 60μεζ', CLEAN)).toBe(false);
  });

  it('cola and beer: chocolate, alcohol-free and radler stay out', () => {
    const DRINKS = 'Κάβα';
    expect(matchesEssential(def('cola'), 'ΕΠΙΛΟΓΗ ΜΟΥ COLA 1.5L', DRINKS)).toBe(true);
    expect(matchesEssential(def('cola'), 'Nirvana Παγωτό Chocolate & Choco Chips 322γρ./420ml.', 'Κατεψυγμένα')).toBe(false);
    expect(matchesEssential(def('beer'), 'ΒΕΡΓΙΝΑ Μπίρα Lager 4x500ml', DRINKS)).toBe(true);
    expect(matchesEssential(def('beer'), 'Fix Άνευ Μπίρα Κουτί 330ml 5+1Δώρο', DRINKS)).toBe(false);
    expect(matchesEssential(def('beer'), 'Βεργίνα Rardler Μπίρα 330ml. 3+1Δώρο', DRINKS)).toBe(false);
  });

  it('diapers: size 4 only; «4-9kg» on a size 3 pack is not size 4', () => {
    const diapers = def('diapers');
    const BABY = 'Βρεφικά Είδη';
    expect(matchesEssential(diapers, "SEPTONA Calm n' Care Πάνες Maxi Nο4 8-13Kg 52τεμ", BABY)).toBe(true);
    expect(matchesEssential(diapers, 'Babylino Sensitive Πάνες No4 (8-13kg.) Economy  50τεμ.', BABY)).toBe(true);
    expect(matchesEssential(diapers, "SEPTONA Calm n' Care Πάνες Midi Nο3 4-9Kg 60τεμ", BABY)).toBe(false);
    expect(matchesEssential(diapers, 'BABYLINO Sensitive Πάνες Cotton Soft Νo1 Newborn 2-5kg 68τεμ', BABY)).toBe(false);
    expect(matchesEssential(diapers, 'Babylino Πάνες Sensitive Swim Pants No4-5 9-15kg 14τεμ', BABY)).toBe(false);
  });

  it('the department gate applies to every staple', () => {
    expect(matchesEssential(def('olive-oil'), 'ΑΝΘΕΛΑ Ελαιόλαδο 4lt', 'Είδη Παντοπωλείου')).toBe(true);
    expect(matchesEssential(def('olive-oil'), 'Septona Βρεφικό Λάδι Βάλσαμο & Ελαιόλαδο 200ml', 'Προσωπική Φροντίδα')).toBe(false);
    expect(matchesEssential(def('olive-oil'), 'ΑΝΘΕΛΑ Ελαιόλαδο 4lt', null)).toBe(false);
  });
});

describe('matchesEssential — the shelf (names of 2026-12-24)', () => {
  const CHEESE = 'Τυριά & Αλλαντικά';
  it('a basic stands on its own shelf: sausages with feta are no feta', () => {
    expect(matchesEssential(def('feta'), 'ΜΟΥΤΕΒΕΛΗΣ Λουκάνικα Χωριάτικα Φέτα & Λιαστή Τομάτα 360gr', CHEESE, 'cheese/deli')).toBe(false);
    expect(matchesEssential(def('feta'), 'Φέτα Π.Ο.Π. Αμφιλοχίας Γη δοχείο', CHEESE, 'cheese/white/feta')).toBe(true);
    expect(matchesEssential(def('cheese'), 'CRETA FARMS ΛΟΥΚ.ΧΩΡΙΑΤ.ΓΡΑΒΙΕΡΑ 400ΓΡ.', CHEESE, 'cheese/deli')).toBe(false);
    expect(matchesEssential(def('milk'), 'ΓΑΛΑΞΙΑΣ ΒΟΥΤΥΡΟ SOFT 40% 250ΓΡ.', 'Γαλακτοκομικά & Είδη Ψυγείου', 'dairy/butter')).toBe(false);
    expect(matchesEssential(def('soft-drink'), 'Monster Ultra Ruby Fantasy 500ml', 'Κάβα', 'drinks/energy')).toBe(false);
  });
  it('any kind of its shelf is good, and without a shelf the name decides alone', () => {
    for (const shelf of ['cheese/yellow', 'cheese/yellow/graviera', null, undefined]) expect(matchesEssential(def('cheese'), 'Γραβιέρα Κρήτης ΠΟΠ', CHEESE, shelf)).toBe(true);
    expect(matchesEssential(def('rice'), 'Ρύζι Γλασέ 500γρ', 'Είδη Παντοπωλείου', 'pasta/rice-cakes')).toBe(false);
  });
  it('every basic has a shelf of the tree', () => {
    for (const d of ESSENTIALS) {
      expect(d.shelves?.length, d.id).toBeGreaterThan(0);
      for (const s of d.shelves ?? []) expect(isBrowsePath(...(s.split('/') as [string, string, string?])), s).toBe(true);
    }
  });
  it('a set with cheese, a burger, liquid egg and a sweet coffee drink are no basics', () => {
    expect(matchesEssential(def('cheese'), 'COMBI Σετ Γαλοπούλα Καπνιστή και Τυρί Edam 280g', CHEESE, 'cheese/yellow/edam')).toBe(false);
    expect(matchesEssential(def('chicken'), 'ΠΙΝΔΟΣ Μπιφτέκι Κοτόπουλο Grill 400gr', 'Κρέας & Ψάρι', 'meat/poultry')).toBe(false);
    expect(matchesEssential(def('eggs'), 'ΧΡΥΣΑ ΑΥΓΑ ΑΣΠΡΑΔΙ ΝΩΠΟ ΠΑΣΤΕΡΙΩΜΕΝΟ 500ml', 'Γαλακτοκομικά & Είδη Ψυγείου', 'dairy/eggs')).toBe(false);
    expect(matchesEssential(def('coffee-instant'), 'Nescafe Στιγμιαίος Καφές Mocha KitKat σε φακελάκια 7x21gr', 'Πρωινό & Ροφήματα', 'drinks/coffee/instant')).toBe(false);
  });
});

describe('isRecognised — the «a product people know» rule', () => {
  const r = (productChains: number, brandChains: number, comparisonCount = 0): Recognition => ({ productChains, brandChains, comparisonCount });
  it('passes a product sold at two chains, or a brand with products at three', () => {
    expect(isRecognised(r(2, 0))).toBe(true);
    expect(isRecognised(r(1, 3))).toBe(true);
    expect(isRecognised(r(1, 0, 1))).toBe(true);
  });
  it('fails single-store own labels, unknown brands and unmatched offers', () => {
    expect(isRecognised(r(1, 1))).toBe(false);
    expect(isRecognised(r(1, 2))).toBe(false);
    expect(isRecognised(r(0, 0))).toBe(false);
    expect(isRecognised(null)).toBe(false);
    expect(isRecognised(undefined)).toBe(false);
  });
});

describe('pickEssentials — kitchen paper is compared by weight', () => {
  const roll = (id: string, productName: string, discountedPrice: number, description?: string) => ({
    id, productName, discountedPrice, description, category: 'Είδη Καθαρισμού & Σπιτιού', supermarket: 'x', shelf: 'home/paper',
    recognition: { productChains: 3, brandChains: 5, comparisonCount: 1 },
  });
  it('one big roll beats four thin ones that cost less each', () => {
    const [pick] = pickEssentials([
      roll('thin', 'ZEWA Wisch & Weg Χαρτί Κουζίνας Half Sheet 4x110g', 4.65),
      roll('small', 'SOFTEX ProEco Χαρτί Κουζίνας 433g', 1.89),
      roll('big', 'SOFTEX Ρολό κουζίνας Pro+ 3φυλλο', 2.15, '600 g'),
      roll('none', 'Ρολό Κουζίνας', 0.99),
    ], [def('kitchen-roll')]);
    expect(pick.deal.id).toBe('big');
    expect(pick.unit).toEqual({ per: 'κιλό', value: 3.58 });
  });
});

describe('makersInName — the maker of a product that has no brand on record', () => {
  it('is what the name begins with, longest first', () => {
    expect(makersInName('ΚΡΙ ΚΡΙ Στραγγιστό γιαούρτι 5%')).toEqual(['ΚΡΙΚΡΙΣΤΡΑΓΓΙΣΤΟ', 'ΚΡΙΚΡΙ', 'ΚΡΙ']);
    expect(makersInName('LURPAK Βούτυρο ανάλατο')).toEqual(['LURPAKΒΟΥΤΥΡΟ', 'LURPAK']);
    expect(makersInName('ΑΒΕΖ ΠΕΝΝΕΣ ΡΙΓΕ 500ΓΡ.')).toEqual(['ΑΒΕΖΠΕΝΝΕΣΡΙΓΕ', 'ΑΒΕΖΠΕΝΝΕΣ', 'ΑΒΕΖ']);
    expect(makersInName('SOFTEX')).toEqual([]);
  });
  it('or stands in capitals inside it', () => {
    expect(makersInName('Γκούντα ΝΟΥΝΟΥ σε φέτες 350g')).toContain('ΝΟΥΝΟΥ');
    expect(makersInName('Κοτόπουλο Στήθος MIMIKOS φιλέτο 650g')).toContain('MIMIKOS');
    expect(makersInName('Γραβιέρα ΚΡΗΤΩΝ ΠΑΡΑΔΟΣΗ με Pesto 200g')).toContain('ΚΡΗΤΩΝΠΑΡΑΔΟΣΗ');
  });
  it('is one key however the store types it', () => {
    expect(makerKey('COCA-COLA')).toBe(makerKey('Coca Cola'));
    expect(makerKey("L'Oréal")).toBe('LOREAL');
    expect(makersInName('OΛΥΜΠΟΣ Φυσικός χυμός')).toContain(makerKey('Όλυμπος')); // a Latin O
  });
});

describe('matchesEssential — the added kinds', () => {
  const P = 'Είδη Παντοπωλείου';
  it('eggs, sugar, rice, butter, yoghurt: the food in, look-alikes out', () => {
    expect(matchesEssential(def('eggs'), 'Αυγά Μεσαία 12 τεμ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(true);
    expect(matchesEssential(def('eggs'), 'Σοκολατένια Αυγά 100γρ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(false);
    expect(matchesEssential(def('sugar'), 'Ζάχαρη Λευκή 1kg', P)).toBe(true);
    expect(matchesEssential(def('sugar'), 'Μπισκότα Χωρίς Ζάχαρη 200γρ', P)).toBe(false);
    expect(matchesEssential(def('rice'), 'Ρύζι Γλασέ 500γρ', P)).toBe(true);
    expect(matchesEssential(def('rice'), 'Ρυζόγαλο Βανίλια 200γρ', P)).toBe(false);
    expect(matchesEssential(def('butter'), 'Βούτυρο Αγελάδος 250γρ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(true);
    expect(matchesEssential(def('butter'), 'Βούτυρο Φιστικιού 340γρ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(false);
    expect(matchesEssential(def('yoghurt'), 'ΔΕΛΤΑ Γιαούρτι Στραγγιστό 2% 1kg', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(true);
    expect(matchesEssential(def('yoghurt'), 'Γιαούρτι με Φρούτα 150γρ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe(true) // still yoghurt by the head rule; SPECIAL makes it lose to a plain one;
  });
  it('chicken and mince stay in the meat aisle, ready-made products out', () => {
    expect(matchesEssential(def('chicken'), 'Κοτόπουλο Στήθος Φιλέτο Νωπό', 'Κρέας & Ψάρι')).toBe(true);
    expect(matchesEssential(def('chicken'), 'Κοτόπουλο Nuggets 400γρ', 'Κρέας & Ψάρι')).toBe(false);
    expect(matchesEssential(def('mince'), 'Κιμάς Μοσχαρίσιος Νωπός', 'Κρέας & Ψάρι')).toBe(true);
    expect(matchesEssential(def('mince'), 'Σάλτσα με Κιμά 400γρ', 'Κρέας & Ψάρι')).toBe(false);
  });
  it('dishwashing liquid in, dishwasher tablets out', () => {
    const CLEAN = 'Είδη Καθαρισμού & Σπιτιού';
    expect(matchesEssential(def('dishwashing'), 'Υγρό Πιάτων Λεμόνι 1lt', CLEAN)).toBe(true);
    expect(matchesEssential(def('dishwashing'), 'Απορρυπαντικό Πλυντηρίου Πιάτων Ταμπλέτες 30τεμ', CLEAN)).toBe(false);
  });
});

describe('pickEssentials', () => {
  const D = 'Γαλακτοκομικά & Είδη Ψυγείου';
  const known: Recognition = { productChains: 3, brandChains: 5, comparisonCount: 2 };
  const own: Recognition = { productChains: 1, brandChains: 1, comparisonCount: 0 };
  const row = (id: string, supermarket: string, productName: string, discountedPrice: number, recognition: Recognition | null = known, category = D, hotScore = 0) =>
    ({ id, supermarket, productName, discountedPrice, category, recognition, hotScore });

  it('compares per unit, so a bigger pack can win on price per litre', () => {
    const picks = pickEssentials([
      row('a', 'lidl', 'Γάλα Πλήρες 1lt', 1.19),
      row('b', 'masoutis', 'Γάλα Πλήρες 1,5lt', 1.5), // 1.00 €/λίτρο
      row('c', 'ab', 'Γάλα Ελαφρύ 1lt', 1.09),
    ]);
    expect(picks).toHaveLength(1);
    expect(picks[0].id).toBe('milk');
    expect(picks[0].deal.id).toBe('b');
    expect(picks[0].unit).toEqual({ per: 'λίτρο', value: 1 });
    expect(picks[0].chainCount).toBe(3);
  });

  it('reads the size the store wrote beside the name (Lidl never writes one in the name)', () => {
    const yoghurt = { ...row('kri', 'lidl', 'ΚΡΙ ΚΡΙ Στραγγιστό γιαούρτι 5%', 3.56), description: 'Κάθε συσκ. 1 kg' };
    expect(pickEssentials([yoghurt])).toMatchObject([{ id: 'yoghurt', unit: { per: 'κιλό', value: 3.56 } }]);
    // A cup of 100 g is no weekly pack, and a name without any size says nothing.
    expect(pickEssentials([{ ...yoghurt, description: '100 g' }])).toEqual([]);
    expect(pickEssentials([{ ...yoghurt, description: null }])).toEqual([]);
  });

  it('an own label that is cheaper per kilo does not win: the recognised product does', () => {
    const CH = 'Τυριά & Αλλαντικά';
    const picks = pickEssentials([
      row('oceana', 'discountmarkt', 'OCEANA Γλαύκος Φέτα 400γρ', 3.0, own, CH), // 7.50 €/kg, unknown
      row('dodoni', 'ab', 'Φέτα ΔΩΔΩΝΗ ΠΟΠ 400γρ', 4.4, known, CH),              // 11.00 €/kg
    ]);
    expect(picks[0].id).toBe('feta');
    expect(picks[0].deal.id).toBe('dodoni');
  });

  it('cheese sold by the kilo competes on its kilo price, with no pack size to read', () => {
    const CH = 'Τυριά & Αλλαντικά';
    const loose = { ...row('loose', 'mymarket', 'Φέτα Αχαΐας Π.Ο.Π. Δοχείο Τιμή Κιλού', 9.35, known, CH), description: 'SUPER ΤΙΜΗ · Το κιλό' };
    const picks = pickEssentials([loose, row('dodoni', 'ab', 'Φέτα ΔΩΔΩΝΗ ΠΟΠ 400γρ', 4.4, known, CH)]);
    expect(picks[0].deal.id).toBe('loose');
    expect(picks[0].unit).toEqual({ per: 'κιλό', value: 9.35 });
    expect(pickEssentials([{ ...loose, description: 'SUPER ΤΙΜΗ' }])).toEqual([]);
  });

  it('a price only a store’s members pay is never the best of the week', () => {
    const plus = { ...row('plus', 'lidl', 'Γάλα Πλήρες 1lt', 0.79), description: 'Με Lidl Plus, έως 3 συσκευασίες · 1lt' };
    expect(pickEssentials([plus, row('a', 'ab', 'Γάλα Ελαφρύ 1lt', 1.09)])[0].deal.id).toBe('a');
    expect(pickEssentials([plus])).toEqual([]);
  });

  it('a kind with only unrecognised offers is left out, not filled with them', () => {
    const picks = pickEssentials([row('a', 'lidl', 'Γάλα Πλήρες 1lt', 0.9, own)]);
    expect(picks).toEqual([]);
  });

  it('works with a single store: one chain is enough to show a basic', () => {
    const picks = pickEssentials([
      row('a', 'sklavenitis', 'Γάλα Πλήρες 1lt', 1.19),
      row('b', 'sklavenitis', 'Γάλα Ελαφρύ 1lt', 1.09),
    ]);
    expect(picks[0].deal.id).toBe('b');
    expect(picks[0].chainCount).toBe(1);
  });

  it('store scoping: the pick is made inside the shopper\'s stores, not filtered from a global one', () => {
    const rows = [
      row('cheap', 'lidl', 'Γάλα Πλήρες 1lt', 0.99),
      row('mine1', 'ab', 'Γάλα Πλήρες 1lt', 1.29),
      row('mine2', 'sklavenitis', 'Γάλα Ελαφρύ 1lt', 1.19),
    ];
    expect(pickEssentials(rows)[0].deal.id).toBe('cheap');
    const scoped = pickEssentials(rows, undefined, { allow: new Set(['ab', 'sklavenitis']) });
    expect(scoped[0].deal.id).toBe('mine2');
    expect(scoped[0].chainCount).toBe(2);
    // A store with nothing for the kind leaves the kind out; it never borrows another store's offer.
    expect(pickEssentials(rows, undefined, { allow: new Set(['masoutis']) })).toEqual([]);
  });

  it('falls back to the shelf price when no recognised offer has a readable unit', () => {
    const picks = pickEssentials([
      row('a', 'lidl', 'Κιμάς Μοσχαρίσιος', 1.4, known, 'Κρέας & Ψάρι'),
      row('b', 'ab', 'Κιμάς Χοιρινός', 1.1, known, 'Κρέας & Ψάρι'),
    ]);
    expect(picks[0].deal.id).toBe('b');
    expect(picks[0].unit).toBeNull();
  });

  it('breaks unit-price ties by shelf price, then hotter offer, then id, so the pick is stable', () => {
    expect(pickEssentials([
      row('z', 'lidl', 'Γάλα Πλήρες 2lt', 2),
      row('y', 'ab', 'Γάλα Πλήρες 1lt', 1),
      row('x', 'masoutis', 'Γάλα Ελαφρύ 1lt', 1),
    ])[0].deal.id).toBe('x');
    expect(pickEssentials([
      row('p', 'ab', 'Γάλα Πλήρες 1lt', 1, known, D, 5),
      row('q', 'lidl', 'Γάλα Ελαφρύ 1lt', 1, known, D, 9),
    ])[0].deal.id).toBe('q');
  });

  it('ignores rows with no chain', () => {
    const picks = pickEssentials([
      { ...row('c', 'x', 'Γάλα Πλήρες 1lt', 0.5), supermarket: null },
      row('d', 'masoutis', 'Γάλα Πλήρες 1lt', 1.29),
    ]);
    expect(picks[0].deal.id).toBe('d');
  });

  it('keeps the ESSENTIALS order in the output (milk before pasta)', () => {
    const P = 'Είδη Παντοπωλείου';
    const picks = pickEssentials([
      row('p1', 'lidl', 'My Kouzina Πέννες Ριγέ 1kg', 1.05, known, P),
      row('p2', 'ab', 'MISKO ΣΠΑΓΓΕΤΙ Ν.6 500ΓΡ', 1.12, known, P),
      row('m1', 'lidl', 'Γάλα Πλήρες 1lt', 1.19),
    ]);
    expect(picks.map((p) => p.id)).toEqual(['milk', 'pasta']);
  });
});

describe('live false positives (2026-12-14): head rule, specials, windows, brand gate', () => {
  const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
  const P = 'Είδη Παντοπωλείου';
  const CH = 'Τυριά & Αλλαντικά';
  const no = (id: string, name: string, cat: string) => expect(matchesEssential(def(id), name, cat)).toBe(false);

  it('only the words before «με» decide the kind', () => {
    no('eggs', 'ΒΛΑΧΑ Χυλοπιτάκι με Αυγά', P);
    no('sugar', 'BONOMI Σφολιατίνες με Ζάχαρη', P);
    no('sugar', 'Alfa Cinnamon Rolls Με Κανέλα & Ζάχαρη', P);
    no('butter', 'Φαστ Soft Με Βούτυρο', DAIRY);
    no('butter', 'Μινέρβα Φαστ Μαργαρίνη Με Βούτυρο', DAIRY);
    no('cheese', 'Κρεμώδες Τυρί ΗΠΕΙΡΟΣ με Γραβιέρα σε τρίγωνα', CH);
  });
  it('desserts, ready meals, noodles, cappuccino and flavoured milk are not the staple', () => {
    no('yoghurt', 'ΚΟΛΙΟΣ Today Επιδόρπιο Γιαουρτιού', DAIRY);
    no('chicken', 'Alterra Kids Meals Κεφτεδάκια Κοτόπουλο Με Πατάτες', 'Κρέας & Ψάρι');
    no('chicken', 'Πίνδος Σνίτσελ Κοτόπουλο Πανέ 520γρ.', 'Κρέας & Ψάρι');
    no('rice', 'ORIENTAL EXPRESS Noodles Ρυζιού', P);
    no('coffee-instant', 'JACOBS Cappuccino', 'Πρωινό & Ροφήματα');
    no('milk', 'ΡΟΔΟΠΑΚΙ Γάλα με Κακάο 3x250ml', DAIRY);
  });
  const rec = { productChains: 3, brandChains: 5, comparisonCount: 0 };
  const own = { productChains: 1, brandChains: 1, comparisonCount: 0 };
  const r = (id: string, sm: string, name: string, price: number, cat: string, recognition = rec) =>
    ({ id, supermarket: sm, productName: name, discountedPrice: price, category: cat, recognition, hotScore: 0 });

  it('plain wins over special: lactose-free and demerara lose when a plain one exists', () => {
    expect(pickEssentials([
      r('lf', 'sklavenitis', 'ΔΕΛΤΑ Γάλα Χωρίς λακτόζη 1lt', 1.0, DAIRY),
      r('plain', 'sklavenitis', 'ΔΕΛΤΑ Γάλα Πλήρες 1lt', 1.4, DAIRY),
    ])[0].deal.id).toBe('plain');
    expect(pickEssentials([
      r('dem', 'ab', 'BIOFARMA ΖΑΧΑΡΗ DEMERARA BIO 500γρ', 1.0, P),
      r('w', 'ab', 'ΣΕΒΙΛΛΗ Ζάχαρη Λευκή 1kg', 1.5, P),
    ])[0].deal.id).toBe('w');
  });
  it('size windows: a 2,75 kg instant coffee or a 6 lt milk pack is not a weekly buy', () => {
    const C = 'Πρωινό & Ροφήματα';
    expect(pickEssentials([
      r('big', 'ab', 'NESCAFE Classic 2,75kg', 75.4, C),
      r('ok', 'ab', 'NESCAFE Classic Καφές Στιγμιαίος 200g', 5.64, C),
    ])[0].deal.id).toBe('ok');
    expect(pickEssentials([r('big', 'ab', 'Γάλα Πλήρες 6lt', 3, DAIRY)])).toEqual([]);
  });
  it('dry goods need a recognised BRAND; fresh food does not', () => {
    expect(pickEssentials([r('own', 'discountmarkt', 'Αλεύρι για όλες τις χρήσεις 1κιλ', 0.8, P, { productChains: 2, brandChains: 1, comparisonCount: 1 })])).toEqual([]);
    expect(pickEssentials([r('own', 'discountmarkt', 'Φακές ψιλές 500γρ', 1, P, own)])).toEqual([]);
    expect(pickEssentials([r('egg', 'ab', 'Αυγά Μεσαία 6τεμ', 2, DAIRY, own)])[0].id).toBe('eggs');
  });
});

describe('lead fixes 12-14', () => {
  const def = (id: string) => ESSENTIALS.find((e) => e.id === id)!;
  it('chicken is not a schnitzel or gyros', () => {
    expect(matchesEssential(def('chicken'), 'Αμβροσιάδης Σνίτσελ Κοτόπουλο 400γρ', 'Κρέας & Ψάρι')).toBe(false);
    expect(matchesEssential(def('chicken'), 'Κοπανάκι κοτόπουλο Νιτσιάκος 650g', 'Κρέας & Ψάρι')).toBe(true);
    expect(matchesEssential(def('chicken'), 'Συκωτάκια κοτόπουλου (το κιλό)', 'Κρέας & Ψάρι')).toBe(false);
    expect(matchesEssential(def('chicken'), 'Πίνδος Cordon Bleu Κοτόπουλου 500γρ.', 'Κρέας & Ψάρι')).toBe(false);
  });
  it('the basic mince is beef or mixed, not poultry', () => {
    expect(matchesEssential(def('mince'), 'Αμβροσιάδης Κιμάς Κοτόπουλο 700γρ', 'Κρέας & Ψάρι')).toBe(false);
    expect(matchesEssential(def('mince'), 'Κιμάς (Στήθος-Λάπα) Βόειου Γερμανίας', 'Κρέας & Ψάρι')).toBe(true);
  });
});

describe('contenders: the few rows kept in the cache give the same answer as all of them', () => {
  // Every name matches its kind; stores differ in what they have (only special,
  // no size in the name, nothing) so that every rule of the pick is exercised.
  const kinds: [string, string[]][] = [
    ['Γαλακτοκομικά & Είδη Ψυγείου', ['ΔΕΛΤΑ Γάλα Πλήρες 1lt', 'ΔΕΛΤΑ Γάλα Χωρίς λακτόζη 1lt', 'ΟΛΥΜΠΟΣ Γάλα Ελαφρύ 1,5lt', 'ΦΑΡΜΑ Γάλα Αγελάδος', 'Γάλα Πλήρες 6lt']],
    ['Τυριά & Αλλαντικά', ['Φέτα ΔΩΔΩΝΗ ΠΟΠ σε Άλμη 1kg', 'Τυρί Φέτα ΠΟΠ 400γρ.', 'Φέτα ΗΠΕΙΡΟΣ Βιολογική 400γρ']],
    ['Κάβα', ['ΕΠΙΛΟΓΗ ΜΟΥ COLA 1.5L', 'Coca Cola Zero 1.5L', 'ΒΕΡΓΙΝΑ Μπίρα Lager 4x500ml']],
  ];
  const stores = ['ab', 'lidl', 'mymarket', 'masoutis', 'sklavenitis'];
  let seed = 7;
  const next = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const rows = Array.from({ length: 600 }, (_, i) => {
    const [category, names] = kinds[next(kinds.length)];
    return {
      id: `r${i}`, category, productName: names[next(names.length)], supermarket: stores[next(stores.length)],
      discountedPrice: (50 + next(40) * 10) / 100, hotScore: next(3),
      recognition: { productChains: 1 + next(3), brandChains: 1 + next(4), comparisonCount: next(2) },
    };
  }).filter((r, i) => !(r.supermarket === 'lidl' && i % 7)); // one store with few offers

  it('for every set of stores', () => {
    const kept = essentialContenders(rows);
    expect(kept.length).toBeLessThan(rows.length / 5);
    for (let set = 0; set < 2 ** stores.length; set++) {
      const allow = set === 0 ? null : new Set(stores.filter((_, i) => set & (1 << i)));
      const all = pickEssentials(rows, ESSENTIALS, { allow });
      expect(all.length).toBeGreaterThan(0);
      expect(pickEssentials(kept, ESSENTIALS, { allow })).toEqual(all);
    }
  });
});
