import { describe, it, expect } from 'vitest';
import { departmentsNamed, expandSearch, isStrongMatch, rankSearchResults, rankSearchScored, thingWords } from './search-rank';
import { parseQuery } from './search-query';

// Real rows from the live DB — searching "γάλα" used to return the lotion and
// the soaps before any milk (substring match + expiry ordering).
const milk = { productName: 'ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Ελαφρύ 400g', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 24 };
const lotion = { productName: 'Agnotis Βρεφικό Γαλάκτωμα Σώματος 200ml.', category: 'Βρεφικά Είδη', hotScore: 10 };
const soap = { productName: 'Palmolive Naturals Κρεμοσάπουνο Μέλι & Γάλα 750ml', category: 'Προσωπική Φροντίδα', hotScore: 12 };
const chocolate = { productName: 'ΙΟΝ ΣΟΚΟΛΑΤΑ ΓΑΛΑΚΤΟΣ 70ΓΡ', category: 'Σνακ & Γλυκά', hotScore: 27 };
const large = { productName: 'Μεγάλα πιάτα χάρτινα 50 τεμ.', category: 'Είδη Καθαρισμού & Σπιτιού', hotScore: 40 };

describe('rankSearchResults — the γάλα test', () => {
  it('actual milk outranks lotions, soaps and chocolate', () => {
    const ranked = rankSearchResults('γάλα', [lotion, soap, chocolate, milk]);
    expect(ranked[0]).toBe(milk);
  });

  it('soap with the word in its scent name still ranks below dairy', () => {
    const ranked = rankSearchResults('γάλα', [soap, milk]);
    expect(ranked[0]).toBe(milk);
  });

  it('accent-insensitive: "γαλα" behaves the same', () => {
    const ranked = rankSearchResults('γαλα', [lotion, soap, milk]);
    expect(ranked[0]).toBe(milk);
  });

  it('greeklish "gala" finds the Greek rows', () => {
    const ranked = rankSearchResults('gala', [lotion, soap, milk]);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]).toBe(milk);
  });

  it('does not treat short hidden substrings as matches', () => {
    expect(rankSearchResults('gala', [large])).toHaveLength(0);
  });
});

describe('rankSearchResults — general behaviour', () => {
  it('name matches beat description-only matches', () => {
    const inName = { productName: 'Lavazza Καφές Espresso', category: 'Πρωινό & Ροφήματα', hotScore: 0 };
    const inDesc = { productName: 'Κούπα Κεραμική', description: 'ιδανική για καφέ', category: 'Άλλο', hotScore: 50 };
    const ranked = rankSearchResults('καφές', [inDesc, inName]);
    expect(ranked[0]).toBe(inName);
  });

  it('non-matching rows are excluded entirely', () => {
    const ranked = rankSearchResults('καφές', [milk, soap]);
    expect(ranked).toHaveLength(0);
  });

  it('popularity only breaks ties, never overrides relevance', () => {
    const exact = { productName: 'Καφές Φίλτρου 500g', category: 'Πρωινό & Ροφήματα', hotScore: 0 };
    const partial = { productName: 'Καφετιέρα Espresso', category: 'Άλλο', hotScore: 60 };
    const ranked = rankSearchResults('καφές', [partial, exact]);
    expect(ranked[0]).toBe(exact);
  });

  it('short/empty queries return nothing', () => {
    expect(rankSearchResults('', [milk])).toHaveLength(0);
  });
});

describe('expandSearch', () => {
  it('expands greeklish to Greek', () => {
    expect(expandSearch('gala')).toContain('γαλα');
  });
  it('expands brand synonyms, in the normalised form the search compares against', () => {
    expect(expandSearch('pampers')).toContain('παμπερσ');
  });
  // Live offers 2026-11-16: «μπύρα» 17 / «μπίρα» 58, «ντομάτα» 47 / «τομάτα» 192,
  // "espresso" 121 and no Greek spelling at all.
  it('finds a word under the other spelling the chains use', () => {
    expect(expandSearch('μπύρα')).toContain('μπιρα');
    expect(expandSearch('μπίρες')).toContain('μπυρεσ');
    expect(expandSearch('beer')).toEqual(expect.arrayContaining(['μπυρα', 'μπιρα']));
    expect(expandSearch('ντομάτα')).toContain('τοματα');
    expect(expandSearch('τομάτες')).toContain('ντοματεσ');
    expect(expandSearch('εσπρέσο')).toContain('espresso');
    expect(expandSearch('pizza')).toContain('πιτσα');
    expect(expandSearch('τσιπς')).toContain('chips');
    expect(expandSearch('γιαούρτι')).toEqual(expect.arrayContaining(['yogurt', 'yoghurt']));
  });
  it('ranks the other spelling as a match', () => {
    const lager = { productName: 'ΑΛΦΑ Μπίρα Lager 4x500ml', description: null, category: 'Κάβα', hotScore: 5 };
    expect(rankSearchResults('μπύρα', [lager])).toHaveLength(1);
  });
});

