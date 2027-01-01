import { describe, expect, it } from 'vitest'
import { beforeCut, contradictedLinks, CUT_MODEL, cutReason, identicalNames, makerWords, MAX_BARCODES_PER_ITEM, printedBarcode, usableBarcodes, WALL_MODELS, type TruthLink } from './link-truth'

// Real EAN-13 codes (valid check digits).
const X = '5201193216390', Y = '8076800195057', Z = '8585002504432';

// items: chain#code → [name, ...barcodes]; links: [a, b, model?]; brands: chain#code → the store's brand field
function run(items: Record<string, string[]>, links: [string, string, string?][], apart: [string, string][] = [], brands: Record<string, string> = {}, gone: string[] = [], twins: string[] = []) {
  const barcodesOf = new Map(Object.entries(items).filter(([, v]) => v.length > 1).map(([k, v]) => [k, new Set(v.slice(1))]));
  const rows: TruthLink[] = links.map(([a, b, model = 'openai/gpt-oss-120b low']) => ({ pairKey: `${a}=${b}`, a, b, model }));
  const cuts = contradictedLinks({ links: rows, apart, barcodesOf, nameOf: (k) => items[k]?.[0], brandOf: (k) => brands[k], listed: (k) => !gone.includes(k), namesakes: (k) => (twins.includes(k) ? twins.filter((x) => x !== k) : []) });
  return Object.fromEntries(cuts.map((c) => [c.pairKey, c.why]));
}

describe('links the barcodes contradict', () => {
  // The case that started it: ΑΒ wrote no brand, one name link joined two makers.
  it('cuts the one name link that joins two makers, and keeps both groups', () => {
    const cuts = run({
      'ab#1': ['BARILLA Μακαρόνι Κοφτό 500g', X], 'bazaar#1': ['Barilla Κοφτό Μακαρονάκι 500gr', X],
      'galaxias#2': ['MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', Y], 'masoutis#2': ['Misko Μακαρόνι Κοφτό 500γρ.', Y],
    }, [['ab#1', 'bazaar#1', 'barcode'], ['galaxias#2', 'masoutis#2', 'barcode'], ['ab#1', 'galaxias#2']]);
    expect(cuts).toEqual({ 'ab#1=galaxias#2': 'barcodes differ' });
  });

  it('keeps an old and a new barcode of one product together when the names are identical', () => {
    const items = { 'ab#1': ['ΙΟΝ Σοκολάτα Γάλακτος 100g', X], 'bazaar#1': ['Ίον σοκολάτα γάλακτος 100gr', Y], 'lidl#1': ['Σοκολάτα Γάλακτος ΙΟΝ 100g'] };
    expect(run(items, [['ab#1', 'bazaar#1']])).toEqual({});
    // … also when only an item without a barcode stands between them.
    expect(run(items, [['ab#1', 'lidl#1'], ['bazaar#1', 'lidl#1']])).toEqual({});
  });

  it('one store that sells both under different names proves two products', () => {
    const cuts = run({
      'ab#1': ['ΙΟΝ Σοκολάτα Γάλακτος 100g', X], 'masoutis#1': ['Ίον Γάλακτος Κλασική 100γρ.', X],
      'bazaar#2': ['Ίον σοκολάτα γάλακτος 100gr', Y], 'masoutis#2': ['Ίον Γάλακτος Αμύγδαλα Ολόκληρα 100γρ.', Y],
    }, [['ab#1', 'masoutis#1', 'barcode'], ['bazaar#2', 'masoutis#2', 'barcode'], ['ab#1', 'bazaar#2', 'name-exact']]);
    expect(cuts).toEqual({ 'ab#1=bazaar#2': 'barcodes differ' });
  });

  it('an item without a barcode goes to the closest name', () => {
    const cuts = run({
      'sklavenitis#9': ['MISKO Μακαρόνι Κοφτό 500g'],
      'ab#1': ['BARILLA Μακαρόνι Κοφτό 500g', X], 'galaxias#2': ['MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', Y],
    }, [['ab#1', 'sklavenitis#9'], ['galaxias#2', 'sklavenitis#9']]);
    expect(cuts).toEqual({ 'ab#1=sklavenitis#9': 'closer to another' });
  });

  it('equally close to two barcodes: to neither', () => {
    const cuts = run({
      'sklavenitis#9': ['Dettol Κρεμοσάπουνο 750ml'],
      'ab#1': ['Dettol Κρεμοσάπουνο Χαμομήλι 750ml', X], 'galaxias#2': ['Dettol Κρεμοσάπουνο Τριαντάφυλλο 750ml', Y],
    }, [['ab#1', 'sklavenitis#9'], ['galaxias#2', 'sklavenitis#9']]);
    expect(Object.values(cuts)).toEqual(['between two barcodes', 'between two barcodes']);
  });

  it('leaves alone what no barcode can judge, and what a person decided', () => {
    expect(run({ 'ab#1': ['Α'], 'lidl#1': ['Β'] }, [['ab#1', 'lidl#1']])).toEqual({});
    expect(run({ 'ab#1': ['Misko Κοφτό 500g', X], 'lidl#1': ['Barilla Πέννες 500g', Y] }, [['ab#1', 'lidl#1', 'owner']])).toEqual({});
  });
});

