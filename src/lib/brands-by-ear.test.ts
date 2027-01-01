import { describe, expect, it } from 'vitest';
import { brandByEar, brandsStarting } from './brands-by-ear';
import { correctWord, parseQuery } from './search-query';
import { expandSearch, isStrongMatch, normalizeSearchText, rankSearchScored } from './search-rank';
import { buildSuggestIndex, suggest } from './suggest';

const heard = (w: string) => brandByEar(normalizeSearchText(w));

describe('a foreign brand as Greeks write it', () => {
  it('is found by its sound, whatever the letters', () => {
    expect(['κολγκέιτ', 'κολγκέητ', 'Κολγκεϊτ', 'αζάξ', 'ζιλέτ', 'ζιλλέτ', 'νταβ', 'χάινς', 'όλγουεϊς', 'μπέιμπιλίνο', 'έργουικ'].map(heard))
      .toEqual(['colgate', 'colgate', 'colgate', 'ajax', 'gillette', 'gillette', 'dove', 'heinz', 'always', 'babylino', 'airwick']);
  });
  it('and no other word is one', () => {
    for (const w of ['γάλα', 'φέτα', 'καφές', 'λεμόνι', 'χυμός', 'τυρί', 'μέλι', 'ρύζι', 'φακές', 'κρέμα', 'σκόνη', 'μπύρα', 'κιμάς', 'ντάκος', 'σιφόν', 'colgate', 'ab']) expect(heard(w), w).toBeNull();
  });
  it('is searched beside what was typed', () => {
    expect(expandSearch('κολγκέιτ').slice(0, 2)).toEqual(['κολγκειτ', 'colgate']);
    expect(parseQuery('οδοντόκρεμα κολγκέιτ').words[1].variants).toContain('colgate');
    const rows = [{ productName: 'Colgate Total Οδοντόκρεμα 75ml', hotScore: 1 }, { productName: 'Aim Οδοντόκρεμα 75ml', hotScore: 9 }];
    const ranked = rankSearchScored(['κολγκέιτ'], rows);
    expect(ranked[0].deal.productName).toContain('Colgate');
    expect(isStrongMatch(ranked[0].score, ranked[0].score, ranked[0].plain)).toBe(true);
  });
  it('is never «corrected» into another word', () => {
    expect(correctWord('λεισ', new Map([['λαισ', 40]]))).toBeNull();
    expect(correctWord('λεισ', new Map([['λαισ', 40], ['lays', 9]]))).toBe('lays');
  });
  it('is suggested from its fourth letter', () => {
    expect(brandsStarting('κολγ')).toEqual(['colgate']);
    expect(brandsStarting('κολγκ')).toEqual(['colgate']);
    expect(brandsStarting('κολ')).toEqual([]);
    const index = buildSuggestIndex(Array.from({ length: 12 }, (_, i) => ({ productName: `COLGATE Total Οδοντόκρεμα ${i}`, category: 'Προσωπική Φροντίδα' })), {}, []);
    expect(suggest(index, 'κολγκ').terms.map((t) => normalizeSearchText(t.text)).some((t) => t.includes('colgate'))).toBe(true);
  });
});

describe('what people call things at home (persona test r11, Δέσποινα)', () => {
  const first = (query: string, names: string[]) => rankSearchScored([query], names.map((productName) => ({ productName, hotScore: 30 })))[0]?.deal.productName;
  it('a juice is drunk, a tomato juice only when asked', () => {
    const names = ['KYKNOS Χυμός Ντομάτας Ελαφρά Συμπυκνωμένος 500g', 'Delmonte Κομπόστα Ανανάς Σε Φυσικό Χυμό 565gr', 'AMITA Φυσικός Χυμός Πορτοκάλι 1lt'];
    for (const q of ['χυμός', 'χυμό', 'χυμο']) expect(first(q, names), q).toBe(names[2]);
    expect(first('χυμός ντομάτας', names)).toBe(names[0]);
  });
  it('«γλυκό» is not sweetcorn nor a shower gel', () => {
    expect(first('γλυκό', ['XENIA Καλαμπόκι Γλυκό 170g', 'KARAVAKI Αφρόλουτρο Γλυκό Μανταρίνι', 'Γλυκό Κουταλιού Κυδώνι 450g'])).toBe('Γλυκό Κουταλιού Κυδώνι 450g');
  });
  it('the grandmother’s words bring the thing', () => {
    for (const [said, name] of [['πελτές', 'ΚΥΚΝΟΣ Τοματοπολτός 200gr'], ['γιουφκάδες', 'STELLA Χυλοπίτες 500g'], ['κοκκινογούλια', 'Παντζάρια στον Ατμό 500g'], ['σπορέλαιο', 'SANOLA Ηλιέλαιο 1lt'], ['πιτυρίδα', 'ULTREX Σαμπουάν Αντιπιτυριδικό 360ml']])
      expect(first(said, [name]), said).toBe(name);
  });
});