// Owner's catalogue 2026-12-02: «φέτα» listed dishes «με φέτα» above every feta.
describe('rankSearchResults — a word after «με» is an ingredient', () => {
  const imam = { productName: 'Παλίρροια Σπιτικά Μελιτζάνες Ιμάμ Με Φέτα 350γρ.', category: 'Τυριά & Αλλαντικά', hotScore: 60 };
  const bougatsa = { productName: 'Alfa Μπουγάτσα Θεσσαλονίκης Με Μυζήθρα & Φέτα 450γρ.', category: 'Κατεψυγμένα', hotScore: 40 };
  const feta = { productName: 'Eurofood Φέτα ΠΟΠ Καστοριάς', category: null, hotScore: 0 };
  const fetaWith = { productName: 'Φέτα ΠΟΠ σε άλμη με ρίγανη 400γρ', category: null, hotScore: 0 };

  it('feta itself outranks dishes with feta, even on offer', () => {
    const ranked = rankSearchResults('φέτα', [imam, bougatsa, feta, fetaWith]);
    expect(ranked.slice(0, 2)).toEqual(expect.arrayContaining([feta, fetaWith]));
    expect(ranked).toHaveLength(4); // the dishes are still found, just lower
  });

  it('a product whose name STARTS with the word is not an ingredient match', () => {
    const cocoaMilk = { productName: 'ΡΟΔΟΠΑΚΙ Γάλα με Κακάο 3x250ml', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 20 };
    const whey = { productName: 'ΒΙΟΛΟΓΟΣ Πρωτεΐνη Ορού Γάλακτος με Γάλα 500γρ', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 0 };
    expect(rankSearchResults('γάλα', [whey, cocoaMilk])[0]).toBe(cocoaMilk);
    expect(rankSearchResults('κακάο', [cocoaMilk])).toHaveLength(1);
  });

  it('«χωρίς ζάχαρη» is not sugar', () => {
    const ketchup = { productName: 'Κύκνος Κέτσαπ Χωρίς Ζάχαρη Top Down 360γρ.', category: null, hotScore: 30 };
    const sugar = { productName: 'ΩΜΕΓΑ Ζάχαρη Άχνη 400g', category: null, hotScore: 0 };
    expect(rankSearchResults('ζάχαρη', [ketchup, sugar])[0]).toBe(sugar);
  });
});