describe('two items read as different never meet', () => {
  it('through a third item: its weaker link goes', () => {
    const items = { 'ab#1': ['Nivea Κρέμα Ημέρας SPF15 50ml'], 'bazaar#2': ['Nivea Κρέμα Ημέρας SPF30 50ml'], 'lidl#3': ['Nivea Κρέμα Ημέρας SPF30 50ml'] };
    const cuts = run(items, [['ab#1', 'lidl#3'], ['bazaar#2', 'lidl#3']], [['ab#1', 'bazaar#2']]);
    expect(cuts).toEqual({ 'ab#1=lidl#3': 'read as different' });
  });

  // ΑΒ's Peppa Pig cereal carries the barcodes of two cereals.
  it('even when one item carries the barcodes of both: it keeps the closest', () => {
    const cuts = run({
      'ab#1': ['Nutri Valley Peppa Pig Honey Rings 375g', X, Y],
      'bazaar#1': ['Nutri Valley Peppa Pig Honey Rings 375gr', X], 'galaxias#2': ['Nutri Valley PJ Masks Fruity Rings 375g', Y],
    }, [['ab#1', 'galaxias#2', 'barcode'], ['ab#1', 'bazaar#1', 'barcode']], [['bazaar#1', 'galaxias#2']]);
    expect(cuts).toEqual({ 'ab#1=galaxias#2': 'read as different' });
  });

  it('is stable: its own cuts, given back as links, are cut again', () => {
    const items = { 'ab#1': ['BARILLA Κοφτό 500g', X], 'galaxias#2': ['MISKO ΚΟΦΤΟ 500GR', Y], 'lidl#3': ['Misko Κοφτό 500g'] };
    const links: [string, string][] = [['ab#1', 'galaxias#2'], ['ab#1', 'lidl#3'], ['galaxias#2', 'lidl#3']];
    expect(run(items, links)).toEqual(run(items, [...links].reverse()));
  });
});

