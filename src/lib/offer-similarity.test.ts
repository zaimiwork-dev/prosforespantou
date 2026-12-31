import { describe, it, expect } from 'vitest';
import {
  salientTokens,
  nameSimilarity,
  filterComparable,
  variantConflict,
  quantityConflict,
  numberConflict,
  COMPARISON_SIMILARITY_FLOOR,
  foldHomoglyphs,
  withConflict,
} from './offer-similarity';

// Real displayed comparisons from 2026-11-22.
describe('numberConflict (each name has a number the other lacks)', () => {
  it('an age before the size counts («55+ 50ml»)', () => {
    expect(numberConflict("L'OREAL Wrinkle Expert Κρέμα Ημέρας 55+ 50ml", "L'OREAL Wrinkle Expert 65+ Κρέμα Ημέρας 50ml")).toBe(true);
    expect(numberConflict("L'OREAL Wrinkle Expert Κρέμα Ημέρας 65+ 50ml", "L'OREAL Wrinkle Expert 65+ Κρέμα Ημέρας 50ml")).toBe(false);
    expect(numberConflict('Μπύρα Κουτί 330ml (5+1 Δώρο)', 'Μπύρα Κουτί 6x330ml')).toBe(false);
  });

  it('rejects the five different products that were being compared', () => {
    expect(numberConflict('Wella Koleston Βαφή Μαλλιών Νo66/46', 'Koleston Βαφή Μαλλιών Νο55/46 50ml')).toBe(true);
    expect(numberConflict('Pampers Premium Care Νο2 (4-8kg.) Jumbo Pack 68τεμ.', 'Pampers Premium Care No 4 68τεμ')).toBe(true);
    expect(numberConflict(
      'GILLETTE Fusion5 Ξυριστική Μηχανή Proglide & 2 Ανταλλακτικές Κεφαλές',
      'Gillette Fusion5 Ξυριστική Μηχανή Με Λαβή Βάση Στήριξης +5 Ανταλλακτικές Κεφαλές',
    )).toBe(true);
    expect(numberConflict('Vapona Εντομοαπωθητικό Υγρό για 90 Νύχτες Ανταλλακτικό 2x18ml', 'Vapona Εντομοαπωθητικό Υγρό 45 Νύχτες 18ml')).toBe(true);
    expect(numberConflict('Sanitas Αρωματικές Σακούλες Απορριμμάτων Μικρές 46x56cm 30τεμ', 'SANITAS Σακούλες Απορριμμάτων Μικρές 46x50cm 25lt 30τεμ')).toBe(true);
  });

  it('keeps the same product written differently', () => {
    expect(numberConflict('Koleston Βαφή Μαλλιών Νο 7/1 50ml', 'Wella Koleston Βαφή Μαλλιών Νo7/1')).toBe(false);
    expect(numberConflict('Syoss Oleo Βαφή Ξανθό Σκούρο 6-10', 'Syoss Βαφή Μαλλιών Oleo Intense No6-10 Ξανθό Σκούρο')).toBe(false);
    expect(numberConflict('K2r Colour Catcher Χρωμοπαγίδα 52Φύλλων', 'K2R Colour Catcher Χρωμοπαγίδα 52 φύλλα')).toBe(false);
    expect(numberConflict('Dettol Πολυκαθαριστικό 24 Ώρες Ocean Fresh 460ml', 'DETTOL 24 Ώρες Αντιβακτηριδιακό Σπρέι Ocean Fresh 460ml')).toBe(false);
    // one name just omits a number: not a conflict
    expect(numberConflict('BIOTEN Glow Expert 4D Κρέμα Ημέρας Spf15 50ml', 'Bioten Κρέμα Ημέρας Glow Expert 4D 50ml')).toBe(false);
    expect(numberConflict('Softex Classic Pure Χαρτί Υγείας 2 Φύλλων 8αρι 0,496kg', 'SOFTEX Classic Pure Χαρτί Υγείας 2 Φύλλων 8τεμ 496g')).toBe(false);
    expect(numberConflict('Wet Hankies Υγρά Μαντηλάκια Orange 4x15', 'Wet Hankies Υγρά Μαντηλάκια Πορτοκάλι 4x15τεμ.')).toBe(false);
  });

  it('is part of filterComparable, so the sheet and the nightly count agree', () => {
    const rows = [{ n: 'Pampers Premium Care No 4 68τεμ', c: 'mymarket' }, { n: 'Pampers Premium Care Νο2 68τεμ', c: 'sklavenitis' }];
    const kept = filterComparable('Pampers Premium Care Νο2 (4-8kg.) Jumbo Pack 68τεμ.', rows, (r) => r.n, (r) => r.c);
    expect(kept.map((r) => r.c)).toEqual(['sklavenitis']);
  });
});