describe('strong matches + alcohol-free beer (persona test round 2, fixed 2026-12-03)', () => {
  const deal = (productName: string, category: string) => ({ productName, category });
  const strong = (query: string, deals: ReturnType<typeof deal>[]) => {
    const ranked = rankSearchScored(query, deals);
    const top = ranked[0]?.score ?? 0;
    return ranked.filter((r) => isStrongMatch(r.score, top, r.plain)).map((r) => r.deal.productName);
  };

  it('«φετα»: feta is strong, pies and dishes «με φέτα» are only also-found', () => {
    expect(strong('φετα', [
      deal('ALFA Κοζανίτικη Πίτα Κιχί Πράσο Φέτα 800gr', 'Κατεψυγμένα'),
      deal('Παλίρροια Μελιτζάνες Ιμάμ Με Φέτα 350γρ.', 'Τυριά & Αλλαντικά'),
      deal('ΔΩΔΩΝΗ Φέτα ΠΟΠ 400g', 'Τυριά & Αλλαντικά'),
    ])).toEqual(['ΔΩΔΩΝΗ Φέτα ΠΟΠ 400g']);
  });

  it('«γαλα 2ης βρεφικης»: fresh milk and shower gel are only also-found', () => {
    expect(strong('γαλα 2ης βρεφικης', [
      deal('Τρίκκη Φρέσκο Γάλα Πλήρες 3,5% 1lt', 'Γαλακτοκομικά & Είδη Ψυγείου'),
      deal('Palmolive Αφρόλουτρο Γάλα & Μέλι 650ml', 'Προσωπική Φροντίδα'),
      deal('ALMIRON 2 Βρεφικό Γάλα 2ης Βρεφικής Ηλικίας 800g', 'Βρεφικά'),
    ])).toEqual(['ALMIRON 2 Βρεφικό Γάλα 2ης Βρεφικής Ηλικίας 800g']);
  });

  it('«μπύρα»: alcohol-free beers come after beer, unless asked for', () => {
    const beers = [
      deal('Βεργίνα Μπίρα Χωρίς Αλκοόλ 330ml. 5+1Δώρο', 'Κάβα'),
      deal('Βεργίνα Alcohol Free Μπίρα Κουτί 330ml', 'Κάβα'),
      deal('EDELMEISTER μπύρα 0% αλκοόλ 500ml', 'Κάβα'),
      deal('AMSTEL Free Μπύρα 0.0% 330ml', 'Κάβα'),
      deal('ΦΙΞ Άνευ Μπίρα 330ml', 'Κάβα'),
      deal('Βεργίνα Μπίρα Lager 330ml. 5+1Δώρο', 'Κάβα'),
    ];
    expect(strong('μπύρα', beers)).toEqual(['Βεργίνα Μπίρα Lager 330ml. 5+1Δώρο']);
    expect(strong('μπυρα χωρις αλκοολ', beers)).toContain('Βεργίνα Μπίρα Χωρίς Αλκοόλ 330ml. 5+1Δώρο');
    expect(rankSearchResults('amstel free', beers)[0].productName).toBe('AMSTEL Free Μπύρα 0.0% 330ml');
  });

  it('a store with no feta on offer has NO strong «φετα» match (only dishes)', () => {
    expect(strong('φετα', [
      deal('Alfa Μπουγάτσα Θεσσαλονίκης Με Μυζήθρα & Φέτα 450γρ.', 'Τυριά & Αλλαντικά'),
      deal('Melissa Τορτελίνι Με Φέτα 250γρ.', 'Είδη Παντοπωλείου'),
    ])).toEqual([]);
    // «φετάκι» is feta (word start), whatever department the store files it in
    expect(strong('φετα', [deal('Παραδοσιακό Κολιός φετάκι σε σκαφάκι 180g', 'Γαλακτοκομικά & Είδη Ψυγείου')])).toHaveLength(1);
  });

  it('the word first, or right after the maker, before a name that only holds it (catalogue «φετα», 2026-12-03; the maker 2027-01-01)', () => {
    const names = ['Almito Πάστα Λιαστή Τομάτα Φέτα & Ελιά Καλαμών 190γρ.', 'Eurofood Φέτα ΠΟΠ Καστοριάς', 'Φέτα Π.Ο.Π.'];
    const scored = rankSearchScored('φετα', names.map((n) => ({ productName: n, category: null })));
    expect(scored.map((r) => r.deal.productName)[2]).toBe(names[0]);
    expect(scored[0].score).toBe(scored[1].score);
  });

  describe('a word that is also a flavour (2027-01-01)', () => {
    const SPICE = 'Είδη Παντοπωλείου', SNACK = 'Σνακ & Γλυκά', CARE = 'Προσωπική Φροντίδα', HOME = 'Είδη Καθαρισμού & Σπιτιού', DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου', DELI = 'Τυριά & Αλλαντικά';
    const first = (q: string, rows: [string, string][]) => rankSearchResults(q, rows.map(([productName, category]) => ({ productName, category })))[0].productName;
    it.each<[string, [string, string], [string, string]]>([
      ['ρίγανη', ['Υάδες Ρίγανη Τριμμένη 50γρ', SPICE], ['LAYS Τσιπς Ρίγανη 140g', SNACK]],
      ['πιπέρι', ['Ινδία Πιπέρι Τριμμένο 50γρ.', SPICE], ['Jumbo Chips Φούρνου Πιπέρι 100gr', SNACK]],
      ['φουντούκια', ['NOT φουντούκια ψημένα ανάλατα 150g', SNACK], ['FIN CARRÉ Σοκολάτα με ολόκληρα φουντούκια 100g', SNACK]],
      ['κανέλα', ['Ινδία Κανέλα Τριμμένη 50γρ.', SPICE], ['ALFA Cinnamon Rolls Κανέλα 570g', SNACK]],
      ['ζαμπόν για τοστ', ['Υφαντής Ζαμπόν Καπνιστό 300gr', DELI], ['CHEETOS Crunchy Σνακ με γεύση Τοστ Ζαμπόν Τυρί 85g', SNACK]],
      ['γιαούρτι με μέλι', ['ΦΑΓΕ Total Γιαούρτι 1kg', DAIRY], ["Johnson's Γαλάκτωμα Σώματος Γιαούρτι Μέλι Βρώμη 400ml", CARE]],
      ['λάδι σώματος', ['Le Petit Marseillais Λάδι Σώματος 150ml', CARE], ['Μινέρβα Ελαιόλαδο 1lt', SPICE]],
      ['καφετιέρα', ['IZZY Καφετιέρα Φίλτρου 1,2lt', HOME], ['Λουμίδης Καφές Ελληνικός 194g', 'Πρωινό & Ροφήματα']],
    ])('«%s»', (q, thing, flavoured) => { expect(first(q, [flavoured, thing])).toBe(thing[0]); });
    it('asked with the crisps, the crisps are first', () => {
      expect(first('πατατάκια ρίγανη', [['Υάδες Ρίγανη Τριμμένη 50γρ', SPICE], ["LAY'S Πατατάκια με Ρίγανη 140g", SNACK]])).toBe("LAY'S Πατατάκια με Ρίγανη 140g");
      expect(first('lays ρίγανη', [['Υάδες Ρίγανη Τριμμένη 50γρ', SPICE], ['LAYS Τσιπς Ρίγανη 140g', SNACK]])).toBe('LAYS Τσιπς Ρίγανη 140g');
    });
  });

  it('a variant the search did not ask for comes after (ΦΑΓΕ lactose-free, persona test r3)', () => {
    const names = ['ΦΑΓΕ Total 2% Χωρίς Λακτόζη 1kg', 'ΦΑΓΕ Total 2% 1kg'];
    const rank = (q: string) => rankSearchResults(q, names.map((n) => ({ productName: n, category: 'Γαλακτοκομικά & Είδη Ψυγείου' }))).map((d) => d.productName);
    expect(rank('ΦΑΓΕ Total 2% 1kg')[0]).toBe('ΦΑΓΕ Total 2% 1kg');
    expect(rank('φαγε total χωρις λακτοζη')[0]).toBe('ΦΑΓΕ Total 2% Χωρίς Λακτόζη 1kg');
  });

  it('plain milk before cocoa milk, olive oil before sunflower (persona round 4)', () => {
    const dairy = 'Γαλακτοκομικά & Είδη Ψυγείου';
    const milk = rankSearchResults('γαλα', [{ productName: 'Ροδοπάκι Γάλα Κακάο 1,7% 500ml', category: dairy }, { productName: 'Όλυμπος Γάλα Ζωής 1,7% 1,5lt', category: dairy }]);
    expect(milk[0].productName).toBe('Όλυμπος Γάλα Ζωής 1,7% 1,5lt');
    const oil = rankSearchResults('λαδι 5 λιτρα', [{ productName: 'ΑΓΡΟΣ Ηλιέλαιο 5lt', category: 'Είδη Παντοπωλείου' }, { productName: 'ΜΙΝΕΡΒΑ Ελαιόλαδο Εξαιρετικό Παρθένο 5lt', category: 'Είδη Παντοπωλείου' }]);
    expect(oil[0].productName).toBe('ΜΙΝΕΡΒΑ Ελαιόλαδο Εξαιρετικό Παρθένο 5lt');
  });

  it('an unasked variant is never a full match (ΦΑΓΕ lactose-free only on offer, round 4)', () => {
    expect(strong('ΦΑΓΕ Total 2% 1kg', [deal('ΦΑΓΕ Total Γιαούρτι Στραγγιστό 2% Χωρίς λακτόζη 1kg', 'Γαλακτοκομικά & Είδη Ψυγείου')])).toEqual([]);
    expect(strong('ΦΑΓΕ Total 2% χωρις λακτοζη', [deal('ΦΑΓΕ Total Γιαούρτι Στραγγιστό 2% Χωρίς λακτόζη 1kg', 'Γαλακτοκομικά & Είδη Ψυγείου')])).toHaveLength(1);
  });

  it('a free-from search lists only free-from products (coeliac safety, round 4)', () => {
    const r = rankSearchResults('Barilla χωρίς γλουτένη', [
      { productName: 'BARILLA Πένες Τρικολόρε 500g', category: 'Είδη Παντοπωλείου' },
      { productName: 'BARILLA Σπαγγέτι Χωρίς Γλουτένη 400g', category: 'Είδη Παντοπωλείου' },
    ]).map((d) => d.productName);
    expect(r).toEqual(['BARILLA Σπαγγέτι Χωρίς Γλουτένη 400g']);
  });

  it('«Freelact» counts as lactose-free (Όλυμπος line, ΑΒ omits the words; 12-17)', () => {
    const r = rankSearchResults('γιαούρτι χωρίς λακτόζη', [
      { productName: 'ΟΛΥΜΠΟΣ Γιαούρτι Στραγγιστό 2% Freelact 2x170g', category: 'Γαλακτοκομικά & Είδη Ψυγείου' },
      { productName: 'ΟΛΥΜΠΟΣ Γιαούρτι Στραγγιστό 2% 3x200g', category: 'Γαλακτοκομικά & Είδη Ψυγείου' },
    ]).map((d) => d.productName);
    expect(r).toEqual(['ΟΛΥΜΠΟΣ Γιαούρτι Στραγγιστό 2% Freelact 2x170g']);
  });

  it('English «gluten free» finds «Χωρίς Γλουτένη» (round 4)', () => {
    const r = rankSearchResults('barilla gluten free', [
      { productName: 'BARILLA Πένες Τρικολόρε 500g', category: 'Είδη Παντοπωλείου' },
      { productName: 'BARILLA Σπαγγέτι Χωρίς Γλουτένη 400g', category: 'Είδη Παντοπωλείου' },
    ]).map((d) => d.productName);
    expect(r).toEqual(['BARILLA Σπαγγέτι Χωρίς Γλουτένη 400g']);
  });

  it('a fish slice is not feta (round 5)', () => {
    expect(strong('φετα', [deal('OCEANA Γλαύκος Φέτα 500g', 'Κρέας & Ψάρι')])).toEqual([]);
    expect(strong('φετα', [deal('ΔΩΔΩΝΗ Φέτα ΠΟΠ 400g', 'Τυριά & Αλλαντικά')])).toHaveLength(1);
  });

  it('«0% λιπαρά» yoghurt is not a beer', () => {
    expect(strong('γιαουρτι', [deal('ΦΑΓΕ Total Γιαούρτι 0% Λιπαρά 500g', 'Γαλακτοκομικά & Είδη Ψυγείου'), deal('ΦΑΓΕ Total Γιαούρτι 2% 500g', 'Γαλακτοκομικά & Είδη Ψυγείου')])).toHaveLength(2);
  });
});