// Discount Markt writes the maker first, in capitals, its own brands included.
describe('a store that always names the maker', () => {
  const dm = (name: string, other: string[], brand = '', model?: string) => Object.values(run(
    { 'discountmarkt#1': [name], 'galaxias#1': other }, [['discountmarkt#1', 'galaxias#1', model]], [], { 'galaxias#1': brand }));

  it('is not linked to another maker, nor to a name that gives none', () => {
    expect(dm('ΧΩΡΙΑΝΟ κεφαλοτύρι τριμμένο 200γρ', ['Κεφαλοτύρι τριμμένο 200g', X])).toEqual(['another maker']);
    expect(dm('DELICIEN μουστάρδα απαλή 500γρ', ["HELLMANN'S Μουστάρδα Απαλή 500g", X])).toEqual(['another maker']);
    // No maker at all: its own unnamed product, or loose goods.
    expect(dm('Σκόρδα 3τεμ', ['Σκόρδα Εισαγωγής Συσκευασία 3τεμ', X], 'ΑΓΡΟΣ')).toEqual(['another maker']);
  });

  it('stays linked when the maker is named, in the name or in the brand field, in either script', () => {
    expect(dm("HELLMANN'S μαγιονέζα 450ml", ['Hellmann’s Real Μαγιονέζα 450ml', X])).toEqual([]);
    expect(dm('McVITIES tartlets μπισκότα λεμόνι 100γρ', ["MACVITIES McVitie's Tartlets Μπισκότα Γεμιστά Λεμόνι 100γρ", X])).toEqual([]);
    expect(dm('ΜΑΚΒΕΛ λαζάνια 500γρ', ['Makvel Λαζάνια 500gr'])).toEqual([]);
    expect(dm('FIX Άνευ μπύρα χωρίς αλκοόλ 330ml', ['Μπύρα Άνευ Χωρίς Αλκοόλ 330ml', X], 'FIX')).toEqual([]);
    expect(dm('ΑΙΑ WUDY λουκάνικα 250γρ', ['WUDY Λουκάνικα 250g'])).toEqual([]);
  });

  it('gives way to a shared barcode and to a person', () => {
    expect(run({ 'discountmarkt#1': ['Κεφαλοτύρι 200γρ', X], 'galaxias#1': ['ΚΟΛΙΟΣ Κεφαλοτύρι 200g', X] }, [['discountmarkt#1', 'galaxias#1']])).toEqual({});
    expect(dm('Κεφαλοτύρι 200γρ', ['ΚΟΛΙΟΣ Κεφαλοτύρι 200g'], '', 'owner')).toEqual([]);
  });

  it('a link it loses does not decide for its neighbours, and other stores are left alone', () => {
    // Γαλαξίας's cheese was «closer» to the wrong one: with that link gone, the right one stands.
    const cuts = run({
      'discountmarkt#1': ['ΧΩΡΙΑΝΟ κεφαλοτύρι τριμμένο 200γρ', X], 'galaxias#1': ['Κεφαλοτύρι τριμμένο 200g'], 'masoutis#1': ['Κολιός Κεφαλοτύρι Τριμμένο 200γρ.', Y],
    }, [['discountmarkt#1', 'galaxias#1'], ['galaxias#1', 'masoutis#1']]);
    expect(cuts).toEqual({ 'discountmarkt#1=galaxias#1': 'another maker' });
    expect(run({ 'ab#1': ['DANONE Activia Φράουλα 2x200g'], 'masoutis#1': ['Activia Φράουλα 2x200γρ.'] }, [['ab#1', 'masoutis#1']])).toEqual({});
  });

  it('reads the maker as the store writes it', () => {
    const of = (name: string) => makerWords(name).join(' ');
    expect(of('HEAD & SHOULDERS σαμπουάν 330ml')).toBe('HEAD SHOULDERS');
    expect(of('Ο ΜΠΑΞΕΣ χυμός 1lt')).toBe('ΜΠΑΞΕΣ');
    expect(of('McVITIES digestive 400γρ')).toBe('McVITIES');
    expect(of("L'OREAL κρέμα 50ml")).toBe("L'OREAL");
    expect(of('7DAYS κρουασάν')).toBe('7DAYS');
    expect(of('PEPSI / PEPSI ZERO SUGAR 1,5lt')).toBe('PEPSI PEPSI ZERO SUGAR');
    expect(of('My Cheese γκούντα 200γρ')).toBe('');
    expect(of('Μοσχάρι κιμάς Α/Α')).toBe('');
  });
});

