import { describe, expect, it } from 'vitest';
import { asOnThePack, fromEnglish } from './everyday-words';
import { correctQuery, correctWord, giftAsked, parseQuery } from './search-query';
import { isStrongMatch, lacksAskedFreeFrom, normalizeSearchText, rankSearchScored, softened } from './search-rank';
import { asWritten, looserQuery, namedIn, widening } from './search-steps';

// The searches of persona test r10 (2027-01-01): Ιρίνα's, Φανή's, Νίκος' and Αλέξανδρος'.
const pack = (s: string) => asOnThePack(normalizeSearchText(s));
const words = (s: string) => parseQuery(s).words.map((w) => w.text);

describe('what people type → what the pack says', () => {
  it.each([
    ['χάπια πλυντηρίου πιάτων', 'ταμπλετεσ πλυντηριου πιατων'],
    ['χάπια για το πλυντήριο πιάτων', 'ταμπλετεσ πλυντηριου πιατων'],
    ['πάνες για ηλικιωμένους', 'πανεσ ακρατειασ'],
    ['χαρτί φούρνου', 'λαδοκολλα'],
    ['τυρί για τοστ', 'τυρι σε φετεσ'],
    ['τροφή γάτας', 'γατοτροφη'],
    ['φιστίκια χωρίς αλάτι', 'φιστικια αναλατο'],
    ['αναψυκτικό χωρίς ζάχαρη', 'αναψυκτικο zero'],
  ])('«%s» → «%s»', (said, means) => expect(pack(said)).toBe(means));

  it('leaves what is already the pack’s own word', () => {
    expect(pack('γάλα φρέσκο')).toBeNull();
    expect(pack('σαμπουάν')).toBeNull();
  });

  it('reads English only when it knows every word', () => {
    expect(fromEnglish('fresh milk')).toBe('γαλα φρεσκο');
    expect(fromEnglish('cat food')).toBe('γατοτροφη');
    expect(fromEnglish('milka')).toBeNull();
    expect(fromEnglish('corn flakes')).toBeNull();
  });
});

describe('parseQuery', () => {
  it('does not search the words that say nothing, unless they are all there is', () => {
    expect(words('φθηνό λάδι')).toEqual(['λαδι']);
    expect(words('κάτι για τα κουνούπια')).toEqual(['κουνουπια']);
    expect(words('φθηνό')).toEqual(['φθηνο']);
  });

  it('marks what a thing is for, and never lets go of who it is for', () => {
    expect(softened(parseQuery('κιμάς για μπιφτέκια'))).toBe('κιμασ');
    expect(parseQuery('τροφή για γάτες').words.at(-1)?.soft).toBe('who');
    expect(softened(parseQuery('τροφή για γάτες'))).toBeNull();
  });

  it('«1+1» asks for the gift, a product with it does not', () => {
    expect(giftAsked('1+1')).toBe('1+1');
    expect(parseQuery('προϊόντα 2 + 1 δώρο').raw).toBe('2+1');
    expect(giftAsked('καφεσ 1+1')).toBeNull();
  });
});

describe('ranking', () => {
  const deal = (productName: string, description: string | null = null, category = 'Άλλο') => ({ productName, description, category, hotScore: 0 });
  const strong = (q: string, d: ReturnType<typeof deal>) => {
    const r = rankSearchScored(q, [d])[0];
    return !!r && isStrongMatch(r.score, r.score, r.plain);
  };

  it('an offer with the gift in its text is a full match for «1+1», the «5+1» of a pack is none', () => {
    expect(strong('1+1', deal('Green Cola 1,5lt', '1+1 ΔΩΡΟ'))).toBe(true);
    expect(rankSearchScored('1+1', [deal('Μπύρα 6x330ml', '11+1')])).toEqual([]);
  });

  it('«χωρίς ζάχαρη» is a safety question: «χωρίς λακτόζη» is no answer', () => {
    const lacks = (name: string, q = 'γιαούρτι χωρίς ζάχαρη') => lacksAskedFreeFrom(q, normalizeSearchText(name));
    expect(lacks('ΟΛΥΜΠΟΣ Γιαούρτι Χωρίς Λακτόζη 2%')).toBe(true);
    expect(lacks('Γιαούρτι με 30% λιγότερη ζάχαρη')).toBe(true);
    expect(lacks('Επιδόρπιο Γιαουρτιού Χωρίς Λακτόζη με ζάχαρη καστανή')).toBe(true);
    expect(lacks('ΔΕΛΤΑ Vitaline Χωρίς Προσθήκη Ζάχαρης 3x180g')).toBe(false);
    expect(lacks('Μπισκότα Χωρίς Γλουτένη Χωρίς Ζάχαρη')).toBe(false);
    expect(lacks('Coca-Cola Zero 1,5lt', 'κόκα κόλα χωρίς ζάχαρη')).toBe(false);
    expect(lacks('Ελιές Χωρίς Κουκούτσι', 'ελιές χωρίς αλάτι')).toBe(true);
    expect(lacks('Φιστίκια Ανάλατα 150g', 'φιστίκια χωρίς αλάτι')).toBe(false);
    expect(lacks('Ζάχαρη Λευκή 1kg', 'ζάχαρη')).toBe(false);
  });

  it('frozen octopus is octopus, lemon ice cream is no lemon', () => {
    const rows = [deal('Αργώ Χταπόδι Μαρινάτο 90gr', null, 'Κρέας & Ψάρι'), deal('Pescanova Χταπόδι Πλοκάμι 600γρ.', null, 'Κατεψυγμένα')];
    const ranked = rankSearchScored('χταπόδι', rows);
    expect(ranked.every((r) => isStrongMatch(r.score, ranked[0].score, r.plain))).toBe(true);
    const lemons = rankSearchScored('λεμόνια', [deal('Λεμόνια Εγχώρια', null, 'Φρούτα & Λαχανικά'), deal('My Gusto Παγωτό Λεμόνι 500g', null, 'Κατεψυγμένα')]);
    expect(lemons.map((r) => isStrongMatch(r.score, lemons[0].score, r.plain))).toEqual([true, false]);
  });
});