// Persona round 8 (12-17), real names from the 12-19 offers.
describe('a meat search means the meat; «κρασί» = «οίνος» (persona round 8)', () => {
  const deal = (productName: string, category: string) => ({ productName, category });
  const meat = 'Κρέας & Ψάρι';
  const strong = (query: string, deals: ReturnType<typeof deal>[]) => {
    const ranked = rankSearchScored(query, deals);
    const top = ranked[0]?.score ?? 0;
    return ranked.filter((r) => isStrongMatch(r.score, top, r.plain)).map((r) => r.deal.productName);
  };
  const beef = [
    deal('Ύψηστον Μπιφτέκι Μοσχάρι Κατεψυγμένο 520gr', 'Κατεψυγμένα'),
    deal('Του Μπαμπά Burger Μοσχάρι Angus Κατεψυγμένο', 'Κατεψυγμένα'),
    deal('VIFON Noodles Στιγμής με γεύση Μοσχάρι', 'Είδη Παντοπωλείου'),
    deal('ΑΡ-ΚΑΣ ΜΠΑΤΑΝΙΑΝ προσούτο μοσχάρι σε φέτες', 'Τυριά & Αλλαντικά'),
    deal('Gerber Organic Μοσχαράκι Με Λαχανικά Bio 190gr', 'Βρεφικά Είδη'),
    deal('Μοσχάρι Γάλακτος Κόντρα Ολλανδίας Με Οστό Τιμή Κιλού', meat),
    deal('Ελιά Σπάλα Μοσχάρι Γάλακτος Ολλανδίας Άνευ Οστού', meat),
  ];

  it('«μοσχαρι»: beef cuts are the full matches, burgers / noodles / cold cuts / baby jars come after', () => {
    expect(strong('μοσχαρι', beef).sort()).toEqual(['Ελιά Σπάλα Μοσχάρι Γάλακτος Ολλανδίας Άνευ Οστού', 'Μοσχάρι Γάλακτος Κόντρα Ολλανδίας Με Οστό Τιμή Κιλού']);
    const order = rankSearchResults('μοσχαρι', beef).map((d) => d.productName);
    expect(order).toHaveLength(beef.length); // still found
    expect(order.slice(0, 2).sort()).toEqual(['Ελιά Σπάλα Μοσχάρι Γάλακτος Ολλανδίας Άνευ Οστού', 'Μοσχάρι Γάλακτος Κόντρα Ολλανδίας Με Οστό Τιμή Κιλού']);
  });

  it('«κοτοπουλο φιλετο»: fillets before the souvlaki and nuggets', () => {
    const rows = [
      deal('Αμβροσιάδης Σουβλάκι Κοτόπουλο Φιλέτο Στήθος Ελληνικό', meat),
      deal('ΠΙΝΔΟΣ Φιλετάκια Πανέ Κοτόπουλο 400gr', meat),
      deal('Κοτόπουλο Στήθος ΠΙΝΔΟΣ Ελεύθερης Βοσκής φιλέτο Ελληνικό', meat),
      deal('Νιτσιάκος Φιλέτο Στήθος Κοτόπουλο Ελληνικό', meat),
    ];
    expect(strong('κοτοπουλο φιλετο', rows).sort()).toEqual(['Κοτόπουλο Στήθος ΠΙΝΔΟΣ Ελεύθερης Βοσκής φιλέτο Ελληνικό', 'Νιτσιάκος Φιλέτο Στήθος Κοτόπουλο Ελληνικό']);
    expect(rankSearchResults('κοτοπουλο φιλετο', rows).map((d) => d.productName).slice(2).sort())
      .toEqual(['Αμβροσιάδης Σουβλάκι Κοτόπουλο Φιλέτο Στήθος Ελληνικό', 'ΠΙΝΔΟΣ Φιλετάκια Πανέ Κοτόπουλο 400gr']);
  });

  it('asking for the form, or the form being what the meat is FOR, keeps it a full match', () => {
    expect(strong('μπιφτεκι μοσχαρι', beef)).toContain('Ύψηστον Μπιφτέκι Μοσχάρι Κατεψυγμένο 520gr');
    expect(strong('κιμας μοσχαρι', [deal('Κιμάς Μοσχάρι για μπιφτέκια 500g', meat)])).toHaveLength(1);
    expect(strong('μοσχαρι', [deal('Μοσχάρι Σπάλα για βραστό Ελληνικό', meat)])).toHaveLength(1);
    // not a meat search: the rule does not apply
    expect(strong('μπιφτεκια', [deal('Mama\'s Μπιφτέκι Κοτόπουλο Προψημένο 500gr', 'Κατεψυγμένα')])).toHaveLength(1);
  });

  it('«με γεύση Χ» is a flavour, not Χ', () => {
    expect(strong('καραμελα', [
      deal('ΚΡΙ ΚΡΙ Super Spoon Πουτίγκα με γεύση Καραμέλα', 'Γαλακτοκομικά & Είδη Ψυγείου'),
      deal('Werther\'s Original Καραμέλες Βουτύρου 90g', 'Σνακ & Γλυκά'),
    ])).toEqual(['Werther\'s Original Καραμέλες Βουτύρου 90g']);
    // a brand or product line called «Γεύση…» is not a flavour
    expect(strong('ψωμι', [deal('ΠΑΠΑΔΟΠΟΥΛΟΥ Γεύση² Ψωμί για Τοστ Σίτου Vegan 700g', 'Αρτοποιία')])).toHaveLength(1);
    expect(strong('γαλοπουλα', [deal('ΘΡΑΚΗΣ ΓΕΥΣΕΙΣ ΓΑΛΟΠΟΥΛΑ ΒΡΑΣΤΗ', 'Τυριά & Αλλαντικά')])).toHaveLength(1);
  });

  it('«ΚΡΑΣΙ ΝΕΜΕΑ» finds the wines named «Οίνος», before other «Κρασί»', () => {
    const wine = 'Κάβα';
    const rows = [
      deal('Calliga Κρασί Ερυθρό Merlot Στερεάς Ελλάδας', wine),
      deal('ΝΕΜΕΑ Αγιωργίτικο Ερυθρός οίνος ημίγλυκος Π.Ο.Π.', wine),
      deal('ΚΤΗΜΑ ΣΚΟΥΡΑ Οινός Ερυθρός Αγιοργήτικο Νεμέα', wine),
      deal('Calliga Κρασί Ερυθρό Αγιωργίτικο Νεμέας', wine),
    ];
    expect(strong('ΚΡΑΣΙ ΝΕΜΕΑ', rows)).toHaveLength(3);
    expect(rankSearchResults('ΚΡΑΣΙ ΝΕΜΕΑ', rows).at(-1)?.productName).toBe('Calliga Κρασί Ερυθρό Merlot Στερεάς Ελλάδας');
    // not the spirit
    expect(rankSearchResults('κρασι', [deal('Οινόπνευμα Καθαρό 95° 400ml', 'Είδη Καθαρισμού & Σπιτιού')])).toHaveLength(0);
  });

  // Everyday searches read by hand on 2026-12-22.
  it('«νερό» is water, not what contains it', () => {
    const rows = [
      { ...deal('ΤΟΝΟΣ ΝΕΡΟ TRATA 3x80γ', 'Κονσέρβες'), hotScore: 60 },
      { ...deal('GARNIER ΝΕΡΟ ΝΤΕΜΑΚΙΓΙΑΖ 400ml', 'Προσωπική Φροντίδα'), hotScore: 60 },
      deal('Ζαγόρι Φυσικό Μεταλλικό Νερό 6x1,5lt', 'Κάβα'),
    ];
    for (const q of ['νερό', 'ΝΕΡΟ', 'νερό 6x1,5']) expect(rankSearchResults(q, rows)[0].productName).toContain('Ζαγόρι');
    expect(strong('νερό', rows)).toEqual(['Ζαγόρι Φυσικό Μεταλλικό Νερό 6x1,5lt']);
    expect(rankSearchResults('τόνος σε νερό', rows)[0].productName).toContain('ΤΟΝΟΣ');
  });

  it('«ψάρια» finds fish by its own name, above the cat food', () => {
    const rows = [
      { ...deal('PURINA GOURMET Μους Ψάρια Ωκεανού 85g', 'Είδη Κατοικιδίων'), hotScore: 60 },
      deal('Τσιπούρα Ελλάδας Εκτροφής', 'Κρέας & Ψάρι'),
    ];
    expect(strong('ψαρια', rows)).toEqual(['Τσιπούρα Ελλάδας Εκτροφής']);
  });

  it('«γάλα» puts the tins last; «νουνού» does not', () => {
    const dairy = 'Γαλακτοκομικά & Είδη Ψυγείου';
    const rows = [deal('ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Ελαφρύ 6x400g', dairy), deal('Στάμου Γάλα Πλήρες 1lt', dairy)];
    expect(strong('γάλα', rows)).toEqual(['Στάμου Γάλα Πλήρες 1lt']);
    expect(strong('νουνου', rows)).toEqual(['ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Ελαφρύ 6x400g']);
    expect(strong('γαλα εβαπορε', [deal('ΝΟΥΝΟΥ Γάλα Εβαπορέ 170g', dairy)])).toHaveLength(1);
  });

  it('«σερβιέτες» are not incontinence pads unless asked', () => {
    const care = 'Προσωπική Φροντίδα';
    const rows = [deal('Σερβιέτες Ακράτειας Sani Lady No5', care), deal('EVERYDAY Σερβιέτες Hyperdry 18τεμ', care)];
    expect(strong('σερβιέτες', rows)).toEqual(['EVERYDAY Σερβιέτες Hyperdry 18τεμ']);
    expect(rankSearchResults('σερβιέτες ακράτειας', rows)[0].productName).toContain('Sani');
  });

  it('«μακαρόνια χωρίς γλουτένη» finds the spaghetti; «μερέντα» finds Merenda', () => {
    expect(strong('μακαρόνια χωρίς γλουτένη', [deal('ΜΕΛΙΣΣΑ Σπαγγέτι Χωρίς Γλουτένη 400g', 'Είδη Παντοπωλείου')])).toHaveLength(1);
    expect(expandSearch('μερέντα')).toContain('merenda');
  });
});