describe('variantConflict (flavour/fat/type guard)', () => {
  it('blocks product-type variants that shared one family before 2026-08-23', () => {
    // Both names used to land in the single 'sokolat' family and compare.
    expect(variantConflict('ΙΟΝ Σοκολάτα Γάλακτος 100gr', 'ΙΟΝ Σοκολάτα Υγείας 100gr')).toBe(true);
    expect(variantConflict('Nescafe Καφές Espresso 200g', 'Nescafe Καφές Φίλτρου 200g')).toBe(true);
    expect(variantConflict('Ariel Σκόνη Χρωματιστά 40 μεζ', 'Ariel Σκόνη Λευκών 40 μεζ')).toBe(true);
    expect(variantConflict('Λαχανικά Αλατισμένα 200g', 'Λαχανικά Ανάλατα 200g')).toBe(true);
  });
  it('ignores a product-type word OUTSIDE its domain (regression, 2026-09-02)', () => {
    // 'γάλακτος' is just the genitive of "milk". Added unconditionally on
    // 2026-08-23, it fired on every dairy drink and split the SAME product at
    // two chains — which is what broke dedupe-deals' cross-chain test.
    expect(variantConflict(
      'Μεβγάλ Γάλα Protein Μπανάνα 330ml',
      'Μεβγάλ High Protein Ρόφημα Γάλακτος Μπανάνα 330ml.',
    )).toBe(false);
    // Same shape, no chocolate anywhere: the type words must stay inert.
    expect(variantConflict('Νουνού Ρόφημα Γάλακτος 1lt', 'Νουνού Γάλα 1lt')).toBe(false);
  });

  it('still splits milk vs dark chocolate, where the word DOES mark a type', () => {
    expect(variantConflict('ΙΟΝ Σοκολάτα Γάλακτος 100gr', 'ΙΟΝ Σοκολάτα Υγείας 100gr')).toBe(true);
  });

  it('splits coffee types even when the pack never prints «καφές»', () => {
    // The type roots anchor themselves — seeing "Espresso" is already proof we
    // are looking at coffee.
    expect(variantConflict('Lavazza Espresso 250g', 'Lavazza Φίλτρου 250g')).toBe(true);
  });

  it('leaves a water filter alone — «φίλτρου» outside coffee is not a type', () => {
    expect(variantConflict('Brita Φίλτρου Νερού Ανταλλακτικό', 'Brita Ανταλλακτικό Νερού')).toBe(false);
  });

  it('still allows the same product-type across scripts', () => {
    expect(variantConflict('ION Sokolata Galaktos 100g', 'ΙΟΝ Σοκολάτα Γάλακτος 100γρ')).toBe(false);
    expect(variantConflict('Nescafe Espresso 200g', 'Νεσκαφέ Εσπρέσο 200γρ')).toBe(false);
  });
  it('blocks different flavours that otherwise score high', () => {
    expect(variantConflict('LIPTON ICE TEA GREEN LEMON 500ML', 'Lipton Ice Tea Green Φράουλα 500ml')).toBe(true);
    expect(variantConflict('Παπαδοπούλου Μπισκότα Σοκολάτα 200g', 'Παπαδοπούλου Μπισκότα Λεμόνι 200g')).toBe(true);
  });
  it('blocks fat / sugar / type differences', () => {
    expect(variantConflict('Adoro Τυρί Κρέμα Light 200gr', 'ADORO ΤΥΡΙ ΚΡΕΜΑ 200ΓΡ')).toBe(true);
    expect(variantConflict('Γάλα ΝΟΥΝΟΥ Πλήρες 1L', 'Γάλα ΝΟΥΝΟΥ Ελαφρύ 1L')).toBe(true);
    expect(variantConflict('FANTA Πορτοκαλάδα 6x330ml', 'Fanta Πορτοκαλάδα Zero 6x330ml')).toBe(true);
  });
  it('treats latin/greek spellings of the same flavour as equal', () => {
    expect(variantConflict('FAIRY LEMON 660ML', 'Fairy Λεμόνι 660ml')).toBe(false);
    expect(variantConflict('Coca Cola Zero 330ml', 'Coca-Cola Zero 330ml')).toBe(false);
  });
  it('does not block on the generic word "Χωρίς" or wine colour', () => {
    expect(variantConflict('Brava Μουστάρδα Απαλή 430gr', 'BRAVA Μουστάρδα Απαλή Χωρίς γλουτένη 430g')).toBe(false);
    expect(variantConflict('MARTINI Prosecco 750ml', 'MARTINI Prosecco Αφρώδης Λευκός Οίνος 750ml')).toBe(false);
  });
  it('blocks cosmetic/cleaning scent variants (live miss 2026-07-07)', () => {
    expect(variantConflict(
      'PALMOLIVE Naturals Κρεμοσάπουνο Αμύγδαλο & Γάλα Ανταλλακτικό Σακουλάκι Vegan 900ml',
      'Palmolive Κρεμοσάπουνο Μέλι & Γάλα Ανταλλακτικό 900ml'
    )).toBe(true);
    expect(variantConflict('Dettol Κρεμοσάπουνο Chamomile 250ml', 'Dettol Κρεμοσάπουνο Aloe 250ml')).toBe(true);
    // same scent in two alphabets stays comparable
    expect(variantConflict('Palmolive Honey & Milk 900ml', 'Palmolive Μέλι & Γάλα 900ml')).toBe(false);
  });
});