describe('names that say the opposite', () => {
  const still = 'ΖΑΓΟΡΙ Νερό Φυσικό Μεταλλικό 6x1.5lt', sparkling = 'ΖΑΓΟΡΙ Ανθρακούχο Νερό 6x1,5lt';

  it('are not linked, unless a barcode or a person says so', () => {
    expect(run({ 'ab#1': [still, X], 'marketin#1': [sparkling] }, [['ab#1', 'marketin#1']])).toEqual({ 'ab#1=marketin#1': 'opposite names' });
    expect(run({ 'ab#1': ['AMSTEL Μπύρα Lager Κουτί 500ml'], 'marketin#1': ['AMSTEL Μπύρα Lager Φιάλη 500ml'] }, [['ab#1', 'marketin#1', 'name-exact']])).toEqual({ 'ab#1=marketin#1': 'opposite names' });
    expect(run({ 'galaxias#1': ['Μπύρα Φιάλη Stella Artois 6 x 330ml', X], 'mymarket#1': ['Stella Artois Μπίρα Κουτί 6x330ml', X] }, [['galaxias#1', 'mymarket#1']])).toEqual({});
    expect(run({ 'ab#1': [still], 'marketin#1': [sparkling] }, [['ab#1', 'marketin#1', 'owner']])).toEqual({});
  });

  it('do not meet through a third item: it stays with its own kind', () => {
    // Μασούτης's full milk carries a second barcode, which ΑΒ has on the light one.
    expect(run({
      'ab#light': ['ROYAL Γάλα Μακράς Διάρκειας Ελαφρύ 1lt', X, Z], 'galaxias#light': ['ROYAL ΓΑΛΑ UHT 1,5% ΕΛΑΦΡΥ 1LT.', X],
      'masoutis#full': ['Artima Royal Γάλα 3,5% Λιπαρά 1lt.', Y, Z], 'galaxias#full': ['ROYAL ΓΑΛΑ UHT 3,5% ΠΛΗΡΕΣ 1LT.', Y],
    }, [['ab#light', 'galaxias#light', 'barcode'], ['masoutis#full', 'galaxias#full', 'barcode'], ['ab#light', 'masoutis#full', 'barcode']]))
      .toEqual({ 'ab#light=masoutis#full': 'opposite names' });
    // Bazaar's orangeade says nothing of bubbles; its barcode is on ΑΒ's sparkling one.
    expect(run({
      'sklavenitis#still': ['ΒΙΚΟΣ Πορτοκαλάδα χωρίς Ανθρακικό 330ml'], 'bazaar#1': ['Βίκος Πορτοκαλάδα 330ml', X], 'ab#1': ['ΒΙΚΟΣ Αναψυκτικό Πορτοκαλάδα με Ανθρακικό Φιάλη 330ml', X],
    }, [['sklavenitis#still', 'bazaar#1'], ['bazaar#1', 'ab#1', 'barcode']])).toEqual({ 'sklavenitis#still=bazaar#1': 'opposite names' });
  });
});

describe('two sizes are never linked by name', () => {
  const six = 'ΗΒΗ σόδα 330ml 6τεμ', can = 'Ήβη Σόδα 330ml.';

  it('a link from before the name changed is looked at again', () => {
    const items = { 'discountmarkt#dm-1': [six], 'masoutis#can': [can, X], 'ab#can': ['HBH Σόδα Κουτί 330ml', X], 'mymarket#six': ['Ηβη Σόδα 6x330ml'] };
    expect(run(items, [['discountmarkt#dm-1', 'masoutis#can', 'name-exact'], ['masoutis#can', 'ab#can', 'barcode'], ['discountmarkt#dm-1', 'mymarket#six', 'name-exact']]))
      .toEqual({ 'discountmarkt#dm-1=masoutis#can': 'another size' });
  });

  it('a barcode or a person may link them: stores leave a count out', () => {
    expect(run({ 'bazaar#1': ['Alfa Πίτες Τορτίγια Κλασικές 370gr 6 τμχ', X], 'ab#1': ['ALFA Τορτίγια Κλασική 370g', X] }, [['bazaar#1', 'ab#1', 'barcode']])).toEqual({});
    expect(run({ 'bazaar#1': ['Πίτες Μεγάλες 820gr 10τμχ'], 'ab#1': ['Πίτες Μεγάλες 820g'] }, [['bazaar#1', 'ab#1', 'owner']])).toEqual({});
  });
});

