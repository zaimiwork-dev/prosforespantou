import { describe, it, expect } from 'vitest';
import { packCount, samePack, statedPieces } from './packaging';

describe('packCount', () => {
  it('reads multibuy bundles', () => {
    expect(packCount('Coca Cola 330ml. 5+1Δώρο')).toBe(6);
    expect(packCount('ΓΙΩΤΗΣ ΚΡΕΜΑ ΚΑΡΑΜΕΛΕ 4Χ100ΓΡ.')).toBe(4); // Greek Χ (Γαλαξίας)
    expect(packCount('ΜΠΥΡΑ ΝΥΜΦΗ ΚΟΥΤΙ LAGER 6*330ML')).toBe(6);
    expect(packCount('Nutri Valley 6x250ml')).toBe(6);
  });

  it('single units default to 1', () => {
    expect(packCount('ΒΕΡΓΙΝΑ ΜΠΥΡΑ ΚΟΥΤΙ 330ML')).toBe(1);
    expect(packCount(null)).toBe(1);
  });

  it('does not read sun factors or glued codes as multibuys', () => {
    // "SPF50+ 40ml" used to parse as a 50+40=90 multibuy and break samePack
    // for identical sunscreens (2026-06-12 mapping audit).
    expect(packCount('Nivea Sun Face Mat Look Cream SPF50+ 40ml')).toBe(1);
    expect(packCount('Carroten Αντηλιακή Κρέμα Sensicare SPF50+ 50ml.')).toBe(1);
  });
});

describe('samePack', () => {
  it('same sunscreen with and without the SPF plus agrees', () => {
    expect(samePack('NIVEA SUN UV FACE LUMINOUS 630 SPF50+ 40ML', 'Nivea Sun Face Luminous 630 SPF50 40ml')).toBe(true);
  });

  it('multipack vs single still disagrees', () => {
    expect(samePack('Μακεδονικός Χαλβάς Με Σοκολάτα 16x40gr', 'Μακεδονικός Χαλβάς Με Σοκολάτα 40γρ.')).toBe(false);
  });
});

// Stated piece counts (2026-09-16). Fairy Platinum 19τεμ and 30τεμ shared one
// Product record and rendered as each other's price rival at 8.99€ vs 17.98€.
describe('statedPieces', () => {
  it('reads a plain count', () => {
    expect(statedPieces('Fairy Platinum Κάψουλες Πλυντηρίου Πιάτων 30τεμ.')).toBe(30);
    expect(statedPieces('Χαρτί Υγείας Cotton 12 ρολά')).toBe(12);
    expect(statedPieces('Snack Σκύλων Schmackos Multi Mix 20 Τεμάχια')).toBe(20);
  });

  it('multiplies a multipack written in pieces', () => {
    expect(statedPieces('Septona Μωρομάντηλα 4x12τεμ')).toBe(48);
    expect(statedPieces('Babycare Μωρομάντηλα 3x100τεμ.')).toBe(300);
  });

  it('says nothing when the name states nothing', () => {
    expect(statedPieces('Fairy Υγρό Πιάτων 900ml')).toBeNull();
    expect(statedPieces('ΝΩΜΑ Αυγά φρέσκα Μ')).toBeNull();
    expect(statedPieces(null)).toBeNull();
  });

  it('ignores a count glued to a word', () => {
    expect(statedPieces('Κρέμα SPF50 Αντηλιακό')).toBeNull();
  });

  // 2026-11-22: the AI comparison check found Ariel Pods «21 κάψουλες» shown
  // as the same item as «40 Μεζ.» — dose words were not read at all.
  it('reads doses, capsules and tablets as pieces, in either script', () => {
    expect(statedPieces('ARIEL Pods Big One Απορρυπαντικό Alpine 21 κάψουλες')).toBe(21);
    expect(statedPieces('Ariel Big One Κάψουλες Alpine 40 Μεζ.')).toBe(40);
    expect(statedPieces('Ariel Υγρό Απορρυπαντικό Alpine 60Mεζ')).toBe(60);
    expect(statedPieces('Ariel Υγρό Απορρυπαντικό Alpine 80mez. 3,6lt.')).toBe(80);
    expect(statedPieces('OMO Σκόνη Τροπικά Λουλούδια 65 πλύσεις')).toBe(65);
    expect(statedPieces('Finish Quantum 60 tabs')).toBe(60);
    expect(statedPieces('Softex Silk Χαρτί Υγείας 3 φύλλων 8άρι 0,760kg')).toBe(8);
  });

  it('adds a bonus written as N+M doses', () => {
    expect(statedPieces('Skip Υγρό 60+20 μεζ.')).toBe(80);
  });

  it('does not read a word that only starts like a unit', () => {
    expect(statedPieces('Μεζεδάκια 2 μεζεδάκια')).toBeNull();
    expect(statedPieces('Παιχνίδι 3 αριθμοί')).toBeNull();
  });
});