describe('quantityConflict (net quantity guard)', () => {
  it('blocks different weights, volumes, and piece counts', () => {
    expect(quantityConflict('Barilla Πένες 500g', 'Barilla Πένες 400γρ')).toBe(true);
    expect(quantityConflict('Ariel Υγρό 70μεζ 3,15lt', 'Ariel Υγρό 30μεζ 1,35L')).toBe(true);
    expect(quantityConflict('Septona Δίσκοι 120τεμ', 'Septona Δίσκοι 60 τεμάχια')).toBe(true);
  });

  it('normalizes equivalent units', () => {
    expect(quantityConflict('Γάλα 1L', 'Γάλα 1000ml')).toBe(false);
    expect(quantityConflict('Μπίρα 0,33lt', 'Μπίρα 330ml')).toBe(false);
    expect(quantityConflict('Τυρί 1kg', 'Τυρί 1000gr')).toBe(false);
  });

  it('reads thousandths written with the small unit («1,160ml» = «1,16lt»)', () => {
    expect(quantityConflict('Tesori D\'oriente Μαλακτικό Byzantium 58μεζ 1,160ml', 'Tesori D\'Oriente Μαλακτικό Byzantium 58mez. 1,16lt.')).toBe(false);
    expect(quantityConflict('Omino Bianco Υγρό 37μεζ 1.480ml', 'Omino Bianco Υγρό 37μεζ 1,48lt')).toBe(false);
    expect(quantityConflict('Χαρτοπετσέτες 0,133gr', 'Χαρτοπετσέτες 133γρ')).toBe(false);
    expect(quantityConflict('Μαλακτικό 1,160ml', 'Μαλακτικό 1,26lt')).toBe(true);
    expect(quantityConflict('Αλλαντικά 23,5gr', 'Αλλαντικά 235gr')).toBe(true);
  });

  it('stays permissive when one abbreviated name omits quantity', () => {
    expect(quantityConflict('Cajoline 52 πλύσεις', 'Cajoline Μύρτιλο & Ορχιδέα')).toBe(false);
  });

  it('ignores body-weight ranges but still reads the item count', () => {
    expect(quantityConflict('Πάνες No4 9-14kg 46τεμ', 'Πάνες No4 46 τεμάχια')).toBe(false);
    expect(quantityConflict('Πάνες No4 9-14kg 46τεμ', 'Πάνες No4 9-14kg 52τεμ')).toBe(true);
  });
});

// Real names from the 2026-06-12 user report: an AB "Στιγμιαίος Καφές Rich
// Caramel 95g" offer rendered NESCAFE Gold and NESCAFE Organic (different
// products, same mis-mapped productId, same 95g pack) in ΣΥΓΚΡΙΣΗ ΤΙΜΗΣ.
const AB_RICH_CARAMEL = 'Στιγμιαίος Καφές Rich Caramel 95g';
const SKL_RICH_CARAMEL = 'NESCAFE Rich Caramel Καφές Στιγμιαίος 95γρ';
const SKL_GOLD = 'NESCAFE Gold Καφές Στιγμιαίος 95g';
const SKL_ORGANIC = 'NESCAFE Organic Καφές Στιγμιαίος Βιολογικός 95g';

