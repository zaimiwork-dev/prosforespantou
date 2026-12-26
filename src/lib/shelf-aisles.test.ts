import { describe, expect, it } from 'vitest';
import { isNeverShelved, learnAisles, placeAll, placeByAisles, ruleOf, shelfAisle, withMaker, type StoreAisle } from './shelf-aisles';

type A = [store: string, aisle: string];
const aisles = (list: A[]): StoreAisle[] => list.map(([store, aisle]) => ({ store, aisle }));
const path = (p: ReturnType<typeof placeByAisles>) => (p ? [p.cat, p.sub, p.leaf].filter(Boolean).join('/') : null);
const at = (name: string, dept: string | null, ...list: A[]) => path(placeByAisles(name, dept, aisles(list), new Map()));

const CEREAL: A = ['mymarket', 'Πρωινό, Ροφήματα & Καφές > Δημητριακά'];
const FRUIT = 'Φρούτα & Λαχανικά';

describe('placeByAisles', () => {
  it('half listens to Lidl\'s site, which files by machine', () => {
    const frozen: A = ['lidl', 'Κατεψυγμένα τρόφιμα > Πίτσα & Σνακ TK'];
    // The name has a word for the freezer: it is frozen. No word: the name decides.
    expect(at('DELUXE Τούρτα', null, frozen)).toBe('frozen/icecream');
    expect(at('OCEAN SEA Φιλέτο σολομού χωρίς δέρμα', null, ['lidl', 'Κατεψυγμένα τρόφιμα > Κατεψυγμένα ψάρια και θαλασσινά'])).toBe('frozen/fish');
    expect(at('ARGUS Ελληνική μπύρα Lager 5% Vol.', 'Κάβα', ['lidl', 'Κρέας & Πουλερικά > Χοιρινό κρέας'])).toMatch(/^drinks\/beer/);
    expect(at('Λευκός οίνος ξηρός Π.Γ.Ε. Στερεά Ελλάδα', 'Κάβα', ['lidl', 'Προϋπολογισμός > Απορρυπαντικά & φροντίδα ρούχων'])).toMatch(/^drinks\/wine/);
    // The name says nothing: the aisle's likeliest shelf.
    expect(at('FAVORINA Χριστουγεννιάτικες φιγούρες', null, ['lidl', 'Γλυκά & Σνακ > Προϊόντα σοκολάτας'])).toBe('snacks/chocolate');
    // Not food: no shelf, whatever word it carries.
    expect(at('FISCHER Σετ βύσματα και βίδες', null, ['lidl', 'Κατάστημα DIY & κήπος > Εργαστήριο & Υλικό'])).toBeNull();
    // Another store has a real aisle for it: that one speaks.
    expect(at('Nutella Πραλίνα 400g', null, ['lidl', 'Κατεψυγμένα τρόφιμα > Παγωτό'], ['mymarket', 'Πρωινό > Πραλίνες'])).toBe('bakery/spreads');
  });

  it('puts a cereal with apple where the store keeps it, not with the fruit', () => {
    expect(at('Crunchy Apple Κανέλα 375g', FRUIT, CEREAL)).toBe('bakery/cereal');
    expect(at('Μήλα Φούτζι 1kg', FRUIT, ['mymarket', 'Φρούτα & Λαχανικά > Φρούτα & Λαχανικά'])).toBe('fresh/fruit');
  });

  it('lets the name choose among the shelves of one aisle', () => {
    const produce: A = ['mymarket', 'Φρούτα & Λαχανικά > Φρούτα & Λαχανικά'];
    expect(at('Τομάτες Κιλού', FRUIT, produce)).toBe('fresh/veg');
    expect(at('Μπανάνες Κιλού', FRUIT, produce)).toBe('fresh/fruit');
  });

  it('is the name alone when no store says anything', () => {
    expect(at('Μήλα Φούτζι 1kg', FRUIT)).toBe('fresh/fruit');
    expect(at('Άγνωστο Προϊόν 100g', null)).toBeNull();
  });

  it('does not guess from a broad aisle alone', () => {
    const learned = new Map([['ab|βασικα', new Map<string, string[] | null>([['pasta', null], ['cooking', null], ['canned', null]])]]);
    expect(placeByAisles('Άγνωστο Προϊόν 100g', null, aisles([['ab', 'Βασικά']]), learned)).toBeNull();
    expect(path(placeByAisles('Ρύζι Καρολίνα 500g', null, aisles([['ab', 'Βασικά']]), learned))).toBe('pasta/rice');
  });

  it('takes only cleaning things from the one aisle ΑΒ has for the whole house', () => {
    const house: A = ['ab', 'Καθαριστικά - Χαρτικά & είδη σπιτιού'];
    expect(at('Σόμπα Χαλαζία 800W 1 Τεμάχιο', null, house)).toBeNull();
    expect(at('FABER Μολύβια Νο2 Μαύρα Σετ 6 Τεμάχια', null, house)).toBeNull();
    expect(at('Φαράσι Πλαστικό 1 Τεμάχιο', null, house)).toBe('home/clean');
    expect(at('Μανταλάκια Πλαστικά 24 Τεμάχια', null, house)).toBe('home/laundry/drying');
    expect(at('ΑΒ Χλωρίνη 2lt', null, house)).toBe('home/clean');
    // Its offers carry our department «Είδη Καθαρισμού & Σπιτιού» too: still no cleaning thing.
    const HOME = 'Είδη Καθαρισμού & Σπιτιού';
    expect(at('GREEN PAN Τηγάνι 28cm', HOME, house)).toBeNull();
    expect(at('Αποχνουδωτής Ρούχων 1 Τεμάχιο', HOME, house)).toMatch(/^home\//);
  });

  it('takes the department a leaflet importer decided as the aisle (scripts/ab-leaflet)', () => {
    expect(at('Φρέσκο Ρολό Μαύρου Χοίρου με κάστανα', 'Κρέας & Ψάρι', ['ab', 'Κρέας & Ψάρι'])).toBe('meat/meat');
    expect(at('DULCE speculoos 180g', 'Αρτοποιία', ['ab', 'Αρτοποιία'])).toBe('snacks/biscuits');
    expect(at('Κορμός με φρούτα 400g', 'Αρτοποιία', ['ab', 'Αρτοποιία'])).toBe('bakery/pastry');
    expect(at('Κεφαλογραβιέρα Π.Ο.Π. Αμφιλοχίας ΜΠΟΥΤΣΩΛΗ', 'Τυριά & Αλλαντικά', ['ab', 'Τυριά & Αλλαντικά'])).toMatch(/\/yellow/);
    expect(at('MONOPOLY Barbie', 'Άλλο', ['ab', 'Παιχνίδια'])).toBeNull();
  });

  it('takes the shelf we found for a leaflet offer, where no store has an aisle for it (scripts/lib/dm-shelves)', () => {
    const ours: A = ['discountmarkt', shelfAisle({ cat: 'cheese', sub: 'yellow' })];
    expect(ours[1]).toMatch(/^Τυριά & Αλλαντικά > /);
    expect(at('ΧΩΡΙΑΝΟ φέτες γκούντα 400γρ', null, ours)).toMatch(/^cheese\/yellow/);
    expect(at('Crunchy Apple Κανέλα 375g', FRUIT, ours, CEREAL)).toBe('bakery/cereal');
    expect(at('Φρυγανιέρα', 'Άλλο', ['discountmarkt', shelfAisle(null)])).toBeNull();
    expect(shelfAisle({ cat: 'cheese', sub: 'nothing' })).toBe('');
    // Lidl has aisles of its own, one of them with the very words of ours.
    const lidls: A = ['lidl', shelfAisle({ cat: 'drinks', sub: 'water' }, 'lidl')];
    expect(lidls[1]).toBe('Φυλλάδιο > Ποτά > Νερό');
    expect(at('CHEF SELECT Ρώσικη', 'Σαλάτες & Αλοιφές', lidls)).toBe('drinks/water');
    expect(at('CHEF SELECT Ρώσικη', 'Σαλάτες & Αλοιφές', ['lidl', 'Ποτά > Νερό'])).toBe('cheese/dips');
    expect(at('Φρυγανιέρα', 'Άλλο', ['lidl', shelfAisle(null, 'lidl')])).toBeNull();
    expect(shelfAisle({ cat: 'cheese', sub: 'nothing' }, 'lidl')).toBe('');
    // The same words as an aisle of a store are the store's own.
    const potatoes = shelfAisle({ cat: 'frozen', sub: 'potatoes' });
    const learned = new Map([[`galaxias|${potatoes}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ'), new Map<string, string[] | null>([['frozen', ['potatoes']]])]]);
    expect(path(placeByAisles('Mc Cain Airfryer Chips 600gr', 'Κατεψυγμένα', aisles([['bazaar', 'kataryxi'], ['galaxias', potatoes]]), learned))).toBe('frozen/potatoes');
  });

  it('waits for the name of a product the store lists as «.»', () => {
    expect(at('.', null, ['ab', 'Κάβα, αναψυκτικά, νερά, ξηροί καρποί'])).toBeNull();
    expect(at('BERTAGNI .', null, ['ab', 'Βασικά τυποποιημένα τρόφιμα'])).toBeNull();
  });

  it('keeps appliances off the shelves and coffee filters with the coffee', () => {
    expect(at('Βραστήρας 1.7lt', null, ['mymarket', 'Κουζίνα, Μικροσυσκευές & Σπίτι > Μικροσυσκευές'])).toBeNull();
    expect(at('Φίλτρα Καφέ Νο4', null, ['masoutis', 'Είδη Οικιακής > Εργαλεία Κουζίνας'])).toBe('drinks/coffee/filter');
  });

  it('reads «για Σάντουιτς» in an aisle as bread', () => {
    expect(at('Καρβέλι Ολικής 500g', null, ['mymarket', 'Αρτοζαχαροπλαστείο & Snacks > Ψωμί για Σάντουιτς'])).toBe('bakery/bread');
  });

  it('gives each store one voice, and the same answer in any order', () => {
    const list: A[] = [CEREAL, ['galaxias', 'Σνακς > Μπισκότα'], ['bazaar', 'glyka-almyra-snak-zacharodi'], ['masoutis', 'Πρωινά > Δημητριακά']];
    const first = at('Crunchy Bites 300g', null, ...list);
    expect(first).toBe('bakery/cereal');
    expect(at('Crunchy Bites 300g', null, ...[...list].reverse())).toBe(first);
    // Two against one.
    expect(at('Crunchy Bites 300g', null, CEREAL, ['masoutis', 'Πρωινά > Δημητριακά'], ['galaxias', 'Σνακς > Μπισκότα'])).toBe('bakery/cereal');
  });
});

describe('ruleOf', () => {
  it('reads an aisle in Greek and in the slugs of the shops', () => {
    expect([...(ruleOf({ store: 'mymarket', aisle: CEREAL[1] }) as Map<string, unknown>).keys()]).toEqual(['bakery']);
    expect([...(ruleOf({ store: 'marketin', aisle: 'trofima-dhmhtriaka-dhmhtriaka-mpares' }) as Map<string, unknown>).keys()]).toContain('bakery');
  });
});

describe('learnAisles', () => {
  const X: StoreAisle = { store: 'masoutis', aisle: 'Χ > Άγνωστος' };
  const put = (n: number, cat: string, sub: string, a = X) => Array.from({ length: n }, () => ({ place: { cat, sub, leaf: null }, aisles: [a] }));

  it('learns an aisle nearly all of which is one thing', () => {
    expect([...learnAisles(put(9, 'snacks', 'nuts')).get('masoutis|χ > αγνωστοσ')!.keys()]).toEqual(['snacks']);
  });

  it('learns nothing from three products', () => {
    expect(learnAisles(put(3, 'snacks', 'nuts')).size).toBe(0);
  });

  it('does not take a bare word for one thing when it is two («Λευκά»)', () => {
    const bare: StoreAisle = { store: 'kritikos', aisle: 'Λευκά' };
    expect(learnAisles([...put(6, 'drinks', 'wine', bare), ...put(4, 'cheese', 'white', bare)]).size).toBe(0);
  });
});

describe('what has no shelf, and drinks by their aisle', () => {
  const OIKIAKA: A = ['bazaar', 'kathariotita-oikiaka-eidi'];
  it('keeps suitcases, slippers, tights, hairdryers and clothes off the shelves', () => {
    expect(at('Artisti Italiani Oslo Βαλίτσα Ταξιδίου 52cm', null, ['masoutis', 'Είδη Οικιακής > Βαλίτσες Ταξιδίου'])).toBeNull();
    expect(at('Mitsuko Παντόφλα Ανδρική 41-45', 'Προσωπική Φροντίδα', ['mymarket', 'Προσωπική Φροντίδα > Παπούτσια, Παντόφλες'])).toBeNull();
    expect(at('BIC Molas Καλσόν 20D Medium', 'Προσωπική Φροντίδα', ['bazaar', 'ygeia-and-omorfia'])).toBeNull();
    expect(at('Primo Σεσουάρ Μαύρο 2000W', null, OIKIAKA)).toBeNull();
    expect(at('ECONOMY Ανδρική Φανέλα Τιράντα (Large, XL)', 'Προσωπική Φροντίδα', ['masoutis', 'Καλλυντικά > Ανδρικά'])).toBeNull();
    expect(at('Μποτάκια ανδρικά με ή χωρίς επένδυση γούνας', null, ['masoutis', 'Καλλυντικά > Ανδρικά'])).toBeNull();
    // Balloons have one since 12-24, with the paper cups.
    expect(at('Swan Μπαλόνια No26 10τεμ.', null, ['masoutis', 'Είδη Οικιακής > Είδη Πάρτυ'])).toBe('home/kitchen/party');
  });

  it('does not let a store with departments only answer another store\'s exact aisle', () => {
    expect(at('Uhu Κόλλα Power 33ml', null, OIKIAKA, ['mymarket', 'Εποχιακά > Υλικά Χειροτεχνίας'])).toBeNull();
  });

  it('gives no shelf to bags, hair irons and winter gloves (12-23)', () => {
    for (const name of ['Σακβουαγιάζ ταξιδίου δερμάτινο 58x36x25,5cm', 'Μπουκαλάκια ταξιδίου 7τεμ', 'Ισιωτική μαλλιών με κεραμικές πλάκες', 'Νεσεσέρ καλλυντικών 23x11,5x12,5cm', 'Γάντια παιδικά ειδική ενισχυμένη πλέξη για το κρύο'])
      expect(at(name, 'Είδη Παντοπωλείου')).toBeNull();
    expect(at('AXE Σετ Δώρου Africa σε Νεσεσέρ', 'Προσωπική Φροντίδα')).not.toBeNull();
    expect(['Χαρτί περιτυλίγματος 70x200cm', 'Γάντια γυναικεία ένα μέγεθος', 'Γάντια κουζίνας Large'].map(isNeverShelved)).toEqual([true, true, false]);
  });

  it('knows spirits, pickles, carpet cleaner and white cheese', () => {
    expect(at('Hennessy V.S. 700ml', 'Κάβα', ['mymarket', 'Μπύρες, Αναψυκτικά, Κρασιά & Ποτά > Cognac'])).toBe('drinks/spirits');
    expect(at('Αμβροσία Αλκοολούχο Ποτό 30% 200ml', 'Κάβα')).toBe('drinks/spirits');
    expect(at('Αγρόκτημα Πίκλες Σε Βάζο 370g', null, ['bazaar', 'allantika-delicatessen'])).toBe('cooking/olives');
    expect(at('Εύρηκα Καθαριστικό για Χαλιά Spray 750ml', null, ['mymarket', 'Κουζίνα, Μικροσυσκευές & Σπίτι > Χαλιά'])).toBe('home/clean');
    expect(at('Καλαθάκι Λήμνου Π.Ο.Π. Χρυσάφης Δοχείο', null, ['galaxias', 'Τυριά, Αλλαντικά > Τυριά > Λευκό'])).toBe('cheese/white/feta');
  });

  it('asks the aisles for the small shelf only when the name does not tell it (12-25)', () => {
    const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
    const milk = 'ΔΕΛΤΑ Του Τόπου Μας Γάλα Ελαφρύ 1,5lt';
    const fresh: A = ['galaxias', 'Είδη Ψυγείου > Γάλα > Φρέσκο'];
    const uht: A = ['mymarket', 'Γαλακτοκομικά & Είδη Ψυγείου > Γάλα Υψηλής Παστερίωσης'];
    expect(at(milk, DAIRY)).toBe('dairy/milk');
    expect(at(milk, DAIRY, uht)).toBe('dairy/milk/uht');
    expect(at(milk, DAIRY, uht, fresh)).toBe('dairy/milk'); // one store against one
    expect(at('Αγνό Γάλα Φρέσκο Πλήρες 1lt', DAIRY, uht)).toBe('dairy/milk/fresh');
    // Γαλαξίας files fresh milk under «Φυτικό»: nothing becomes a plant drink this way.
    expect(at(milk, DAIRY, ['galaxias', 'Είδη Ψυγείου > Γάλα > Φυτικό'])).toBe('dairy/milk');
  });

  it('tells the freezer, the kitchen of a store and bottled tea by their aisles (12-25)', () => {
    // A broad aisle does not thaw what the name calls frozen, and one odd aisle does not freeze a cheese.
    expect(at('Gran Podere Κοτόπουλο Cordon Bleu Κατεψυγμένο 400gr', 'Κρέας & Ψάρι', ['bazaar', 'kreas-poylerika'])).toBe('frozen/meat');
    expect(at('AURICCHIO MASCARPONE 250ΓΡ.', 'Τυριά & Αλλαντικά', ['galaxias', 'Κατεψυγμένα'])).toBe('cheese/spread');
    expect(at('Γιουβαρλάκια Αυγολέμονο ΣΚΛΑΒΕΝΙΤΗΣ Παραγωγής μας', 'Κρέας & Ψάρι', ['sklavenitis', 'etoima-geymata > geymata-me-kreas-poylerika'])).toBe('canned/meals');
    expect(at('Μασούτης Από Τον Τόπο Μας Τσάι Λεμόνι 1lt.', null, ['masoutis', 'Κάβα > Κρύο Τσάι - Ανθρακούχο Τσάι - Τσάι Χωρίς Ζάχαρη'])).toBe('drinks/soft');
    expect(at('Χριστοδούλου Χυμός Λεμονάδα 1lt', null, ['mymarket', 'Γαλακτοκομικά & Είδη Ψυγείου > Χυμοί, Τσάι'])).toBe('drinks/juice');
    expect(at('Red Bull Energy Drink 250ml', null, ['sklavenitis', 'anapsyktika-nera-chymoi > energeiaka-isotonika-pota-ice-tea-ice-coffee'])).toBe('drinks/energy');
  });

  it('lets a later rule correct our own finding for a leaflet, but not give a shelf to what had none', () => {
    const ours = (words: string): A => ['discountmarkt', words];
    expect(at('Ο ΜΠΑΞΕΣ πιπεριές κόκκινες ψητές 480γρ', 'Κονσέρβες', ours('Κονσέρβες & Έτοιμα > Λαχανικά, φρούτα & αλλαντικά'))).toBe('cooking/olives');
    expect(at('Φορμάκια χάρτινα για γλυκά', null, ours('Χωρίς ράφι'))).toBe('home/kitchen/wrap');
    expect(at('Σοκολατάκια παιχνίδι για παιδιά', null, ours('Χωρίς ράφι'))).toBeNull();
  });

  it('asks the maker only where it makes one kind of goods', () => {
    expect(withMaker('Ready To Drink Lime 275ml', 'BACARDI')).toBe('BACARDI Ready To Drink Lime 275ml');
    expect(withMaker('SOUPLINE Μαλακτικό 1,2lt', 'SOUPLINE')).toBe('SOUPLINE Μαλακτικό 1,2lt');
    expect(withMaker('Ξηρά Τροφή Σκύλου Active Βοδινό 18kg', 'FRISKIES')).toBe('Ξηρά Τροφή Σκύλου Active Βοδινό 18kg'); // known for its cats
    expect(withMaker('Γάλα 1lt', null)).toBe('Γάλα 1lt');
    const ab = aisles([['ab', 'Κάβα, αναψυκτικά, νερά, ξηροί καρποί']]);
    expect(placeAll([{ name: 'Ready To Drink Lime 275ml', maker: 'BACARDI', dept: null, aisles: ab }]).map(path)).toEqual(['drinks/spirits']);
  });
});

describe('placeAll', () => {
  it('places what the name does not tell by what stands beside it', () => {
    const X = aisles([['masoutis', 'Χ > Άγνωστος']]);
    const nuts = ['Φιστίκια Αιγίνης 200g', 'Αμύγδαλα Ωμά 200g', 'Κάσιους 150g', 'Καρύδια Ψίχα 200g', 'Φουντούκια 200g'];
    const placed = placeAll([...nuts, 'Mixed Party 250g'].map((name) => ({ name, dept: null, aisles: X })));
    expect(placed.map(path)).toEqual(Array(6).fill('snacks/nuts'));
  });
});