describe('two items one store lists side by side are two products', () => {
  const butter = {
    'sklavenitis#60': ['PRESIDENT Βούτυρο Ανάλατο 60% 200g', X], 'sklavenitis#plain': ['PRESIDENT Βούτυρο Ανάλατο 200g'],
    'ab#60': ['PRESIDENT Βούτυρο Ανάλατο 60% 200g', X], 'marketin#60': ['PRESIDENT Βούτυρο Ανάλατο 60% 200γρ'],
  };
  const links: [string, string, string?][] = [
    ['sklavenitis#60', 'ab#60', 'barcode'], ['sklavenitis#60', 'marketin#60', 'name-exact'], ['sklavenitis#plain', 'marketin#60', 'name-exact'], ['ab#60', 'marketin#60'],
  ];
  it('the one that is further from the rest leaves', () => {
    expect(run(butter, links)).toEqual({ 'sklavenitis#plain=marketin#60': 'two of one store' });
  });
  it('the one closer to all the names of the barcode group stays, not the one closest to a single name', () => {
    expect(run({
      'ab#1': ['COLGATE Οδοντόκρεμα Total Active Prevention Deep Clean 75ml', X], 'galaxias#1': ['Colgate Total Active Prevention Plus Deep Clean Οδοντόκρεμα 75ml', X],
      'masoutis#1': ['Colgate Total Οδοντόκρεμα Active Prevention Plus Deep Clean 75ml.', X], 'mymarket#1': ['Colgate Οδοντόκρεμα Total Active Prevention Clean 75ml', X],
      'sklavenitis#clean': ['COLGATE Total Active Οδοντόκρεμα Prevention Clean 75ml'], 'sklavenitis#deep': ['COLGATE Total Active Οδοντόκρεμα Prevention Deep Clean 75ml'],
    }, [
      ['ab#1', 'galaxias#1', 'barcode'], ['galaxias#1', 'masoutis#1', 'barcode'], ['masoutis#1', 'mymarket#1', 'barcode'],
      ['sklavenitis#clean', 'mymarket#1', 'name-exact'], ['sklavenitis#clean', 'ab#1'], ['sklavenitis#deep', 'ab#1', 'name-exact'], ['sklavenitis#deep', 'mymarket#1'],
    ])).toEqual({ 'sklavenitis#clean=mymarket#1': 'two of one store', 'sklavenitis#clean=ab#1': 'two of one store' });
  });
  it('equally close = we do not know = neither; and the one that has to leave may join the group it is really in', () => {
    const wipes = { 'ab#1': ['MEGA μαντηλάκια 72τεμ', X], 'marketin#a': ['MEGA μαντηλάκια soft 72τεμ'], 'marketin#b': ['MEGA μαντηλάκια care 72τεμ'] };
    expect(run(wipes, [['marketin#a', 'ab#1'], ['marketin#b', 'ab#1']])).toEqual({ 'marketin#a=ab#1': 'two of one store', 'marketin#b=ab#1': 'two of one store' });
    const jelly = {
      'masoutis#1': ['ΓΙΩΤΗΣ Φρουί Ζελέ Φράουλα 2x165γρ', X], 'masoutis#2': ['ΓΙΩΤΗΣ Φρουί Ζελέ Φράουλα Χωρίς Φρούτα 2x165γρ', Y],
      'sklavenitis#1': ['ΓΙΩΤΗΣ Φρουί Ζελέ Φράουλα & κομμάτια Φρούτων 2x165g', X], 'sklavenitis#2': ['ΓΙΩΤΗΣ Φρουί Ζελέ Φράουλα 2x165g'],
    };
    expect(run(jelly, [['masoutis#1', 'sklavenitis#1', 'barcode'], ['masoutis#1', 'sklavenitis#2'], ['masoutis#2', 'sklavenitis#2']]))
      .toEqual({ 'masoutis#1=sklavenitis#2': 'two of one store' });
  });
  it('an item with a closer group of its own is no rival; and «2σε1» tells two shampoos apart', () => {
    expect(run({
      'masoutis#cocoa': ['Αλλατίνη Cookie Μπισκότα Κακάο & Κομμάτια Σοκολάτας 175γρ.', X], 'ab#plain': ['ΑΛΛΑΤΙΝΗ Μπισκότα Cookie Κομμάτια Σοκολάτας 175g', Y],
      'sklavenitis#cocoa': ['ΑΛΛΑΤΙΝΗ Cookie Μπισκότα με Κακάο & Κομματάκια Σοκολάτας 175g'], 'sklavenitis#plain': ['ΑΛΛΑΤΙΝΗ Cookie Μπισκότα με Κομμάτια Σοκολάτας 175g'],
    }, [['masoutis#cocoa', 'sklavenitis#cocoa'], ['masoutis#cocoa', 'sklavenitis#plain'], ['ab#plain', 'sklavenitis#plain']]))
      .toEqual({ 'masoutis#cocoa=sklavenitis#plain': 'two of one store' });
    expect(run({
      'masoutis#2in1': ['Head & Shoulders Σαμπουάν 2σε1 Classic Clean 625ml.', X],
      'ab#2in1': ['HEAD&SHOULDERS Σαμπουάν Classic Clean 2σε1 625ml'], 'ab#plain': ['HEAD&SHOULDERS Σαμπουάν Classic Clean 625ml'],
    }, [['masoutis#2in1', 'ab#2in1'], ['masoutis#2in1', 'ab#plain']])).toEqual({ 'masoutis#2in1=ab#plain': 'two of one store' });
  });
  it('a code we made from a printed name is no second product: a leaflet writes in its own way', () => {
    expect(run({ 'ab#7236629': ['COROLLA Αραβοσιτέλαιο 5 Lt', X], 'ab#abl-96c9': ['COROΛA αραβοσιτέλαιο 5lt'], 'galaxias#1': ['CORΟΛΑ ΑΡΑΒΟΣΙΤΕΛΑΙΟ 5LT', X] },
      [['ab#7236629', 'galaxias#1', 'barcode'], ['ab#abl-96c9', 'galaxias#1']])).toEqual({});
  });
  it('an old code the store no longer lists is no second product', () => {
    expect(run(butter, links, [], {}, ['sklavenitis#plain'])).toEqual({});
  });
  it('nor is the offer written into the name, or one name twice', () => {
    expect(run({
      'marketin#1': ['ΠΙΝΔΟΣ σνίτσελ κοτόπουλο 420γρ'], 'marketin#2': ['ΠΙΝΔΟΣ σνίτσελ κοτόπουλο 420γρ -20%'], 'marketin#3': ['ΠΙΝΔΟΣ Σνίτσελ Κοτόπουλο 420γρ (-20% Φθηνότερα)'],
      'masoutis#1': ['Πίνδος Σνίτσελ Κοτόπουλο 420γρ.', X],
    }, [['marketin#1', 'masoutis#1'], ['marketin#2', 'masoutis#1'], ['marketin#3', 'masoutis#1']])).toEqual({});
  });
});