describe('everyday list words (testers 2026-12-22)', () => {
  const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
  const names = (q: string, rows: { productName: string; category: string }[]) => rankSearchResults(q, rows).map((r) => r.productName);
  const strong = (q: string, rows: { productName: string; category: string }[]) => {
    const s = rankSearchScored(q, rows);
    return s.filter((r) => isStrongMatch(r.score, s[0].score, r.plain)).map((r) => r.deal.productName);
  };

  it('«γάλα» is not the start of «Γαλακτοκομικά»: pastry sheets are not milk', () => {
    const rows = [
      { productName: 'ΖΥΜΗ ΨΑΧΝΩΝ Φρέσκο Φύλλο Κρούστας 500g', category: DAIRY },
      { productName: 'Τρίκκη Φρέσκο Γάλα Πλήρες 1lt', category: DAIRY },
      { productName: 'ΝΟΥΝΟΥ Family Γάλα 1,5lt', category: DAIRY },
    ];
    expect(names('γάλα φρέσκο', rows)[0]).toBe('Τρίκκη Φρέσκο Γάλα Πλήρες 1lt');
    expect(strong('γάλα φρέσκο', rows)).toEqual(['Τρίκκη Φρέσκο Γάλα Πλήρες 1lt']);
    expect(names('γάλα', rows)).not.toContain('ΖΥΜΗ ΨΑΧΝΩΝ Φρέσκο Φύλλο Κρούστας 500g');
    expect(departmentsNamed(['γαλα', 'gala'])).toEqual([]);
  });
  it('a department that says the word still counts («τυρί» → «Τυριά & Αλλαντικά»)', () => {
    expect(names('τυρί', [{ productName: 'Γραβιέρα Κρήτης ΠΟΠ', category: 'Τυριά & Αλλαντικά' }])).toHaveLength(1);
    expect(departmentsNamed(['τυρι', 'tyri'])).toBeNull();
  });
  it('the thing in a query of several words', () => {
    expect(thingWords(parseQuery('γάλα φρέσκο')).map((w) => w.text)).toEqual(['γαλα']);
    expect(thingWords(parseQuery('γάλα'))).toEqual([]);
  });
  it('organic bananas are bananas, after the plain ones', () => {
    const rows = [{ productName: 'Μπανάνες DOLE Βιολογικές', category: 'Φρούτα & Λαχανικά' }, { productName: 'Μπανάνες Chiquita', category: 'Φρούτα & Λαχανικά' }];
    expect(strong('μπανάνες', rows)).toEqual(['Μπανάνες Chiquita', 'Μπανάνες DOLE Βιολογικές']);
  });
  it('a feta spread is not feta, a tuna salad is not lentils', () => {
    expect(strong('φέτα', [{ productName: 'Almito Πάστα Λιαστή Τομάτα Φέτα & Ελιά 190g', category: 'Τυριά & Αλλαντικά' }, { productName: 'Φέτα Ηπείρου ΠΟΠ 400g', category: 'Τυριά & Αλλαντικά' }])).toEqual(['Φέτα Ηπείρου ΠΟΠ 400g']);
    expect(names('φακές', [{ productName: 'TRATA ΤΟΝΟΣΑΛΑΤΑ ΦΑΚΕΣ 2x160g', category: 'Κονσέρβες' }, { productName: '3 ΑΛΦΑ Φακές Χονδρές 500g', category: 'Κονσέρβες' }])[0]).toBe('3 ΑΛΦΑ Φακές Χονδρές 500g');
  });
  it('«κρέας», «φρούτα» and «σακούλες σκουπιδιών» find what stores call by other names', () => {
    expect(strong('κρέας', [{ productName: 'Μπριζόλα Χοιρινή Με Οστό', category: 'Κρέας & Ψάρι' }, { productName: 'BERTAGNI Ραβιόλι Κρέας 250g', category: 'Κατεψυγμένα' }])).toEqual(['Μπριζόλα Χοιρινή Με Οστό']);
    expect(names('φρούτα', [{ productName: 'Μήλα Φούτζι Εγχώρια', category: 'Φρούτα & Λαχανικά' }])).toHaveLength(1);
    expect(names('σακούλες σκουπιδιών', [{ productName: 'SANITAS Σακούλες Απορριμμάτων 20τεμ', category: 'Είδη Καθαρισμού & Σπιτιού' }])).toHaveLength(1);
  });
});

