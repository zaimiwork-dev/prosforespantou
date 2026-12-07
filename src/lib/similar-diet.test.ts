import { describe, expect, it } from 'vitest';
import { dietTier, isPlantDrink, wantsPlantDrinks } from './similar-diet';

const SRC = 'ΔΕΛΤΑ Γάλα Χωρίς Λακτόζη 1,5% 1lt';

describe('dietTier (owner 12-07: lactose-free, then plant milks, then regular)', () => {
  it('orders lactose-free milk, plant drinks, other lactose-free, regular', () => {
    expect(dietTier(SRC, 'ΝΟΥΝΟΥ Γάλα Χωρίς Λακτόζη 1lt')).toBe(0);
    expect(dietTier(SRC, 'Xωρίς λακτόζη ΟΛΥΜΠΟΣ Γάλα 1,5% 1lt')).toBe(0);
    expect(dietTier(SRC, 'ALPRO Ρόφημα Βρώμης 1lt')).toBe(1);
    expect(dietTier(SRC, 'Oatly Oat Drink Barista 1lt')).toBe(1);
    expect(dietTier(SRC, 'ΦΑΓΕ Γιαούρτι Χωρίς Λακτόζη 2% 3x200g')).toBe(2);
    expect(dietTier(SRC, 'ΔΕΛΤΑ Γάλα Φρέσκο Πλήρες 1lt')).toBe(3);
  });

  it('leaves other products alone', () => {
    expect(dietTier('ΔΕΛΤΑ Γάλα Φρέσκο Πλήρες 1lt', 'ΝΟΥΝΟΥ Γάλα Χωρίς Λακτόζη 1lt')).toBe(0);
    expect(dietTier('ΔΕΛΤΑ Γάλα Φρέσκο Πλήρες 1lt', 'ALPRO Ρόφημα Βρώμης 1lt')).toBe(0);
  });

  it('a lactose-free yogurt puts lactose-free first, no plant milks', () => {
    const y = 'ΦΑΓΕ Γιαούρτι Χωρίς Λακτόζη 2% 3x200g';
    expect(dietTier(y, 'ΔΕΛΤΑ Γάλα Χωρίς Λακτόζη 1lt')).toBe(0);
    expect(dietTier(y, 'ALPRO Ρόφημα Βρώμης 1lt')).toBe(3);
    expect(wantsPlantDrinks(y)).toBe(false);
    expect(wantsPlantDrinks(SRC)).toBe(true);
  });

  it('knows a plant drink from a chocolate with almonds', () => {
    expect(isPlantDrink('ALPRO Ρόφημα Αμυγδάλου Χωρίς ζάχαρη 1lt')).toBe(true);
    expect(isPlantDrink('ΙΟΝ Σοκολάτα Γάλακτος Αμυγδάλου 100g')).toBe(false);
    expect(isPlantDrink('ΓΑΛΑΚΤΟΚΟΜΙΚΑ')).toBe(false);
  });
});
