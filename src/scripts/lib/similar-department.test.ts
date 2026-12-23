import { describe, expect, it } from 'vitest';
import { decideDepartments, groupVotes, similarDepartments } from './similar-department.mjs';

// A small shop: what stands beside «κατεψυγμένα» and beside toothbrushes.
const shop = [
  ['COLGATE Οδοντόβουρτσα Παιδική', 'Προσωπική Φροντίδα'], ['ORAL B Ηλεκτρική Οδοντόβουρτσα Vitality', 'Προσωπική Φροντίδα'], ['ORAL B Οδοντόβουρτσα Kids', 'Προσωπική Φροντίδα'],
  ['ΜΠΑΡΜΠΑ ΣΤΑΘΗΣ Αρακάς Κατεψυγμένος', 'Κατεψυγμένα'], ['Frozen Yogurt Φράουλα', 'Κατεψυγμένα'], ['ΚΑΛΛΙΜΑΝΗΣ Γαρίδες Κατεψυγμένες', 'Κατεψυγμένα'],
  ['Χοιρινή Μπριζόλα Λαιμός', 'Κρέας & Ψάρι'], ['Χοιρινή Σπάλα', 'Κρέας & Ψάρι'], ['CARNILOVE Τροφή Σκύλου Χοιρινό', 'Κατοικίδια'],
].map(([name, department]) => ({ name, department }));
const similar = similarDepartments(shop);
const best = (votes: Map<string, number>) => [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];

describe('similarDepartments', () => {
  it('follows the neighbours, not one loud word', () => {
    expect(best(similar('ORAL B pro kids frozen ηλεκτρική οδοντόβουρτσα'))).toBe('Προσωπική Φροντίδα');
    expect(best(similar('Χοιρινή μπριζόλα χωρίς κόκαλο'))).toBe('Κρέας & Ψάρι');
  });
  it('says nothing about words nobody uses', () => {
    expect(similar('MONOPOLY Barbie').size).toBe(0);
  });
  it('knows another ending of a word, trusts a name of the same length more, a maker and a flavour less', () => {
    const at = similarDepartments([
      ['Κυδώνια', 'fruit'], ['Γλυκό Κουταλιού Κυδώνι σε Βάζο', 'spoon'], ['Σταφύλια', 'fruit'], ['ΜΠΕΛΑΣ Κεφαλοτύρι Σκληρό', 'yellow'], ['ΗΠΕΙΡΟΣ Φέτα', 'white'],
      ['ΙΟΝ Πραλίνα Φουντουκιού', 'spread'], ['Μελομακάρονα Παραδοσιακά', 'pastry'], ['Μελομακάρονα Γεμιστά', 'pastry'],
    ].map(([name, department]) => ({ name, department })));
    expect(best(at('Κυδώνια ελληνικά'))).toBe('fruit');
    expect(best(at('ΜΠΕΛΑΣ φέτα βαρελίσια', 'ΜΠΕΛΑΣ'))).toBe('white');
    expect(best(at('Πραλίνα με γεύση μελομακάρονο'))).toBe('spread');
  });
  it('looks only where it is told to', () => {
    expect(best(similar('Χοιρινό', null, new Set(['Κατοικίδια'])))).toBe('Κατοικίδια');
  });
});

describe('decideDepartments', () => {
  const offers = (...list: [string, string, string?, string[]?][]) => list.map(([name, page, known, only]) => ({ name, page, known: known ?? null, only: only ? new Set(only) : null }));
  const keywords = (name: string) => (/frozen/i.test(name) ? 'Κατεψυγμένα' : 'Άλλο');

  it('takes what the store says for its own item, and the neighbours before a keyword', () => {
    expect(decideDepartments(offers(['Κάτι', '1', 'Τυριά & Αλλαντικά'], ['ORAL B kids frozen ηλεκτρική οδοντόβουρτσα', '2']), similar, keywords)).toEqual(['Τυριά & Αλλαντικά', 'Προσωπική Φροντίδα']);
  });
  it('asks the rest of the page when the name says nothing', () => {
    expect(decideDepartments(offers(['MIO kit', '5'], ['Χοιρινή Σπάλα', '5', 'Κρέας & Ψάρι'], ['Χοιρινή Μπριζόλα', '5', 'Κρέας & Ψάρι']), similar, keywords)[0]).toBe('Κρέας & Ψάρι');
    expect(decideDepartments(offers(['MIO kit', '5']), similar, keywords)[0]).toBeNull();
  });
  it('listens to what the store itself keeps beside it', () => {
    const group = groupVotes([new Map([['Τυριά', 0.2]]), new Map([['Τυριά', 0.1], ['Κρέας & Ψάρι', 0.1]])]);
    expect([...group.values()].map((v) => Math.round(v * 100))).toEqual([75, 25]);
    expect(decideDepartments([{ name: 'MIO kit', page: '5', known: null, only: null, group }], similar, keywords)).toEqual(['Τυριά']);
  });
  it('keeps food of a counter out of the pet food', () => {
    expect(decideDepartments(offers(['Φρέσκο χοιρινό σκύλου', '3', undefined, ['Κρέας & Ψάρι']]), similar, keywords)[0]).not.toBe('Κατοικίδια');
  });
});
