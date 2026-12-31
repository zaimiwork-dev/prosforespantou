import { describe, expect, it } from 'vitest';
import { apostropheForms, correctQuery, correctWord, greekFromLatin, greekSoundKey, latinSoundKeys, parseQuery, latinFromGreek } from './search-query';
import { isStrongMatch, rankSearchResults, rankSearchScored } from './search-rank';

describe('parseQuery', () => {
  it('splits words and sizes, drops filler words', () => {
    const p = parseQuery('Ελαιόλαδο 5 λίτρα');
    expect(p.words.map((w) => w.text)).toEqual(['ελαιολαδο']);
    expect(p.numbers).toEqual([{ value: '5', unit: 'l' }]);
    expect(parseQuery('φαγε total 2%').numbers).toEqual([{ value: '2%', unit: null }]);
    expect(parseQuery('γάλα 1,5 lt').numbers).toEqual([{ value: '1.5', unit: 'l' }]);
    expect(parseQuery('κέτσαπ με 500gr').numbers).toEqual([{ value: '500', unit: 'g' }]);
    expect(parseQuery('πάνες για το μωρό').words.map((w) => w.text)).toEqual(['πανεσ', 'μωρο']);
  });

  it('a brand with a number in it stays a word', () => {
    expect(parseQuery('7up').words.map((w) => w.text)).toEqual(['7up']);
  });

  it('finds the other number of a Greek word', () => {
    expect(parseQuery('ντομάτες').words[0].variants).toContain('ντοματ');
    expect(parseQuery('πάνες').words[0].variants).not.toContain('παν'); // too short to stem
    // Persona round 7: «μπύρες» found cereal bars («μπάρες») via the typo fix.
    expect(parseQuery('μπύρες').words[0].variants).toEqual(expect.arrayContaining(['μπυρα', 'μπυρη']));
    expect(parseQuery('μπιρες').words[0].variants).toContain('μπιρα');
    expect(parseQuery('πάνες').words[0].variants).not.toContain('πανα');
    expect(parseQuery('φέτες').words[0].variants).not.toContain('φετα');
  });
});

describe('several words, any order (persona test 2026-12-02)', () => {
  const p5 = { productName: 'Pampers Active Baby Πάνες Νο5 (11-16kg) 50τεμ', category: 'Βρεφικά Είδη', hotScore: 5 };
  const p4 = { productName: 'Pampers Active Baby Πάνες Νο4 (9-14kg) 58τεμ', category: 'Βρεφικά Είδη', hotScore: 30 };
  const wipes = { productName: 'Pampers Μωρομάντηλα Sensitive 52τεμ', category: 'Βρεφικά Είδη', hotScore: 40 };

  it('«pampers 5» puts size 5 first and still lists the rest', () => {
    const r = rankSearchResults('pampers 5', [p4, wipes, p5]);
    expect(r[0]).toBe(p5);
    expect(r).toHaveLength(3);
  });

  it('«πανες pampers» = «pampers πανες»: nappies before wipes', () => {
    for (const q of ['πανες pampers', 'pampers πάνες']) {
      const r = rankSearchResults(q, [wipes, p4, p5]);
      expect(r.slice(0, 2)).toEqual(expect.arrayContaining([p4, p5]));
      expect(r[2]).toBe(wipes);
    }
  });

  it('«ελαιολαδο 5 λιτρα» prefers the 5-litre tin', () => {
    const tin = { productName: 'Μινέρβα Χωριό Ελαιόλαδο 5lt', category: 'Είδη Παντοπωλείου', hotScore: 0 };
    const bottle = { productName: 'Μινέρβα Χωριό Ελαιόλαδο 1lt', category: 'Είδη Παντοπωλείου', hotScore: 50 };
    expect(rankSearchResults('ελαιολαδο 5 λιτρα', [bottle, tin])[0]).toBe(tin);
  });

  it('«λαδι» means cooking oil before hair oil', () => {
    const hair = { productName: 'Wella Deluxe Rich Λάδι Λάμψης Μαλλιών 100ml', category: 'Προσωπική Φροντίδα', hotScore: 40 };
    const olive = { productName: 'Άλτις Κλασικό Ελαιόλαδο 1lt', category: 'Είδη Παντοπωλείου', hotScore: 0 };
    expect(rankSearchResults('λαδι', [hair, olive])[0]).toBe(olive);
  });
});