describe('salientTokens', () => {
  it('strips accents, final sigma, short noise words', () => {
    const t = salientTokens('Καφές με Γάλα σε κουτί');
    expect(t.has('καφεσ')).toBe(true);
    expect(t.has('γαλα')).toBe(true);
    expect(t.has('με')).toBe(false);
    expect(t.has('σε')).toBe(false);
  });

  it('canonicalizes size units across spellings', () => {
    expect(salientTokens('Φέτα 280γρ').has('280g')).toBe(true);
    expect(salientTokens('Feta 280gr').has('280g')).toBe(true);
    expect(salientTokens('Νερό 1lt').has('1l')).toBe(true);
  });

  it('splits multiplier packs so 2*1L and 2x1lt agree', () => {
    const a = salientTokens('COCA COLA ZERO 2*1L');
    const b = salientTokens('Coca-Cola Zero 2x1lt');
    expect(a.has('1l')).toBe(true);
    expect(b.has('1l')).toBe(true);
  });

  it('transliterates Latin brand tokens to Greek', () => {
    expect(salientTokens('NESCAFE Classic').has('νεσκαφε')).toBe(true);
    expect(salientTokens('ΝΕΣΚΑΦΕ Κλασικός').has('νεσκαφε')).toBe(true);
    expect(salientTokens('VERGINA Weiss').has('βεργινα')).toBe(true);
  });
});

describe('nameSimilarity', () => {
  it('same product, different chain naming → above floor', () => {
    expect(nameSimilarity(AB_RICH_CARAMEL, SKL_RICH_CARAMEL))
      .toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
    expect(nameSimilarity('COCA COLA ZERO 2*1L', 'Coca-Cola Zero 2x1lt'))
      .toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
    expect(nameSimilarity('Φέτα ΗΠΕΙΡΟΣ 400γρ', 'ΗΠΕΙΡΟΣ Φέτα ΠΟΠ 400g'))
      .toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
  });

  it('different variants of the same brand → below floor', () => {
    expect(nameSimilarity(AB_RICH_CARAMEL, SKL_GOLD))
      .toBeLessThan(COMPARISON_SIMILARITY_FLOOR);
    expect(nameSimilarity(AB_RICH_CARAMEL, SKL_ORGANIC))
      .toBeLessThan(COMPARISON_SIMILARITY_FLOOR);
  });

  it('survives abbreviations, Greek inflection, unit spellings (audit false-positives)', () => {
    // Found while auditing real mappings: these are the SAME product and must
    // not be flagged as mismatches.
    expect(nameSimilarity(
      'Υφαντής Φιλέτο Γαλοπούλας Καπνιστό & Milner 280gr',
      'ΥΦΑΝΤΗΣ ΦΙΛ. ΓΑΛΟΠ. ΚΑΠ. & MILNER 280ΓΡ'
    )).toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
    expect(nameSimilarity(
      'Pantene Αφρός Πλούσιος Όγκος 200ml',
      'Pantene Pro-V Αφρός Για Πλούσιο Όγκο 200ml.'
    )).toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
    expect(nameSimilarity(
      'Fabuloso Θαλασσινή Φρεσκάδα Καθαριστικό Πατώματος 1000ml',
      'Fabuloso Υγρό Καθαριστικό Θαλασσινή Φρεσκάδα 1lt.'
    )).toBeGreaterThanOrEqual(COMPARISON_SIMILARITY_FLOOR);
  });

  it('number tokens never prefix-match ("2" vs "250ml")', () => {
    const a = salientTokens('Χυμός 2x1lt');
    expect(a.has('2')).toBe(true);
    expect(nameSimilarity('Σαμπουάν 250ml', 'Χυμός 2x1lt')).toBe(0);
  });

  it('unrelated products → near zero', () => {
    expect(nameSimilarity('Pampers Premium Care Πάνες No4', 'DIXAN Απορρυπαντικό ρούχων'))
      .toBeLessThan(0.1);
  });

  it('empty / missing names never pass', () => {
    expect(nameSimilarity(null, SKL_GOLD)).toBe(0);
    expect(nameSimilarity(AB_RICH_CARAMEL, '')).toBe(0);
  });
});