describe('one name on two items of a store', () => {
  // Σκλαβενίτης, 2027-01-01: the bottle 1,78, the can 1,55, both «ΑΜΣΤΕΛ Μπίρα Lager 500ml».
  const BOTTLE = 'sklavenitis#4026670', CAN = 'sklavenitis#4026399';
  const items = { [BOTTLE]: ['ΑΜΣΤΕΛ Μπίρα Lager 500ml'], [CAN]: ['ΑΜΣΤΕΛ Μπίρα Lager 500ml', X], 'masoutis#1': ['Άμστελ Μπίρα Lager 500ml.', X] };
  const twins = [BOTTLE, CAN];
  it('points to neither: only a barcode links them', () => {
    expect(run(items, [[BOTTLE, 'masoutis#1', 'name-exact'], [CAN, 'masoutis#1', 'barcode']], [], {}, [], twins)).toEqual({ [`${BOTTLE}=masoutis#1`]: 'one name, two items' });
    expect(run(items, [[BOTTLE, 'masoutis#1', 'name-exact']])).toEqual({}); // one item of that name: as before
  });
  it('someone who looked at the packs may link one of them', () => {
    const can = { [BOTTLE]: ['ΑΛΦΑ Μπίρα Lager 500ml'], [CAN]: ['ΑΛΦΑ Μπίρα Lager 500ml'], 'masoutis#1': ['Άλφα Μπίρα Lager 500ml.', X] };
    expect(run(can, [[BOTTLE, 'masoutis#1', 'name-exact'], [CAN, 'masoutis#1', 'claude-opus-5-6']], [[BOTTLE, 'masoutis#1']], {}, [], twins)).toEqual({ [`${BOTTLE}=masoutis#1`]: 'one name, two items' });
  });
  it('an old and a new code of one product are no two items', () => {
    const skip = { 'galaxias#1': ['Skip Active Clean 20 μεζ', X], 'galaxias#2': ['Skip Active Clean 20 μεζ', Y], 'ab#1': ['SKIP Active Clean 20 Μεζούρες', X, Y], 'sklavenitis#1': ['SKIP Active Clean 20 πλύσεις'] };
    expect(run(skip, [['galaxias#1', 'ab#1', 'barcode'], ['galaxias#2', 'ab#1', 'barcode'], ['sklavenitis#1', 'galaxias#1']], [], {}, [], ['galaxias#1', 'galaxias#2'])).toEqual({});
  });
});

