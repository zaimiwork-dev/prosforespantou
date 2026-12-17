import { describe, expect, it } from 'vitest';
import { freeFromConflict, soldBothWays } from './free-from';

describe('freeFromConflict', () => {
  it('lactose-free milk / yoghurt vs the ordinary one is a different product', () => {
    expect(freeFromConflict('ΟΛΥΜΠΟΣ Μεγαλώνω Γάλα Χωρίς λακτόζη 1lt', 'ΟΛΥΜΠΟΣ Μεγαλώνω Γάλα 1lt')).toBe(true);
    expect(freeFromConflict('ΦΑΓΕ Total Γιαούρτι 2% 1kg', 'ΦΑΓΕ Total Γιαούρτι 2% Χωρίς λακτόζη 1kg')).toBe(true);
    expect(freeFromConflict('Barilla Πέννε Χωρίς Γλουτένη 400g', 'Barilla Πέννε 500g')).toBe(true);
  });
  it('a claim on a food free of it anyway is not (data check 12-17)', () => {
    expect(freeFromConflict('NESTLE Crunch White Σοκολάτα Λευκή Χωρίς γλουτένη', 'CRUNCH ΛΕΥΚΗ 100g')).toBe(false);
    expect(freeFromConflict('Όλυμπος Φυτικό Επιδόρπιο Καρπός Αμύγδαλο Χωρίς λακτόζη', 'ΟΛΥΜΠΟΣ Καρπός Αμύγδαλο Επιδόρπιο')).toBe(false);
    expect(freeFromConflict('BRAVA Μαγιονέζα Χωρίς γλουτένη 350ml', 'BRAVA Μαγιονέζα 350ml')).toBe(false);
  });
  it('«Freelact» is lactose-free; both free-from is no conflict', () => {
    expect(freeFromConflict('Όλυμπος Γιαούρτι Στραγγιστό 2% χωρίς Λακτόζη 2x170gr', 'ΟΛΥΜΠΟΣ Γιαούρτι Στραγγιστό 2% Freelact 2x170g')).toBe(false);
  });
  it('soldBothWays: milk yes, milk chocolate and plant drinks no', () => {
    expect(soldBothWays('ΝΟΥΝΟΥ Γάλα 1lt')).toBe(true);
    expect(soldBothWays('ΙΟΝ Σοκολάτα Γάλακτος 100g')).toBe(false);
    expect(soldBothWays('Alpro Ρόφημα Αμυγδάλου 1lt')).toBe(false);
  });
});
