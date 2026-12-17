import { describe, expect, it } from 'vitest';
import { linkDrifted, nameDrifted } from './link-drift';

const link = (nameA: string, nameB: string, model = 'openai/gpt-oss-120b low') => ({ model, nameA, nameB });

describe('nameDrifted', () => {
  it('a store rewording its name is not drift', () => {
    expect(nameDrifted('Hellmann’s Σάλτσα Barbeque με Μέλι, 250 ml', "Hellmann's Σάλτσα BBQ Με Μέλι 250ml")).toBe(false);
    expect(nameDrifted('Χ', null)).toBe(false);
  });
  it('another size or variant on the same code is', () => {
    expect(nameDrifted('Xenia Ελιές Πράσινες Σε Φέτες Σε Άλμη 355γρ.', 'Xenia Πράσινες Ελιές Φέτες 190gr')).toBe(true);
    expect(nameDrifted('Όλυμπος Φυσικός Χυμός Μήλο, Πορτοκάλι, Καρότο 250ml', 'Όλυμπος Φυσικός Χυμός Πορτοκάλι 250ml')).toBe(true);
  });
});

describe('linkDrifted (12-17 review cases)', () => {
  it('switches off a link whose code now names another product', () => {
    // Stored: orange juice = orange juice. The first code is now orange-apple-carrot.
    expect(linkDrifted(link('Όλυμπος Φυσικός Χυμός Πορτοκάλι 500ml.', 'ΟΛΥΜΠΟΣ ΦΥΣΙΚΟΣ ΧΥΜΟΣ ΠΟΡΤΟΚΑΛΙ 500ml PET'),
      'Όλυμπος Φυσικός Χυμός Πορτοκάλι Μήλο Καρότο 500ml', 'ΟΛΥΜΠΟΣ ΦΥΣΙΚΟΣ ΧΥΜΟΣ ΠΟΡΤΟΚΑΛΙ 500ml PET')).toBe(true);
  });
  it('keeps a link whose current names still match', () => {
    expect(linkDrifted(link('Κύκνος Τομάτα Ψιλοκομμένη 400γρ. 2τεμ', 'Κύκνος Τομάτες Ψιλοκομμένες 400gr'),
      'Κύκνος Τομάτα Ψιλοκομμένη 400γρ.', 'Κύκνος Τομάτες Ψιλοκομμένες 400gr')).toBe(false);
  });
  it('never touches owner, barcode or reviewed links', () => {
    for (const model of ['owner', 'barcode', 'claude-opus-5-5']) {
      expect(linkDrifted(link('Όλυμπος Φυσικός Χυμός Πορτοκάλι 500ml.', 'ΟΛΥΜΠΟΣ ΦΥΣΙΚΟΣ ΧΥΜΟΣ ΠΟΡΤΟΚΑΛΙ 500ml PET', model),
        'Όλυμπος Φυσικός Χυμός Πορτοκάλι Μήλο Καρότο 500ml', 'ΟΛΥΜΠΟΣ ΦΥΣΙΚΟΣ ΧΥΜΟΣ ΠΟΡΤΟΚΑΛΙ 500ml PET')).toBe(false);
    }
  });
  it('no drift, no change — even when the names never looked alike', () => {
    expect(linkDrifted(link('Fairy Max Power 450ml', 'Fairy MaxPower Υγρό Απορρυπαντικό Πιάτων 450ml.'),
      'Fairy Max Power 450ml', 'Fairy MaxPower Υγρό Απορρυπαντικό Πιάτων 450ml.')).toBe(false);
  });
});
