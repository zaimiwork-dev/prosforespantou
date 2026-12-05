import { describe, expect, it } from 'vitest';
import { dietLabels } from './diet';

describe('dietLabels', () => {
  it('reads lactose-free, gluten-free and organic from the full name', () => {
    expect(dietLabels('ΔΕΛΤΑ Γάλα Υψηλής Παστερίωσης Χωρίς Λακτόζη 1,5% 1lt')).toEqual(['Χωρίς λακτόζη']);
    expect(dietLabels('Barilla Σπαγγέτι No.5 Χωρίς Γλουτένη 400gr')).toEqual(['Χωρίς γλουτένη']);
    expect(dietLabels('Λατζιμάς Βιολογικό Εξαιρετικό Παρθένο Ελαιόλαδο 750ml')).toEqual(['Βιολογικό']);
    expect(dietLabels('Alpro Ρόφημα Βρώμης Bio 1lt')).toEqual(['Βιολογικό']);
    expect(dietLabels('ΔΕΛΤΑ Γάλα Πλήρες 1lt')).toEqual([]);
    expect(dietLabels('Biscuits Bioten')).toEqual(['Βιολογικό']); // known: «bio…» brand words count
  });
});