describe('samePack with dose counts', () => {
  it('keeps the same dose count apart from how it is written', () => {
    expect(samePack('ARIEL Pods Big One Alpine 21 κάψουλες', 'Ariel Big One Κάψουλες Alpine 21Mεζ')).toBe(true);
    expect(samePack('OMO Σκόνη 65 πλύσεις', 'Omo Σκόνη 65μεζ 3,64kg')).toBe(true);
    expect(samePack('Softex Silk 8τεμ 760g', 'Softex Silk 8άρι 0,760kg')).toBe(true);
  });

  it('refuses a different dose count', () => {
    expect(samePack('ARIEL Pods Big One Alpine 21 κάψουλες', 'Ariel Big One Κάψουλες Alpine 40 Μεζ.')).toBe(false);
    expect(samePack('Ariel Υγρό Alpine 60Mεζ', 'Ariel Υγρό Alpine 80mez. 3,6lt.')).toBe(false);
  });
});

describe('samePack with stated pieces', () => {
  it('separates two pack sizes of the same product', () => {
    expect(samePack('Fairy Platinum Κάψουλες 19τεμ.', 'Fairy Platinum Κάψουλες 30τεμ.')).toBe(false);
    expect(samePack('Schmackos Multi Mix 5 Τεμάχια', 'Schmackos Multi Mix 20 Τεμάχια')).toBe(false);
  });

  it('still compares when only one chain prints the count', () => {
    expect(samePack('Fairy Platinum Κάψουλες 30τεμ.', 'FAIRY Platinum Κάψουλες Πλυντηρίου Πιάτων')).toBe(true);
  });

  // packCount reads «4x12» as a 4-unit multipack, so these two spellings of
  // 48 wipes never met. statedPieces multiplies them out and they do now.
  it('matches two spellings of the same 48 pieces', () => {
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 48τεμ')).toBe(true);
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 4x12τεμ Value')).toBe(true);
    expect(samePack('Μωρομάντηλα 4x12τεμ', 'Μωρομάντηλα 3x12τεμ')).toBe(false);
  });

  it('keeps the multibuy rule', () => {
    expect(samePack('Μπίρα Κουτί 330ml (9+3 Δώρο)', 'Μπίρα Κουτί 330ml')).toBe(false);
  });
});

// Both directions found by a CI resolver run on 2026-09-16, where a stated
// piece count is better evidence than the pack multiplier.
describe('samePack — a stated count beats the multiplier', () => {
  it('matches «6τεμ» with «6*330ML»', () => {
    expect(samePack('Fanta Exotic Zero 330ml 6τεμ', 'FANTA EXOTIC ZERO KOYTI 6*330ML')).toBe(true);
  });

  it('is not fooled by a printed dimension', () => {
    expect(samePack(
      'Septona Dry Plus Υποσέντονα 90Χ60cm 15τεμ',
      'SEPTONA Υποσέντονα Dry Plus Regular 90x60cm 15 Τεμάχια',
    )).toBe(true);
    expect(samePack(
      'Sanitas Σακούλες Απορριμμάτων 70x95cm 8τεμ',
      'Sanitas Σακούλες Απορριμμάτων Γίγας 8τεμ.',
    )).toBe(true);
  });

  it('still refuses two different stated counts', () => {
    expect(samePack('Fairy Platinum Κάψουλες 19τεμ.', 'Fairy Platinum Κάψουλες 30τεμ.')).toBe(false);
  });
});