describe('filterComparable', () => {
  const mk = (name: string, chain: string, id: string) => ({ name, chain, id });
  type Row = ReturnType<typeof mk>;
  const getName = (c: Row) => c.name;
  const getChain = (c: Row) => c.chain;

  it('keeps the right product and drops mis-mapped siblings (user-reported case)', () => {
    const candidates = [
      mk(SKL_RICH_CARAMEL, 'sklavenitis', 'right'),
      mk(SKL_GOLD, 'sklavenitis', 'wrong-gold'),
      mk(SKL_ORGANIC, 'sklavenitis', 'wrong-organic'),
    ];
    const kept = filterComparable(AB_RICH_CARAMEL, candidates, getName, getChain);
    expect(kept.map((c) => c.id)).toEqual(['right']);
  });

  it('drops a lone mis-mapped candidate even without a better sibling', () => {
    const kept = filterComparable(
      AB_RICH_CARAMEL,
      [mk(SKL_GOLD, 'sklavenitis', 'wrong-gold')],
      getName,
      getChain
    );
    expect(kept).toEqual([]);
  });

  it('keeps identically-named web+leaflet rows of one chain', () => {
    const candidates = [
      mk(SKL_RICH_CARAMEL, 'sklavenitis', 'web-row'),
      mk(SKL_RICH_CARAMEL, 'sklavenitis', 'leaflet-row'),
    ];
    const kept = filterComparable(AB_RICH_CARAMEL, candidates, getName, getChain);
    expect(kept.map((c) => c.id).sort()).toEqual(['leaflet-row', 'web-row']);
  });

  it('judges each chain independently', () => {
    const candidates = [
      mk(SKL_RICH_CARAMEL, 'sklavenitis', 'skl-right'),
      mk(SKL_GOLD, 'masoutis', 'mas-wrong'),
    ];
    const kept = filterComparable(AB_RICH_CARAMEL, candidates, getName, getChain);
    expect(kept.map((c) => c.id)).toEqual(['skl-right']);
  });

  it('drops a differently-sized item even when the rest of the name matches', () => {
    const kept = filterComparable(
      'Barilla Πένες Ριγέ 500g',
      [mk('Barilla Πένες Ριγέ 400g', 'mymarket', 'wrong-size')],
      getName,
      getChain,
    );
    expect(kept).toEqual([]);
  });
});

describe('foldHomoglyphs (mixed-script typos in chain feeds)', () => {
  it('repairs a Latin letter sitting inside a Greek word', () => {
    // «ΝΩMA» carries a Latin M. This exact pair was rejected as a brand
    // mismatch against «ΝΩΜΑ» in CI run 33623570913.
    expect(foldHomoglyphs('νωma')).toBe('νωμα');
    expect(foldHomoglyphs('mπριζολεσ')).toBe('μπριζολεσ');
    expect(foldHomoglyphs('kαδοσ')).toBe('καδοσ');
  });

  it('leaves a purely Latin word alone', () => {
    // Folding a real Latin brand would corrupt it — "nescafe" must not become
    // Greek letters.
    expect(foldHomoglyphs('nescafe')).toBe('nescafe');
    expect(foldHomoglyphs('gold')).toBe('gold');
    expect(foldHomoglyphs('no3')).toBe('no3');
  });

  it('leaves a purely Greek word alone', () => {
    expect(foldHomoglyphs('νωμα')).toBe('νωμα');
  });

  it('makes the typo and the correct spelling compare as one token', () => {
    expect(foldHomoglyphs('νωma')).toBe(foldHomoglyphs('νωμα'));
  });

  it('handles empty input', () => {
    expect(foldHomoglyphs('')).toBe('');
  });

  it('lifts similarity for a real mixed-script pair', () => {
    // Same product, one side typo'd — previously these lost a shared token.
    const a = nameSimilarity('ΝΩMA Λευκό τυρί Τελεμές 400g', 'ΝΩΜΑ Λευκό τυρί Τελεμές 400g');
    expect(a).toBe(1);
  });

  it('does not merge genuinely different Latin and Greek words', () => {
    // "no" (Latin) and "νο" (Greek) only converge when the token is mixed;
    // two clean single-script words stay distinct.
    expect(foldHomoglyphs('no')).toBe('no');
    expect(foldHomoglyphs('νο')).toBe('νο');
  });
});

describe('withConflict («με …» ingredients, 12-04)', () => {
  it('an ingredient on one side only is a different product', () => {
    const src = 'BARILLA Collezione Τορτελίνια με Τυρί 250g';
    expect(withConflict(src, 'Barilla Collezione Τορτελίνι Με Προσούτο & Τυρί 250γρ.')).toBe(true);
    expect(withConflict(src, 'BARILLA Ζυμαρικά Τορτελίνι Με Τυρί 250gr')).toBe(false);
    expect(withConflict(src, 'BARILLA TORTELLINI ΜΕ ΤΥΡΙΑ LA COLLEZIONE 250GR')).toBe(false);
    expect(withConflict('ΙΟΝ Σοκολάτα Γάλακτος με ολόκληρα Φουντούκια 100g', 'ΙΟΝ Σοκολάτα Γάλακτος Με Φουντούκια 100gr')).toBe(false);
    expect(withConflict(src, 'BARILLA Collezione Τορτελίνια 250g')).toBe(false);
  });
});
