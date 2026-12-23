import { describe, expect, it } from 'vitest';
import { BROWSE_TREE, browsePlace, browseType, isBrowsePath, browseLabels, isFace } from './browse-tree';

const at = (name: string, dept: string | null) => {
  const p = browsePlace(name, dept);
  return p ? [p.cat, p.sub, p.leaf].filter(Boolean).join('/') : null;
};

const HOME = 'Είδη Καθαρισμού & Σπιτιού';

describe('browsePlace', () => {
  it('puts fresh produce in fruit or vegetables, not flavoured goods', () => {
    expect(at('Μήλα Στάρκιν Πύργων Κοζάνης Α΄ Ποιότητα', 'Φρούτα & Λαχανικά')).toBe('fresh/fruit');
    expect(at('Πράσα Ελληνικά Α΄ Ποιότητα', 'Άλλο')).toBe('fresh/veg');
    expect(at('Αχλάδια Κρυστάλλια Ζαγοράς Τιμή Κιλού', 'Φρούτα & Λαχανικά')).toBe('fresh/fruit');
    expect(at('OKF Ανθρακούχο Νερό Γεύση Φράουλα 350ml.', 'Φρούτα & Λαχανικά')).toBe('drinks/water');
    expect(at('Ανατολή Πιπέρι Μαύρο Ολόκληρο Μύλος 45γρ.', 'Φρούτα & Λαχανικά')).toBe('cooking/spices');
  });

  it('decides by the words before «με»', () => {
    expect(at('Τορτελίνι με Τυρί 250g', 'Τυριά & Αλλαντικά')).toBe('pasta/pasta');
    expect(at('Χρυσή Ζύμη Σπιτικά Τρίγωνα Με Τυρί 700γρ', 'Τυριά & Αλλαντικά')).toBe('frozen/pies');
  });

  it('does not read the «Γαλαξίας» store brand as milk', () => {
    expect(at('ΓΑΛΑΞΙΑΣ ΧΑΡΤΙ ΚΟΥΖΙΝΑΣ ΛΕΥΚΟ 766ΓΡ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('home/paper');
    expect(at('Φάρμα Κουκάκη Φρέσκο Γάλα 3,9% Λιπαρά 1lt.', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('dairy/milk/fresh');
  });

  it('moves a wrong department to the right group', () => {
    expect(at('CELLAR ΚΡΑΣΙ ΜΟΣΧΟΦΙΛΕΡΟ 750ML', 'Τυριά & Αλλαντικά')).toBe('drinks/wine');
    expect(at('ΠΕΚΟΡΙΝΟ ΑΜΦΙΛΟΧΙΑΣ ΤΟ ΚΙΛΟ ΠΡ. ΓΑΛΑ ΕΛΛΑΔΑ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('cheese/yellow/hard');
  });

  it('puts coffee under drinks with a third level', () => {
    expect(at('Nescafe Classic Στιγμιαίος Καφές 200g', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/instant');
    expect(at('Λουμίδης Παπαγάλος Ελληνικός Καφές 194g', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/greek');
    expect(at('Lavazza Κάψουλες Espresso 10τεμ', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/espresso');
  });

  it('splits hair and body care to the third level', () => {
    expect(at('Pantene Σαμπουάν Repair 400ml', 'Προσωπική Φροντίδα')).toBe('care/hair/shampoo');
    expect(at('Garnier Nutrisse Βαφή Μαλλιών 6.0', 'Προσωπική Φροντίδα')).toBe('care/hair/colour');
    expect(at('Rexona Αποσμητικό Spray 150ml', 'Προσωπική Φροντίδα')).toBe('care/body/deo');
  });

  it('keeps non-grocery store items and unknowns out', () => {
    expect(at('Parkside Επαναφορτιζόμενο κρουστικό δραπανοκατσάβιδο 20V', 'Άλλο')).toBeNull();
    expect(at('Artisti Italiani Maris Πετσέτα Σώματος Μέντα 70x140cm.', 'Άλλο')).toBeNull();
    expect(at('Hellmann\'s Μαγιονέζα 650ml.', 'Άλλο')).toBe('cooking/sauces');
    expect(at('', 'Κάβα')).toBeNull();
  });

  // Owner 12-16: «ΙΟΝ Σοκοφρέτα φουντουκιού» was in «Πατατάκια, ξηροί καρποί»,
  // «Γιώτης Φαρίνα πορτοκάλι», BCAA «φράουλα ακτινίδιο» and «κέικ λεμόνι» in
  // fruit, «Elite κράκερ πατάτα & θυμάρι» in vegetables.
  // Live check 2026-12-16: «~στικ» read inside «πλαστικό» (dustpans and
  // pegs in Πατατάκια), «Μπισκότα … Σοκολάτα» sat in Σοκολάτες.
  it('lets the first product word pick the snack shelf, brands only when none', () => {
    const SNACKS = 'Σνακ & Γλυκά';
    expect(at('Παπαδοπούλου Μπισκότα Διπλογεμιστά Σοκολάτα 230γρ', SNACKS)).toBe('snacks/biscuits');
    expect(at('MC VITIES Μπισκότα Digestive Σοκολάτα Γάλακτος 167g', SNACKS)).toBe('snacks/biscuits');
    expect(at('Μπισκότα Βουτύρου Καραμέλα 250g', SNACKS)).toBe('snacks/biscuits');
    expect(at('3Bit Σοκολάτα Γάλακτος Κρέμα Μπισκότο 4X65G', SNACKS)).toBe('snacks/chocolate');
    expect(at('Χαλβάς Δραπετσώνας Μπισκότο και Κακάο 450g', SNACKS)).toBe('snacks/candy');
    expect(at('ION Break Σοκολάτα Γάλακτος με γέμιση Μπισκότο Speculoos 100g', SNACKS)).toBe('snacks/chocolate');
    expect(at('Kinder Bueno 43g', SNACKS)).toBe('snacks/wafers');
    expect(at('Φαράσι Πλαστικό με Λάστιχο', 'Άλλο')).toBe('home/clean');
    expect(at('Μανταλάκια Πλαστικά 24 Τεμάχια', 'Άλλο')).toBe('home/laundry');
    expect(at('Νέκταρ Καρέκλα Πλαστική Απλή Χωρίς Μπράτσα Μπεζ Πράσινη', 'Πρωινό & Ροφήματα')).toBeNull();
    expect(at('Κυκλωψ Παγοθήκη Πλαστική Giga', 'Κατεψυγμένα')).toBeNull();
    expect(at('Saltseties Αλμυρά Sticks 250gr', SNACKS)).toBe('snacks/salty');
    expect(at('ΓΙΩΤΗΣ Κρέμα Ζαχαροπλαστικής με γεύση Σοκολάτα Στιγμής 200g', SNACKS)).toBe('cooking/baking');
    expect(at('Bruggen Sunny Muesli Snack Με Σοκολάτα 8x25gr', SNACKS)).toBe('bakery/cereal');
    expect(at('Art & Deco Κερασάκι Ζαχαροπλαστικής 150gr', 'Άλλο')).toBe('cooking/baking');
  });

  it('places by the product word, not its flavour', () => {
    const SNACKS = 'Σνακ & Γλυκά';
    expect(at('ΙΟΝ ΣΟΚΟΦΡΕΤΑ ΜΑΧΙ ΦΟΥΝΤΟΥΚΙ 52ΓΡ.', SNACKS)).toBe('snacks/wafers');
    expect(at('ΙΟΝ Σοκολάτα Αμυγδάλου 100gr', SNACKS)).toBe('snacks/chocolate');
    expect(at('Σοκολάτα Γάλακτος Φουντούκι 300g', SNACKS)).toBe('snacks/chocolate');
    expect(at('Lacta Γκοφρέτα Wafer Φουντούκι 31γρ.', SNACKS)).toBe('snacks/wafers');
    expect(at('Orama Μπισκότα Αμυγδάλου Χειροποίητα', SNACKS)).toBe('snacks/biscuits');
    expect(at('Όλυμπος Χαλβάς Αμύγδαλο Χωρίς Γλουτένη 350γρ.', SNACKS)).toBe('snacks/candy');
    expect(at('Γιώτης Φαρίνα Πορτοκάλι 500gr', 'Είδη Παντοπωλείου')).toBe('cooking/flour');
    expect(at('Gecchele Kεικ Λεμόνι 400gr', SNACKS)).toBe('bakery/pastry');
    expect(at('ON Αμινοξέα Gold Standard BCAA Strawberry & Kiwi 266g', 'Άλλο')).toBeNull();
    expect(at('Elite Crackers Μεσογειακά Πατάτα & Θυμάρι 105gr', 'Φρούτα & Λαχανικά')).toBe('snacks/crackers');
    expect(at('ELITE Κράκερς Μεσογειακά Ρίγανη και Φέτα 3x105g', 'Τυριά & Αλλαντικά')).toBe('snacks/crackers');
    expect(at('Delser Crackers Αλατισμένα 500gr', 'Είδη Παντοπωλείου')).toBe('snacks/crackers');
    expect(at('Νιόκι Πατάτας 500g', 'Φρούτα & Λαχανικά')).toBe('pasta/pasta');
    expect(at('ΔΕΛΤΑ Ρόφημα Αμυγδάλου 1 lt', SNACKS)).toBe('dairy/milk/plant');
    expect(at('Evergreen Αλεύρι Αμυγδάλου Bio 250gr', 'Είδη Παντοπωλείου')).toBe('cooking/flour');
    expect(at('Μοσχοκάρυδο Τριμμένο 40g', 'Είδη Παντοπωλείου')).toBe('cooking/spices');
    expect(at('Πάπρικα Καπνιστή 40 gr', 'Άλλο')).toBe('cooking/spices');
  });

  it('gives nuts and dried fruit their own shelf', () => {
    expect(at('Alesto Selection Αμύγδαλα XXL', 'Σνακ & Γλυκά')).toBe('snacks/nuts');
    expect(at('ΣΚΛΑΒΕΝΙΤΗΣ Ανάμικτοι Ξηροί Καρποί Ωμοί Εισαγωγής 200g', 'Σνακ & Γλυκά')).toBe('snacks/nuts');
    expect(at('Sunsweet Δαμάσκηνα Απύρηνα 250gr', 'Σνακ & Γλυκά')).toBe('snacks/nuts');
    expect(at('Χρυσή Γη Σύκα Ξηρά Εύβοιας 500γρ.', 'Άλλο')).toBe('snacks/nuts');
    expect(at('Pringles Sour Cream & Onion 165gr', 'Σνακ & Γλυκά')).toBe('snacks/salty');
  });

  it('keeps fruit and vegetables to the produce itself', () => {
    expect(at('Αχλάδια Κρυστάλια Ελληνικά Α΄ Ποιότητα', 'Είδη Παντοπωλείου')).toBe('fresh/fruit');
    expect(at('Ελληνικοί λωτοί', 'Άλλο')).toBe('fresh/fruit');
    expect(at('Κινέζικο Λάχανο Τιμή Κιλού', 'Άλλο')).toBe('fresh/veg');
    expect(at('Πιπεριές Φλωρίνης Εγχώριες', 'Φρούτα & Λαχανικά')).toBe('fresh/veg');
    expect(at('Μάνγκο ARDO 450g', 'Κατεψυγμένα')).not.toMatch(/^fresh/);
    expect(at('Κουλτουράκι Λεμόνι 180gr', 'Σνακ & Γλυκά')).not.toMatch(/^fresh/);
    expect(at('Myprotein Clear Whey Orange & Mango 260γρ.', 'Άλλο')).toBeNull();
  });

  it('reads Latin look-alike letters inside Greek words', () => {
    expect(at('Skip Kάψουλες Active Clean 30τεμ', 'Είδη Καθαρισμού & Σπιτιού')).toBe('home/laundry/capsules');
    expect(at('ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Nερό Επιτραπέζιο 6x1,5lt', 'Άλλο')).toBe('drinks/water');
  });

  it('keeps pet food with pets', () => {
    expect(at('Ξηρά Τροφή Purina One Sterilcat Βοδινό και σιτάρι 1,5kg', 'Είδη Κατοικιδίων')).toMatch(/^pets\//);
    expect(at('Vitakraft Τροφή Για Χρυσόψαρα 100ml', 'Είδη Κατοικιδίων')).toMatch(/^pets\//);
    expect(at('Delser Crackers Catering 12g (μερίδα)', 'Άλλο')).toBe('snacks/crackers');
  });

  it('does not read a word inside another word', () => {
    expect(at('Οικογένεια Στεργίου Strudel Μήλο & Κανέλα 125gr', 'Σνακ & Γλυκά')).toBe('bakery/pastry');
    expect(at('BARILLA Σάλτσα Pesto Basilico Limone 190g', 'Είδη Παντοπωλείου')).toBe('cooking/sauces');
    expect(at('3αλφα Φαγόπυρο Βιολογικό 450g', 'Άλλο')).toBe('pasta/pasta');
    expect(at('Κρι Κρι Scooby Doo Μπανάνα 3x150gr', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('dairy/yogurt');
    expect(at('Πατάτες Κάτω Νευροκοπίου Π.Γ.Ε Χύμα', 'Φρούτα & Λαχανικά')).toBe('fresh/veg');
    expect(at('Evergreen Λιναρόσπορος Κοπανιστός Bio 350gr', 'Είδη Παντοπωλείου')).not.toMatch(/^cheese\//);
  });

  it('keeps frozen goods in Κατεψυγμένα', () => {
    expect(at('ΑΒ Κεράσια Κατεψυγμένα 750g', 'Κατεψυγμένα')).toBe('frozen/veg');
    expect(at('Λαβράκι Φιλέτο Σε Μερίδες Κατεψυγμένο 270gr', 'Κρέας & Ψάρι')).toBe('frozen/fish');
    expect(at('Ριζότο με Πεπερόνι Ψημένο Κατεψυγμένο 260gr', 'Είδη Παντοπωλείου')).toBe('frozen/veg');
    expect(at('Μασούτης Τυροπιτάκια Κουρού 800γρ.', 'Κατεψυγμένες Πίτες & Κατεψυγμένες Πίτσες')).toBe('frozen/pies');
    expect(at('ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Κουλούρι Θεσσαλονίκης κτψ 2Χ100γρ', 'Αρτοποιία')).toBe('frozen/pies');
    expect(at('Bounty 6 τεμ 234gr 301ml', 'Κατεψυγμένα')).toBe('frozen/icecream');
    expect(at('Algida Cornetto Classic 125 ml', 'Άλλο')).toBe('frozen/icecream');
    expect(at('Λαβράκι Ελληνικό Τεμ.', 'Κρέας & Ψάρι')).toBe('meat/fish');
  });

  it('keeps smoked fish with fish and smoked chops with cold cuts', () => {
    expect(at('Καπνιστός Σολομός YORK Ατλαντικού 150g', 'Κρέας & Ψάρι')).toBe('meat/fish');
    expect(at('Ifantis Μπριζόλα Χοιρινή Καπνιστή', 'Κρέας & Ψάρι')).toBe('cheese/deli');
    expect(at('Νίκας Φιλέτο Γαλοπούλας Καπνιστό', 'Κρέας & Ψάρι')).toBe('cheese/deli');
  });

  it('lets the product word pick the kind', () => {
    expect(at('Ultrex Men Σαμπουάν Oil Control Refresh Για Λιπαρά Μαλλιά 360ml', 'Προσωπική Φροντίδα')).toBe('care/hair/shampoo');
    expect(at('Pantene Pro-V Classic Clean 360ml', 'Προσωπική Φροντίδα')).toBe('care/hair/shampoo');
    expect(at('JACOBS Στιγμιαίος Καφές Gold 95gr', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/instant');
    expect(at('Nescafe Gold Blend 200g', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/instant');
  });

  it('sends nut butters to spreads, nut drinks to milk and snack-aisle ice cream to the freezer', () => {
    expect(at('ΑΦΟΙ ΧΑΪΤΟΓΛΟΥ Φιστικοβούτυρο Απαλό Vegan 350g', 'Σνακ & Γλυκά')).toBe('bakery/spreads');
    expect(at('HEALTHY HABITS Βούτυρο Αμυγδάλου 180g', 'Σνακ & Γλυκά')).toBe('bakery/spreads');
    expect(at('Όλυμπος Καρπός Ρόφημα Φιστίκι 1lt', 'Σνακ & Γλυκά')).toBe('dairy/milk/plant');
    expect(at('Το Μάννα Biscotti Με Αμύγδαλο 110gr', 'Σνακ & Γλυκά')).toBe('snacks/biscuits');
    expect(at('Μagic Ξυλάκι Double Chocolate 85ml', 'Σνακ & Γλυκά')).toBe('frozen/icecream');
    expect(at('Fanta USA Banana Chocolate 500ml', 'Σνακ & Γλυκά')).toBe('drinks/soft');
    expect(at('Ice Dream Παγωτά Χωνάκια Βανίλια/Σοκολάτα 130ml x6', 'Σνακ & Γλυκά')).toBe('frozen/icecream');
  });

  it('keeps a scent or flavour word from pulling goods out of a non-food aisle', () => {
    expect(at('Dove Σαπούνι Αμυγδάλου 90γρ', 'Προσωπική Φροντίδα')).toBe('care/body/soap');
    expect(at('Αμυγδαλόψιχα Ψημένη & Ανάλατη Θεσσαλίας 200g', 'Κάβα')).toBe('snacks/nuts');
  });
});

describe('tree', () => {
  it('has unique ids and a catch-all only at the end of a list', () => {
    const groups = new Set<string>();
    for (const g of BROWSE_TREE) {
      expect(groups.has(g.id)).toBe(false);
      groups.add(g.id);
      const subs = new Set(g.subs.map((s) => s.id));
      expect(subs.size).toBe(g.subs.length);
      if (g.fallback) expect(subs.has(g.fallback)).toBe(true);
      for (const s of g.subs) {
        if (!s.leaves) continue;
        s.leaves.slice(0, -1).forEach((l) => expect(l.terms.length).toBeGreaterThan(0));
      }
    }
  });

  it('validates paths and gives labels', () => {
    expect(isBrowsePath('drinks', 'coffee', 'greek')).toBe(true);
    expect(isBrowsePath('drinks', 'nope')).toBe(false);
    expect(isBrowsePath('drinks', null, 'greek')).toBe(false);
    expect(browseLabels('drinks', 'coffee', 'greek')).toEqual({ cat: 'Ποτά', sub: 'Καφές', leaf: 'Ελληνικός' });
  });
});

describe('fillings', () => {
  it('never makes a filled product fruit', () => {
    expect(at('7Days Γλυκό Strudel με Γέμιση Μήλο & Κανέλα 85 g', 'Σνακ & Γλυκά')).not.toBe('fresh/fruit');
  });
});

describe('drinks', () => {
  it('keeps tea, iced tea and cocoa desserts apart', () => {
    expect(at('Τσάι Βουνού Μακεδονίας 10x1.5g', 'Πρωινό & Ροφήματα')).toBe('drinks/tea');
    expect(at('Lipton Κρύο Τσάι Ροδάκινο 330ml', 'Κάβα')).toBe('drinks/soft');
    expect(at('ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Πασατέμπος Ψημένος Ανάλατοι 80γρ', 'Σνακ & Γλυκά')).toBe('snacks/nuts');
    expect(at('My Gusto Χαλβάς Κακάο 400g', 'Σνακ & Γλυκά')).toBe('snacks/candy');
  });
});

// Third level for milk and cheese (2026-12-14): each leaf is found by its own
// words; a name that matches none stays at the subgroup (no blind catch-all).
describe('milk and cheese kinds', () => {
  const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
  const CHEESE = 'Τυριά & Αλλαντικά';
  it('tells milk kinds apart', () => {
    expect(at('Τρίκκη Γάλα Φρέσκο BΩ Πλήρες 3,9% Λιπαρά 1lt', DAIRY)).toBe('dairy/milk/fresh');
    expect(at('GMUNDNER MILCH Γάλα Υψηλής Παστερίωσης Ελαφρύ 1lt', DAIRY)).toBe('dairy/milk/uht');
    expect(at('ΔΕΛΤΑ μμμMilk Γάλα Υψηλής Παστερίωσης Χωρίς λακτόζη 1lt', DAIRY)).toBe('dairy/milk/lactosefree');
    expect(at('ΒΛΑΧΑΣ Συμπυκνωμένο Γάλα Ελαφρύ 6x410g', DAIRY)).toBe('dairy/milk/evaporated');
    expect(at('ΠΙΕΣΤΟ Γάλα Ζαχαρούχο Συμπυκνωμένο 397g', DAIRY)).toBe('dairy/milk/evaporated');
    expect(at('Όλυμπος Μεγαλώνω Γάλα Κατσικίσιο 3,5% Λιπαρά TGA 1lt.', DAIRY)).toBe('dairy/milk/goat');
    expect(at('FARMER ΓΑΛΑ ΚΑΚΑΟ 500ML.', DAIRY)).toBe('dairy/milk/chocolate');
    expect(at('Alpro Ρόφημα Βρώμης 1lt', DAIRY)).toBe('dairy/milk/plant');
    // «Γάλα Καρύδας» is not milk: it used to sit with plain milk and leak into «Για σένα» for milk buyers.
    expect(at('Oriental Express Γάλα Καρύδας', DAIRY)).toBe('dairy/milk/plant');
    expect(at('Γάλα Αμυγδάλου Χωρίς Ζάχαρη 1lt', DAIRY)).toBe('dairy/milk/plant');
  });
  it('a milk matching no kind stays at «milk»', () => {
    expect(at('Δέλτα Του Τόπου Μας Γάλα Πλήρες 3,7% Λιπαρά 1lt.', DAIRY)).toBe('dairy/milk');
  });
  it('tells cheeses apart', () => {
    expect(at('Πηλιαγνό Φέτα Σε Άλμη ΠΟΠ 400γρ.', CHEESE)).toBe('cheese/white/feta');
    expect(at('Μυζήθρα Κρήτης 500γρ', CHEESE)).toBe('cheese/white/fresh');
    expect(at('Κασέρι Δωδώνη 400γρ', CHEESE)).toBe('cheese/yellow/kasseri');
    expect(at('Γραβιέρα Κρήτης ΠΟΠ 400γρ', CHEESE)).toBe('cheese/yellow/graviera');
    expect(at('Kerrygold Regato Τυρί Τριμμένο 400gr', CHEESE)).toBe('cheese/yellow/grated');
    expect(at('Μπέλας Ημίσκληρο Τυρί Light 10% Λιπαρά Για Τοστάκι', CHEESE)).toBe('cheese/yellow/light');
    expect(at('Alpiland Τυρί Edam Φέτες 500gr', CHEESE)).toBe('cheese/yellow/edam');
    expect(at('Τυρί DIROLLO Classic σε φέτες 350g', CHEESE)).toBe('cheese/yellow/sliced');
    expect(at('Arla Τυρί Κρέμα Φρέσκο Χωρίς Γλουτένη 300γρ.', CHEESE)).toBe('cheese/spread');
  });
  it('tells detergents apart (owner 12-16: «απορρυπαντικό» needs kinds)', () => {
    expect(at('Skip Υγρό Απορρυπαντικό Πλυντηρίου Ultimate 32μεζ 1,44lt', HOME)).toBe('home/laundry/liquid');
    expect(at('Yγρό Πλυντηρίου Ρούχων Cajoline 34 Μεζούρες', HOME)).toBe('home/laundry/liquid');
    expect(at('Dixan Απορρυπαντικό Πλυντηρίου Ρούχων Σκόνη Φρεσκάδα Ωκεανού 68mez. 3,4kg.', HOME)).toBe('home/laundry/powder');
    expect(at('Ariel All In 1 Pods Extra Clean Απορρυπαντικό Πλυντηρίου Ρούχων 12τεμ.', HOME)).toBe('home/laundry/capsules');
    expect(at('Soupline Μαλακτικό Συμπυκνωμένο Μανόλια-Λεβάντα 80μεζ 1,6L', HOME)).toBe('home/laundry/softener');
    expect(at('Vanish Oxi Action Ενισχυτικό Πλύσης Σκόνη Pink 500γρ.', HOME)).toBe('home/laundry/stains');
    expect(at('CALGON Αποσκληρυντικό Νερού Πλυντηρίου Ρούχων Ταμπλέτες 30 Τεμάχια', HOME)).toBe('home/laundry/machine');
    // Dishwasher products are not «Ρούχα», even though they are «απορρυπαντικό».
    expect(at('FINISH Powerball Quantum All in 1 Απορρυπαντικό Πλυντηρίου Πιάτων Ταμπλέτες Λεμόνι 120τεμ', HOME)).toBe('home/kitchen/dishwasher');
    expect(at('DROLIO Απορρυπαντικό Πιάτων Υγρό με άρωμα Λεμόνι 500ml', HOME)).toBe('home/kitchen/dishes');
    expect(at('PALMOLIVE ΠΙΑΤΩΝ ORGINAL 500ML', HOME)).toBe('home/kitchen/dishes');
    expect(at('MrGrand Συρματάκι Πιάτων', HOME)).toBe('home/kitchen/sponges');
    expect(at('MrGrand Μεμβράνη Διαφανής 50Mx30cm.', HOME)).toBe('home/kitchen/wrap');
    expect(at('Ελληνικό λάχανο άσπρο', 'Φρούτα & Λαχανικά')).not.toMatch(/^home\//);
    expect(at('NEOMAT Aromatherapy Απορρυπαντικό Πλυντηρίου Ρούχων Υγρό Feel Good Blue Lotus 32 Μεζούρες', HOME)).toBe('home/laundry/liquid');
    expect(at('Skip Απορρυπαντικό Πλυντηρίου Kάψουλες Cajoline Ultimate 39M 823gr', HOME)).toBe('home/laundry/capsules');
    expect(at('My Home Απορρυπαντικό Πλυντηρίου Ρούχων Σακούλα Spring 14μεζ 700gr', HOME)).toMatch(/^home\/laundry/);
    expect(at('Sanitas Σακούλες Απορριμμάτων Με Κορδόνι 45lt', HOME)).toBe('home/kitchen/wrap');
    expect(at('MrGrand Σακούλα Απορριμμάτων Με Χειρολαβές 52x56cm. 2x30τεμ.', HOME)).toBe('home/kitchen/wrap');
    // A herb in a small bag is not a bin bag.
    expect(at('Ρίγανη Σακουλάκι 100g', 'Είδη Παντοπωλείου')).not.toMatch(/^home\//);
  });
  it('names the kinds and the «other» of a subgroup', () => {
    expect(browseType({ cat: 'dairy', sub: 'milk', leaf: 'uht' })).toEqual({ key: 'dairy/milk/uht', label: 'Υψηλής παστερίωσης' });
    expect(browseType({ cat: 'dairy', sub: 'milk', leaf: null })).toEqual({ key: 'dairy/milk', label: 'Άλλα γάλατα', other: true });
    expect(browseType({ cat: 'dairy', sub: 'yogurt', leaf: null })).toEqual({ key: 'dairy/yogurt', label: 'Γιαούρτι' });
    expect(browseType({ cat: 'x', sub: 'y', leaf: null })).toBeNull();
  });

  it('keeps baby formula out of «Γάλα» (seen on Προσφορές 12-16)', () => {
    expect(browsePlace('ΓΙΩΤΗΣ Sanilac 2 Γάλα 2ης Βρεφικής Ηλικίας σε Σκόνη 400g', 'Γαλακτοκομικά & Είδη Ψυγείου')).toMatchObject({ cat: 'baby', sub: 'food' });
    expect(browsePlace('ΝΟΥΝΟΥ Γάλα Υψηλής Παστερίωσης 1lt', 'Γαλακτοκομικά & Είδη Ψυγείου')).toMatchObject({ cat: 'dairy', sub: 'milk' });
    expect(browsePlace('NAN Γάλα Νηπιακό Σκόνη Optipro Νο4 2+ Ετών 800gr', 'Βρεφικά Είδη')).toMatchObject({ cat: 'baby', sub: 'food' });
    expect(browsePlace('Sanilac 2 Γάλα Παιδικό 400 g', 'Γαλακτοκομικά & Είδη Ψυγείου')).toMatchObject({ cat: 'baby', sub: 'food' });
    // Baby yoghurt stays with the yoghurts, in the fridge aisle.
    expect(browsePlace('ΚΡΙ ΚΡΙ Βρεφικό Γιαούρτι 2 X 140 gr', 'Γαλακτοκομικά & Είδη Ψυγείου')).toMatchObject({ cat: 'dairy', sub: 'yogurt' });
  });

  it('reads «πουρέ» only as a word («Γαλακτομπουρεκάκια» is no mash, 12-19)', () => {
    expect(at('CONFISERIE FIRENZE Γαλακτομπουρεκάκια', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('dairy/desserts');
    expect(at('KNORR Πουρές Πατάτας 125g', 'Είδη Παντοπωλείου')).toBe('canned/mash');
    expect(at('ΜΕΛΙΣΣΑ πουρές ντομάτας', 'Είδη Παντοπωλείου')).toBe('canned/mash');
  });

  it('does not find a short word inside another word (12-22)', () => {
    // «σκορ» (moths) in «σκόρδο», «ανδρ» (men) in «κόλιανδρο», «γατ» (cat) in
    // «μπουγάτσα», «ματια» (eyes) in «κομμάτια», «ρουχ» (clothes) in «πιτυρούχο».
    expect(at('Σκόρδο Τριμμένο 50g', 'Είδη Παντοπωλείου')).toBe('cooking/spices');
    expect(at('Ifantis Σκορδαλιά 250gr', 'Σαλάτες & Αλοιφές')).toBe('cheese/dips');
    expect(at('MCCORMICK Κόλιανδρο τριμμένο 24g', 'Είδη Παντοπωλείου')).toBe('cooking/spices');
    expect(at('KARDIS Μπουγάτσα Θεσσαλονίκης με φέτα', 'Τυριά & Αλλαντικά')).toBe('bakery/pies');
    expect(at('ΡΙΓΑΤΟΝΙ ΗΛΙΟΣ 500ΓΡ', 'Είδη Παντοπωλείου')).toBe('pasta/pasta');
    expect(at('Vegifresh Κρεμμύδι Λευκό Κομμένο Πλυμένο 170γρ.', 'Φρούτα & Λαχανικά')).toBe('fresh/veg');
    expect(at('Πανάκια Πατώματος Λεβάντα 50 Τεμάχια', 'Άλλο')).toBe('home/clean');
    expect(at("Χρυσά Αυγά Φρέσκα Ελληνικά Α' Μεγάλα 15x63-73γρ.", 'Είδη Παντοπωλείου')).toBe('dairy/eggs');
    // The words themselves still work.
    expect(at('Aroxol Σκοροκτόνο 2 τεμ', HOME)).toBe('home/insects');
    expect(at('Whiskas Τροφή Γάτας 400g', 'Είδη Κατοικιδίων')).toBe('pets/cat');
    expect(at('Αφρός Ξυρίσματος Ανδρικός', 'Προσωπική Φροντίδα')).toBe('care/shave');
  });

  it('keeps food creams out of the skin creams, and skin creams in', () => {
    expect(at('ECONOMY Κρέμα Φυτική Μαγειρικής 500ml', 'Είδη Παντοπωλείου')).toBe('dairy/cream');
    expect(at('Papadimitriou Kalamata Κρέμα Balsamico 500ml', 'Είδη Παντοπωλείου')).toBe('cooking/oil');
    expect(at('Farmer Κρέμα Κακάο Φουντουκόπαστα 400gr', 'Πρωινό & Ροφήματα')).toBe('bakery/spreads');
    expect(at('Κρουασάν Κρέμα Κακάο 70g', 'Σνακ & Γλυκά')).toBe('bakery/pastry');
    expect(at('Κρέμα Ημέρας Ενυδατική 50ml', 'Προσωπική Φροντίδα')).toBe('care/body/moist');
    expect(at("L'oreal Garnier Κρέμα Sorbet Hyaluron 85ml.", 'Προσωπική Φροντίδα')).toBe('care/women');
  });

  it('puts bagged salads with the salads and Χαλβατζή beetroot with the vegetables', () => {
    expect(at('Μπάρμπα Στάθης Σαλάτα Δροσερή Οικογενειακή 400γρ.', 'Φρούτα & Λαχανικά')).toBe('fresh/salads');
    expect(at('ΑΓΡΟΚΗΠΟΣ ΧΑΛΒΑΤΖΗ Παντζάρια Μπουκιές στον Ατμό 250g', 'Φρούτα & Λαχανικά')).toBe('canned/veg');
    expect(at('Χαλβάς Μακεδονικός Βανίλια 400g', 'Σνακ & Γλυκά')).toBe('snacks/candy');
  });

  it('goes by what the product is before its flavour and its aisle (12-22)', () => {
    expect(at('Maggi Noodles Κοτόπουλο 59,2γρ.', 'Κρέας & Ψάρι')).toBe('pasta/pasta');
    expect(at('MAGGI Κύβοι Ζωμού Λαχανικών 18 Τεμάχια 180g', 'Φρούτα & Λαχανικά')).toBe('cooking/stock');
    expect(at('KNORR Ζωμός Οσπρίων 12 Κύβοι 120g', 'Είδη Παντοπωλείου')).toBe('cooking/stock');
    expect(at('MAGGI Air Fryer Mix Cheesy Crispy Chicken 70g', 'Είδη Παντοπωλείου')).toBe('cooking/spices');
    expect(at('Αλλατίνη Goody Κανέλα 185gr', 'Σνακ & Γλυκά')).toBe('snacks/biscuits');
    expect(at('TABBY Μπούτι Κοτόπουλο με Γέμιση Κρέμας Πραλίνας Φουντουκιού 50γρ', 'Κρέας & Ψάρι')).toBe('snacks/chocolate');
    expect(at('ΟΛΥΜΠΟΣ Γάλα Κατσικίσιο Freelact Ελαφρύ 1lt', 'Κρέας & Ψάρι')).toBe('dairy/milk/goat');
    expect(at('Δωδώνη Παραδοσιακό Γιαούρτι Κατσικίσιο 200γρ', 'Κρέας & Ψάρι')).toBe('dairy/yogurt');
    expect(at('Γιαούρτι Απλά Στραγγάτο 2% 1kg', 'Άλλο')).toBe('dairy/yogurt');
    // The same words where they are not the product.
    expect(at('Κατσίκι Μπούτι Ελληνικό Νωπό', 'Κρέας & Ψάρι')).toBe('meat/meat');
    expect(at('Κύβοι Νεαρού Μοσχαριού Ολλανδίας 700g', 'Κρέας & Ψάρι')).toBe('meat/meat');
    expect(at('Noodles Κοτόπουλο High Protein Meals 350g', 'Κατεψυγμένα')).toBe('frozen/meat');
  });

  it('keeps fruit in the name of other things out of the fruit (12-22)', () => {
    const FRUIT = 'Φρούτα & Λαχανικά';
    expect(at('Δημητριακά με Μήλο & Κανέλα 375g', FRUIT)).toBe('bakery/cereal');
    expect(at('ΦΑΓΕ Fruyo Επιδόρπιο Γιαουρτιού Μπανάνα 170g', FRUIT)).toBe('dairy/yogurt');
    expect(at('Ντόνατ Φράουλα 60g', FRUIT)).toBe('bakery/pastry');
    expect(at('Μαρμελάδα Βερίκοκο 370g', FRUIT)).toBe('bakery/spreads');
    expect(at('Liposan Κεράσι 4.8g', FRUIT)).toBe('care/women');
    expect(at('Ξύδι από Κρασί 400ml', 'Κάβα')).toBe('cooking/oil');
    expect(at('Πατάτες Baby 1kg', 'Βρεφικά Είδη')).toBe('fresh/veg');
    expect(at('Αρνάκι Γάλακτος Νωπό', 'Κρέας & Ψάρι')).toBe('meat/meat');
    expect(at('Φρουτοσαλάτα Ανανάς Ακτινίδιο 200g', 'Σαλάτες & Αλοιφές')).toBe('fresh/fruit');
    expect(at('Farmer Κομπόστα Φρουτοσαλάτα 500g', 'Σαλάτες & Αλοιφές')).toBe('canned/veg');
    expect(at('Σχοινόπρασο Εγχώριο 25g', FRUIT)).toBe('fresh/veg'); // no «οίνος»
    expect(at('Φυστικοβούτυρο Τραγανό 350g', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('bakery/spreads');
    expect(at('Μπάρα Χουρμά Φυστικοβούτυρο 35g', null)).toBe('bakery/bars');
  });

  it('keeps household things and food with the same words apart (12-22)', () => {
    expect(at('Γκαζόζα ΕΨΑ 330ml', 'Κάβα')).toBe('drinks/soft');
    expect(at('Φέτα ΠΟΠ Δοχείο 1kg', 'Τυριά & Αλλαντικά')).toBe('cheese/white/feta');
    expect(at('Χάρτινα Καλαμάκια 50τεμ', HOME)).toBe('home/kitchen');
    expect(at('Καλαμάκια Κοτόπουλο Νωπά 500g', 'Κρέας & Ψάρι')).toMatch(/^meat\//);
  });

  it('is not led astray by one odd word in a leaflet name (12-23)', () => {
    expect(at('GALAXY κρέμα βαλσάμικο 250ml', null)).toBe('cooking/oil');
    expect(at('ΓΛΥΚΕΜΑ κρέμα αραβοσίτου βανίλια 37γρ 3τεμ', null)).toBe('cooking/baking');
    expect(at('εκλεκτό Gourmet πεπερόνε 310γρ', null)).toBe('cheese/deli');
    expect(at('ROYAL τρίγωνα τυράκια πλήρη / light 8τεμ 140γρ', null)).toBe('cheese/spread');
    expect(at('ΚΑΡΠΟΙ ΖΩΗΣ κοκτέιλ mix ξηρών καρπών 160γρ', null)).toBe('snacks/nuts');
    expect(at('GREEN mocktails pink grapefruit 330ml 4τεμ', null)).toBe('drinks/soft');
    expect(at('Μηλοκλέφτης Pink Splash 330ml', 'Κάβα')).toBe('drinks/spirits');
    expect(at('ελλήνων στάχυ Κουσκουσάκι με γάλα και αυγά 500γρ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('pasta/pasta');
    expect(at('VINCINNI honey cakes πορτοκάλι / κεράσι 350γρ', 'Φρούτα & Λαχανικά')).toBe('bakery/pastry');
    expect(at('NICO LAZARIDI "Ρήγας Κούπα" ερυθρός ξηρός οίνος 750ml', 'Κάβα')).toBe('drinks/wine');
    expect(at('SANITAS αλουμινόχαρτο 20 μέτρα', HOME)).toBe('home/kitchen/wrap');
    expect(at('ελλήνων στάχυ Αλεύρι για τσουρέκια 1κιλ', 'Αρτοποιία')).toBe('cooking/flour');
    expect(at('Κρις Κρις Premium Πίτες Με Αλεύρι Ολικής 510γρ.', 'Αρτοποιία')).toBe('bakery/bread');
  });

  it('knows the words of ΑΒ\'s Christmas counters (12-23)', () => {
    const MEAT = 'Κρέας & Ψάρι';
    const CHEESE = 'Τυριά & Αλλαντικά';
    for (const name of ['Φρέσκο Κουνέλι Ελληνικό', 'Φρέσκια Γουρουνοπούλα Ελληνική', 'Αγριογούρουνο Μαριναρισμένο', 'Φρέσκο Ρολό Μαύρου Χοίρου']) expect(at(name, MEAT)).toBe('meat/meat');
    expect(at('Parmigiano Reggiano Π.Ο.Π. Ιταλίας', CHEESE)).toMatch(/yellow\/hard$/);
    expect(at('ΓΥΠΑΣ Μιτατοτύρι Καυτερό', CHEESE)).toMatch(/\/yellow/);
    expect(at('Κεφαλογραβιέρα Αμφιλοχίας ΜΠΟΥΤΣΩΛΗ', CHEESE)).toMatch(/\/yellow/); // no «μπούτι»
    expect(at('Ζαμπόν Μπούτι Καπνιστό', CHEESE)).toMatch(/\/deli/);
    expect(at('Cinnamon Roll 125g', null)).toBe('bakery/pastry');
  });

  it('does not freeze a jar because a leaflet reader said so (12-23)', () => {
    expect(at('Ο ΜΠΑΞΕΣ αγγουράκια τουρσί μικρά στραγγιστό βάρος 190γρ 350γρ', 'Κατεψυγμένα')).toBe('cooking/olives');
    expect(at('Ο ΜΠΑΞΕΣ πολτός ψητής μελιτζάνας 520γρ', 'Κατεψυγμένα')).toBe('canned/veg');
    expect(at('ΕΚΛΕΚΤΗ ΣΟΔΕΙΑ ελληνικό σπανάκι 1κιλ', 'Κατεψυγμένα')).toBe('frozen/veg');
  });

  it('knows whose photo may stand for a whole group', () => {
    expect(isFace('meat', 'poultry', 'Mimikos Κοπανάκια Κοτόπουλο Ελληνικό Νωπό 590gr')).toBe(true);
    expect(isFace('meat', 'poultry', 'MAGGI Air Fryer Mix Cheesy Crispy Chicken 70g')).toBe(false);
    expect(isFace('dairy', 'cream', 'ΦΑΓΕ Κρέμα Γάλακτος Πλήρες')).toBe(false);
    // Every set kind names a real subgroup.
    for (const g of BROWSE_TREE) if (g.face) expect(g.subs.map((s) => s.id)).toContain(g.face.sub);
  });

  it('leaves out what has no shelf instead of filing protein powder under make-up', () => {
    expect(at('Biotechusa Πρωτεΐνη 100% Ορού Γάλακτος Φράουλα 400gr', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBeNull();
    expect(at('Bianco Καφετιέρα Μαύρη', HOME)).toBeNull();
    expect(at('JACQMOTTE Φίλτρα Καφετιέρας Νο4 40τεμ', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/filter');
  });
});