describe('barcodes that may speak', () => {
  it('drops an item that answers to too many (My Market\'s Arla had 41), and in-store codes', () => {
    const digit = (s: string) => (10 - ([...s].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
    const many = Array.from({ length: MAX_BARCODES_PER_ITEM + 1 }, (_, i) => `52011932${String(i).padStart(4, '0')}`).map((s) => s + digit(s));
    const out = usableBarcodes([...many.map((barcode) => ({ item: 'mymarket#38531', barcode })), { item: 'ab#1', barcode: X }, { item: 'ab#2', barcode: '2101368000000' }]);
    expect([...out]).toEqual([['ab#1', new Set([X])]]);
  });

  it('reads a padded EAN-8 as the code on the pack', () => {
    expect(printedBarcode('0000050173808')).toBe('50173808');
    expect(printedBarcode(X)).toBe(X);
  });

  // ΑΒ writes an American barcode with 12 digits, Μασούτης with 13: the link was
  // cut as «barcodes differ» (2026-12-25).
  it('reads 12 and 13 digits of one American barcode as one', () => {
    const barcodesOf = usableBarcodes([{ item: 'ab#1', barcode: '070177050610' }, { item: 'masoutis#1', barcode: '0070177050610' }]);
    const name: Record<string, string> = { 'ab#1': 'TWININGS Earl Grey 50g', 'masoutis#1': 'Twinings Τσάι Μαύρο Earl Grey 25φακ. 50γρ.' };
    expect(contradictedLinks({ links: [{ pairKey: 'k', a: 'ab#1', b: 'masoutis#1', model: 'openai/gpt-oss-120b low' }], barcodesOf, nameOf: (i) => name[i] })).toEqual([]);
  });

  it('a private code speaks for no item, padded or not', () => {
    expect(usableBarcodes([{ item: 'ab#1', barcode: '21011337' }, { item: 'masoutis#1', barcode: '0000021011337' }]).size).toBe(0);
  });

  it('identical names: the wording may differ in case, accents and units, never in variant or size', () => {
    expect(identicalNames('MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', 'Misko Μακαρόνι Κοφτό 500g')).toBe(true);
    expect(identicalNames('Misko Μακαρόνι Κοφτό 500g', 'Misko Μακαρόνι Κοφτό 1kg')).toBe(false);
    expect(identicalNames('Misko', null)).toBe(false);
  });
});

describe('a cut remembers what it was', () => {
  it('and gives it back', () => {
    const was = { model: 'openai/gpt-oss-120b low', reason: 'same product [A: - | B: σακούλα] · was unsure' };
    expect(beforeCut(cutReason('barcodes differ', was))).toEqual(was);
    expect(beforeCut(cutReason('closer to another', { model: 'name-exact', reason: null }))).toEqual({ model: 'name-exact', reason: '' });
    expect(beforeCut('barcode 5201 · was unsure')).toBeNull();
    expect(cutReason('barcodes differ', { model: 'm', reason: 'x'.repeat(900) })).toHaveLength(400);
  });

  it('its own mark is no wall', () => expect(WALL_MODELS.has(CUT_MODEL)).toBe(false));
});

describe('the order of the rows', () => {
  // 400 made-up graphs of 14 items, 8 shuffles each: the same cuts every time (2026-12-25).
  it('does not change what is cut, nor does which side is called A', () => {
    const items: Record<string, string[]> = {
      'ab#1': ['BARILLA Μακαρόνι Κοφτό 500g', X], 'bazaar#1': ['Barilla Κοφτό Μακαρονάκι 500gr', X],
      'galaxias#2': ['MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', Y], 'masoutis#2': ['Misko Μακαρόνι Κοφτό 500γρ.', Y],
      'sklavenitis#3': ['Μακαρόνι Κοφτό 500g'], 'marketin#4': ['MISKO Μακαρόνι Κοφτό 500g'], 'sklavenitis#5': ['Misko Κοφτό Μακαρόνι 500γρ'],
    };
    const links: [string, string][] = [
      ['ab#1', 'bazaar#1'], ['galaxias#2', 'masoutis#2'], ['ab#1', 'galaxias#2'], ['bazaar#1', 'sklavenitis#3'], ['masoutis#2', 'sklavenitis#3'],
      ['marketin#4', 'sklavenitis#3'], ['galaxias#2', 'marketin#4'], ['marketin#4', 'sklavenitis#5'], ['ab#1', 'sklavenitis#5'],
    ];
    const cut = (rows: [string, string][]) => Object.keys(run(items, rows)).map((k) => k.split('=').sort().join('=')).sort();
    const want = cut(links);
    expect(want.length).toBeGreaterThan(0);
    for (let turn = 1; turn < links.length; turn++) {
      const rows = [...links.slice(turn), ...links.slice(0, turn)];
      expect(cut(rows)).toEqual(want);
      expect(cut([...rows].reverse().map(([a, b]) => [b, a]))).toEqual(want);
    }
  });
});
