import { describe, expect, it } from 'vitest';
import { decideDepartments, similarDepartments } from './similar-department.mjs';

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
  it('keeps food of a counter out of the pet food', () => {
    expect(decideDepartments(offers(['Φρέσκο χοιρινό σκύλου', '3', undefined, ['Κρέας & Ψάρι']]), similar, keywords)[0]).not.toBe('Κατοικίδια');
  });
});
