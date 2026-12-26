import { describe, expect, it } from 'vitest';
import { PER_KILO_NOTE } from '../../lib/offer-unit.ts';
import { realPrice, unitOf } from './galaxias-units.mjs';

const item = (sku: string, name: string, price: number, figure: number | null = null) => ({
  sku, name, cost_per_unit: figure, price_range: { minimum_price: { regular_price: { value: price } } },
});

describe('unitOf', () => {
  it('loose food under a scale code is priced by the kilo, whatever size its name states', () => {
    for (const p of [
      item('2101135000000', 'ΚΟΛΙΟΣ ΑΣΠΡΟ ΔΟΧΕΙΟ 15KG(ΠΡΟΕΛ.ΓΑΛ.Ε.Ε.)', 6.9),
      item('2106427000000', 'Πιπεριες Πρασινες Εγχωριες', 3.8),
      item('2106222000000', 'ΒΙΟΚΑΡΠΟΣ ΜΠΑΝΑΝΑ DOLE/CHIQUITA', 1.98),
      item('2101552000000', 'IFANTIS ΦΙΛΕΤΟ ΚΟΤΟΠΟΥΛΟΥ ΨΗΤΟ ΦΕΤΕΣ 160g', 15.9),
      item('2109001000000', 'AVRAMAR ΦΡΕΣΚΟ ΦΙΛΕΤΟ ΤΣΙΠΟΥΡΑΣ ~ 200γρ', 26.25),
      item('2101777000000', 'ALPILAND EMMENTAL ΑΥΣΤΡΙΑΣ BLOCK(ΓΑΛ.EE)', 11.4, 2380),
      item('2108001000000', '7 ΘΑΛΑΣΣΕΣ - Κοκκινόψαρο Α/Κ 3/5 δίχτυ (κιλό)', 8.5),
    ]) expect(unitOf(p), p.name).toBe(PER_KILO_NOTE);
  });

  it('says nothing about a piece, about what nobody can tell, or about a barcode of the maker', () => {
    for (const p of [
      item('2106001000000', 'Μαρουλια Εγχωρια Τεμ', 1.18),
      item('2106002000000', 'Πιπεριες Πολυχρωμες Εγχωριες Τυποπ.(3τεμ.)', 3.2),
      item('2103503000000', 'ΤΥΡΟΠΙΤΑ ΚΟΥΡΟΥ 160γρ', 1.15, 7.4193548387097),
      item('2103504000000', 'ΠΑΤΑΤΟΠΙΤΑ ΧΩΡΙΑΤΙΚΗ ΤΡΙΓΩΝΗ 200γρ', 1.49),
      item('2104001000000', 'ΓΛΥΚΑ ΜΕΡΙΔΕΣ', 2.58),
      item('2106003000000', 'Ανανάς Tropical Dole Gold Costa Rica', 1.5),
      item('2106004000000', 'Πορτοκαλια Εγχωρια Διχτυ', 0.98),
      item('5202378019164', 'Γαλαξιας Σαλατα Κηπουρου 250γρ', 0.96, 3.84),
      item('2101234567893', 'Κασέρι', 12),
    ]) expect(unitOf(p), p.name).toBeNull();
  });
});

describe('realPrice', () => {
  it('1,13 € on the scale is the shop without a price yet: 1 € and its VAT', () => {
    const ribEye = item('2107955000000', 'RIB-EYE ΒΟΕΙΟΥ BLACK ANGUS ΑΡΓΕΝΤΙΝΗΣ', 1.13);
    expect(realPrice(ribEye)).toBeNull();
    expect(unitOf(ribEye)).toBeNull();
    expect(realPrice(item('5202378019201', 'Γαλαξιας Ρωσικη Σαλατα 250γρ.', 1.13))).toBe(1.13);
    expect(realPrice(item('2106152000000', 'Καροτα Εγχωρια', 1.08))).toBe(1.08);
    expect(realPrice({ sku: '1', name: 'χωρίς τιμή' })).toBeNull();
  });
});