describe('a weekly list as people write it (persona test r9, 2026-12-31)', () => {
  const found = (q: string, names: string[]) => rankSearchResults(q, names.map((productName) => ({ productName }))).map((d) => d.productName);
  it.each([
    ['κιμάς μοσχαρίσιος', 'Κιμάς βόειος XXL', 'Κιμάς χοιρινός 500g'],
    ['απορρυπαντικό πλυντηρίου', 'SKIP Υγρό Πλυντηρίου Ρούχων 40 Μεζούρες', 'Fairy Σφουγγάρι'],
    ['γατοτροφή', 'Best Price Κονσέρβα Γάτας Ψάρι 405gr', 'ECONOMY Άμμος Υγιεινής για Γάτες 5kg'],
    ['σκυλοτροφή', 'PEDIGREE Τροφή Σκύλου Βοδινό 400g', 'Λουρί Σκύλου'],
    ['γιαούρτι πρωτεΐνης', 'ΔΕΛΤΑ Complete Protein Γιαούρτι 160g', 'Γιαούρτι Αγελάδας 200g'],
    ['νερά', 'ΒΙΚΟΣ Φυσικό Μεταλλικό Νερό 6x1,5L', 'Νεράιδες Ημίγλυκος Λευκός Οίνος 750ml'],
    ['νερά εξάδα', 'ΒΙΚΟΣ Φυσικό Μεταλλικό Νερό 6x1,5L', 'Νεράιδες Ημίγλυκος Λευκός Οίνος 750ml'],
    ['εμφιαλωμένο νερό', 'ΒΙΚΟΣ Φυσικό Μεταλλικό Νερό 6x1,5L', 'Ava Υγρό Πιάτων Νεράντζι'],
    ['κρασί άσπρο', 'Μπουτάρη Οίνος Λευκός 750ml', 'Μπουτάρη Οίνος Ερυθρός 750ml'],
  ])('«%s» finds «%s» first', (q, first, other) => {
    expect(found(q, [other, first])[0]).toBe(first);
  });
  it('«τζιν» finds gin, not what only holds the letters', () => {
    const [first, ...rest] = found('τζιν', ['Pringles Original 165g', "Hendrick's Gin 700ml"]);
    expect(first).toBe("Hendrick's Gin 700ml");
    expect(rest).toEqual([]);
  });
});