describe('spelling', () => {
  const vocab = new Map([['γυροσ', 24], ['μαυρο', 119], ['ελαιολαδο', 300], ['κερι', 30], ['απορρυπαντικο', 900], ['γιαουρτι', 200]]);

  it('never turns a word the catalogue has into another one', () => {
    expect(correctWord('γαυροσ', vocab)).toBe('γυροσ');
    expect(correctWord('γαυροσ', vocab, false, new Set(['γαυροσ']))).toBeNull();
    expect(correctWord('γαυρο', vocab, false, new Set(['γαυρο']))).toBeNull();
  });

  it('still finds its other forms, and the right word behind a store’s own slip', () => {
    expect(correctWord('κερια', vocab, true, new Set(['κερια']))).toBe('κερι');
    expect(correctWord('απορυπαντικο', vocab, true, new Set(['απορυπαντικο']))).toBe('απορρυπαντικο');
  });

  it('hears a misspelling, and makes the little one big only when nothing is found', () => {
    expect(correctWord('ελεολαδο', vocab)).toBe('ελαιολαδο');
    expect(correctWord('γιαουρτακια', vocab, true)).toBe('γιαουρτι');
    expect(correctWord('γιαουρτακια', vocab, false)).toBeNull();
    expect(correctQuery(parseQuery('ελεολαδο 1 λίτρο'), vocab)).toBe('ελαιολαδο 1 l');
  });

  it('a word is known by whole words in at least three names, «γαύρο» as «γαύρος»', () => {
    const rows = ['γαυροσ 90g', 'αργω γαυροσ', 'γαυροσ μαρινατοσ', 'σκυλογαυρομαρκα'].map((name) => ({ name }));
    expect([...namedIn(['γαυρο', 'σκυλο'], rows)]).toEqual(['γαυρο']);
  });
});

describe('widening and looserQuery', () => {
  const names = ['κιμασ μοσχαρισιοσ 500g', 'σαρδελα σε λαδι 125g', 'nesquik παιδικα δημητριακα με σοκολατενια γευση', 'σοκολατα γαλακτοσ 90g', 'σοκολατα υγειασ 90g'];
  const rows = names.map((name) => ({ name }));
  const has = (r: { name: string }, vs: string[]) => vs.some((v) => r.name.includes(v));
  const search = (q: string) => widening(q, {
    run: async (_q, p) => rows.filter((r) => p.words.every((w) => has(r, w.variants))),
    idOf: (r) => r.name,
    asDeal: (r) => ({ productName: r.name }),
    vocabulary: async () => new Map<string, number>(),
    known: async () => new Set<string>(),
  });

  it('asks without what it is for when nothing says it', async () => {
    const { rows: found, queries } = await search('κιμάς για μπιφτέκια');
    expect(found.map((r) => r.name)).toEqual(['κιμασ μοσχαρισιοσ 500g']);
    expect(queries).toEqual(['κιμάς για μπιφτέκια', 'κιμασ']);
  });

  it('with no product that has all the words, picks the most telling ones', () => {
    expect(looserQuery('σαρδέλα κονσέρβα', rows, has, new Map())).toBe('σαρδελα');
    expect(asWritten('Σαρδέλα κονσέρβα', 'σαρδελα')).toBe('Σαρδέλα');
  });

  it('a children’s cereal is not «σοκολάτα για το παιδί»: one word fewer', () => {
    expect(looserQuery('σοκολάτα για το παιδί', rows, has, new Map(), true)).toBe('σοκολατα');
  });
});