describe('typo correction against the words of today\'s offers', () => {
  const vocab = new Map([['nescafe', 120], ['nestle', 80], ['απορρυπαντικο', 900], ['απορυπαντικο', 2], ['γαλα', 700]]);
  it('fixes a missing letter and a single-for-double consonant', () => {
    expect(correctWord('nescfe', vocab)).toBe('nescafe');
    expect(correctWord('απορρυπαντκο', vocab)).toBe('απορρυπαντικο');
  });
  it('leaves known and short words alone', () => {
    expect(correctWord('γαλα', vocab)).toBeNull();
    expect(correctWord('γλα', vocab)).toBeNull();
  });
  it('rewrites only the unknown word', () => {
    expect(correctQuery(parseQuery('nescfe 200 gr'), vocab)).toBe('nescafe 200 g');
    expect(correctQuery(parseQuery('γάλα'), vocab)).toBeNull();
  });
});

describe('round 2 (2026-12-03)', () => {
  it('«ντομάτες» ranks the «ντομάτα» products (plural ↔ singular)', () => {
    const t = { productName: 'Ντομάτα Ελληνική Α΄ το κιλό', category: 'Φρούτα & Λαχανικά', hotScore: 0 };
    expect(rankSearchResults('ντομάτες', [t])).toHaveLength(1);
  });
  it('«μπύρες» finds beer, never cereal bars (persona round 7)', () => {
    const beer = { productName: 'Βεργίνα Μπίρα Κουτί 330ml', category: 'Κάβα', hotScore: 0 };
    const beer2 = { productName: 'Carlsberg Μπύρα Φιάλη 500ml', category: 'Κάβα', hotScore: 0 };
    const bars = { productName: 'FITNESS Μπάρες Δημητριακών Σοκολάτα', category: 'Πρωινό & Ροφήματα', hotScore: 60 };
    const names = rankSearchResults('μπύρες', [bars, beer, beer2]).map((d) => d.productName);
    expect(names).toContain(beer.productName);
    expect(names).toContain(beer2.productName);
    expect(names).not.toContain(bars.productName);
  });
  it('round 7: «pampers 4» → Νο4 first; «Schär» is not «Σχάρα»; «σάλτσα για ζυμαρικά» is not pasta', () => {
    const no2 = { productName: 'PAMPERS Premium Care Πάνες Νο2 4-8kg 46τεμ', category: 'Βρεφικά Είδη', hotScore: 60 };
    const no4 = { productName: 'PAMPERS Premium Care Πάνες Νο4 9-14kg 52τεμ', category: 'Βρεφικά Είδη', hotScore: 0 };
    expect(rankSearchResults('pampers 4', [no2, no4])[0].productName).toBe(no4.productName);
    const cheese = { productName: 'Ταλαγάνι Χειροποίητο ΑΠΟΣΤΟΛΟΥ Σχάρας 250g', category: 'Τυριά & Αλλαντικά', hotScore: 0 };
    expect(rankSearchResults('Schär', [cheese])).toHaveLength(0);
    const sauce = { productName: 'Zanae Σάλτσα Ντομάτας Για Ζυμαρικά Χωρίς Γλουτένη', category: 'Είδη Παντοπωλείου', hotScore: 60 };
    const pasta = { productName: 'MISKO Ζυμαρικά Σπαγγέτι Χωρίς Γλουτένη 400g', category: 'Είδη Παντοπωλείου', hotScore: 0 };
    expect(rankSearchResults('ζυμαρικά χωρίς γλουτένη', [sauce, pasta])[0].productName).toBe(pasta.productName);
  });
  it('«νούμερο 5», «Νο5», «μέγεθος 5» are one size number, never a word', () => {
    for (const q of ['πάνες νούμερο 5', 'πάνες Νο5', 'πάνες no 5', 'πάνες Νο. 5', 'πάνες μέγεθος 5', 'μέγεθος 5 πάνες']) {
      const p = parseQuery(q);
      expect(p.words.map((w) => w.text), q).toEqual(['πανεσ']);
      expect(p.numbers, q).toEqual([{ value: '5', unit: null, size: true }]);
    }
    const no5 = { productName: 'Pampers Πάνες Premium Care (44τεμ) Νο5', category: 'Βρεφικά Είδη', hotScore: 0 };
    const named = { productName: 'Pampers πάνα Μέγεθος 5 (11kg-16kg) - 42 Πάνες', category: 'Βρεφικά Είδη', hotScore: 0 };
    const no1 = { productName: 'Pampers πάνα Μέγεθος 1 (2kg-5kg) - 72 Πάνες', category: 'Βρεφικά Είδη', hotScore: 60 };
    const r = rankSearchScored('πάνες νούμερο 5', [no1, no5, named]);
    expect(r).toHaveLength(3);
    expect(r[2].deal).toBe(no1);
    expect(r.filter((x) => isStrongMatch(x.score, r[0].score, x.plain))).toHaveLength(2);
  });
  it('«2 λίτρα γάλα»: «2ης Βρεφικής» and «2,3%» are not two litres', () => {
    const baby = { productName: 'ΝΟΥΝΟΥ Noulac Γάλα 2ης Βρεφικής Ηλικίας 400g', category: 'Βρεφικά Είδη', hotScore: 0 };
    const milk = { productName: 'Γάλα Αγελάδος Πλήρες 2lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 0 };
    const light = { productName: 'Γάλα Αγελάδος 2,3% Λιπαρά 1lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 0 };
    const plain = { productName: 'Γάλα Αγελάδος Πλήρες 1lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 0 };
    const r = rankSearchScored('2 λίτρα γάλα', [baby, light, plain, milk]);
    expect(r[0].deal).toBe(milk);
    expect(r.find((x) => x.deal === light)!.score).toBe(r.find((x) => x.deal === plain)!.score);
  });
  it('pet food sits below people food unless the search is about pets', () => {
    const cat = { productName: 'Sheba Fresh & Fine Κοτόπουλο σε σάλτσα 6x50g', category: 'Είδη Κατοικιδίων', hotScore: 50 };
    const meat = { productName: 'Κοτόπουλο Στήθος Φιλέτο 650g', category: 'Κρέας & Ψάρι', hotScore: 0 };
    expect(rankSearchResults('κοτόπουλο', [cat, meat])[0]).toBe(meat);
    expect(rankSearchResults('κοτόπουλο', [cat, meat])).toHaveLength(2);
  });
  it('a bonus nudges the shopper’s stores up among equals', () => {
    const a = { productName: 'Γάλα Φρέσκο 1lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 10, supermarket: 'lidl' };
    const b = { productName: 'Γάλα Φρέσκο 1lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', hotScore: 10, supermarket: 'ab' };
    expect(rankSearchResults('γάλα', [a, b], (d) => (d.supermarket === 'ab' ? 8 : 0))[0]).toBe(b);
  });
});

describe('Greeklish by sound (owner 2026-12-03: «dimitriaka» found nothing)', () => {
  const vocab = new Map<string, number>([
    ['δημητριακα', 50], ['καφεσ', 120], ['γαλα', 200], ['γιαουρτι', 80], ['ντοματεσ', 60],
    ['μπισκοτα', 70], ['αλμυρα', 40], ['quaker', 40], ['λευκο', 30], ['χαρτι', 90], ['υγειασ', 90],
  ]);

  it('reduces Greek and Latin spellings to one sound', () => {
    expect(greekSoundKey('δημητριακα')).toBe('dimitriaka');
    expect(latinSoundKeys('dimitriaka')).toContain('dimitriaka');
    expect(greekSoundKey('μπισκοτα')).toBe('biskota');
    expect(latinSoundKeys('mpiskota')).toContain('biskota');
  });

  it('finds the Greek word a Latin one sounds like', () => {
    expect(greekFromLatin('dimitriaka', vocab)).toBe('δημητριακα');
    expect(greekFromLatin('dhmhtriaka', vocab)).toBe('δημητριακα');
    expect(greekFromLatin('kafes', vocab)).toBe('καφεσ');
    expect(greekFromLatin('gala', vocab)).toBe('γαλα');
    expect(greekFromLatin('giaourti', vocab)).toBe('γιαουρτι');
    expect(greekFromLatin('yaourti', vocab)).toBe('γιαουρτι');
    expect(greekFromLatin('domates', vocab)).toBe('ντοματεσ');
    expect(greekFromLatin('lefko', vocab)).toBe('λευκο');
    expect(greekFromLatin('leuko', vocab)).toBe('λευκο');
  });

  it('one slip only in long words, and never a brand into a Greek word', () => {
    expect(greekFromLatin('dimitiaka', vocab)).toBe('δημητριακα');
    expect(greekFromLatin('almiron', vocab)).toBeNull();
    expect(correctWord('quaker', vocab)).toBeNull();
  });

  it('corrects the query word by word', () => {
    expect(correctQuery(parseQuery('quaker dimitriaka'), vocab)).toBe('quaker δημητριακα');
    expect(correctQuery(parseQuery('xartia ygeias'), vocab)).toBe('χαρτι υγειασ');
  });
});

describe('Latin brands written in Greek letters (persona round 4)', () => {
  const vocab = new Map([['nesquik', 40], ['pampers', 120], ['νερο', 300]]);
  it('finds the brand by sound', () => {
    expect(latinFromGreek('νεσκουικ', vocab)).toBe('nesquik');
    expect(latinFromGreek('παμπερς'.replace('ς', 'σ'), vocab)).toBe('pampers');
    expect(correctWord('νεσκουικ', vocab)).toBe('nesquik');
    expect(latinFromGreek('νερο', vocab)).toBeNull();
  });
});

describe('Greeklish gets the Greek endings (persona test r9)', () => {
  it('«makaronia» has the stem «μακαρόνια» has', () => {
    expect(parseQuery('makaronia').words[0].variants).toContain('μακαρον');
    expect(parseQuery('μακαρόνια').words[0].variants).toContain('μακαρον');
  });
  it('a foreign brand gets none', () => {
    expect(parseQuery('Schär').words[0].variants).toEqual(['schar']);
  });
});

describe('apostrophes (persona round 8: «kelloggs» found 1 offer, «Kellogg\'s» 17)', () => {
  it('a word without one gets the ways stores write it', () => {
    expect(apostropheForms('kelloggs')).toEqual(["kellogg's", 'kellogg\u2019s', 'kellogg\u0384s']);
    expect(apostropheForms('lays')).toContain("lay's");
    expect(apostropheForms('loreal')).toContain("l'oreal");
    expect(apostropheForms('lor')).toContain("l'or");
    expect(apostropheForms('γαλα')).toEqual([]);
    expect(apostropheForms('glass')).toEqual([]);
  });

  it('a typed apostrophe (any mark) also matches the others and none', () => {
    expect(apostropheForms('kellogg\u2019s')).toEqual(expect.arrayContaining(['kelloggs', "kellogg's", 'kellogg\u0384s']));
    expect(apostropheForms("l'oreal")).toContain('loreal');
  });

  it('every store\'s spelling is found, both ways round', () => {
    const rows = ["Kellogg's Coco Pops Δημητριακά 375g", 'KELLOGG\u2019S Frosties 375g', 'Kelloggs Krave Caramel Biscuit 410g']
      .map((productName) => ({ productName, category: 'Πρωινό & Ροφήματα' }));
    for (const q of ['kelloggs', "Kellogg's", 'kellogg\u2019s']) expect(rankSearchResults(q, rows)).toHaveLength(3);
    expect(rankSearchResults('loreal', [{ productName: "L'Oréal Paris Elvive Σαμπουάν 400ml", category: null }])).toHaveLength(1);
    expect(parseQuery('hellmanns μαγιονεζα').words[0].variants).toContain("hellmann's");
  });
});

describe('«αυγά 10άδα» (persona test r9, 2026-12-31)', () => {
  it('reads the pack as a number of pieces, like «10 τεμ»', () => {
    const [a, b] = [parseQuery('αυγά 10άδα'), parseQuery('αυγά 10 τεμ')];
    expect(a.words.map((w) => w.text)).toEqual(['αυγα']);
    expect(a.numbers).toEqual(b.numbers);
  });
  it('«αλεύρι που φουσκώνει» does not look for «που»', () => {
    expect(parseQuery('αλεύρι που φουσκώνει').words.map((w) => w.text)).toEqual(['αλευρι', 'φουσκωνει']);
  });
});
