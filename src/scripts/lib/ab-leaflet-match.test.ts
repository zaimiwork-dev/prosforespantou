import { describe, expect, it } from 'vitest';
import { findItem, indexItems, looseWeight, plainName } from './ab-leaflet-match.mjs';

// Names and prices of ab.gr and of ΑΒ's leaflet 14/12–02/01.
const index = indexItems([
  ['ΟΛΥΜΠΟΣ Βούτυρο Αγελάδος Ανάλατο 250g', 4.5],
  ['LURPAK Βούτυρο Ανάλατο 500g', 6.05],
  ['LURPAK Βούτυρο Ανάλατο 250g', 3.05],
  ['ΝΟΥΝΟΥ Αγελαδινό Γάλα Υψηλής Θερμικής Επεξεργασίας Ελαφρύ 1,5lt', 2.35],
  ['ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Πλήρες 6x400g', 5.99],
  ['ΝΟΥΝΟΥ Γάλα Συμπυκνωμένο Χαμηλά Λιπαρά 6x400g', 5.99],
  ['KOLESTON Βαφή Μαλλιών 7/77 Αρμονικό Καστανό 1 Τεμάχιο', 5.67],
  ['KOLESTON Βαφή Μαλλιών 7/7 Σοκολατί 1 Τεμάχιο', 5.67],
  ['AJAX Καθαριστικό Πατώματος Γιορτή Λουλουδιών Αγριολούλουδα 1lt', 1.99],
  ['AJAX Καθαριστικό Πατώματος Γιορτή Λουλουδιών Άνθη Πασχαλιάς 1lt', 1.99],
  ['RIO MARE Τόνος Al Naturale 2 X 112gr', 5.59],
  ['ΜΠΑΡΜΠΑ ΣΤΑΘΗΣ Πατάτες Κατεψυγμένες Φούρνου Στρογγυλές 1kg', 3.4],
  ['ΑΒ ΕΠΙΛΟΓΗ Χοιρινή Σπάλα Άνευ Οστού Ολλανδίας ~1 κιλ', 3.65],
  ['ΑΒ ΕΠΙΛΟΓΗ Ρολό Χοιρινό Μπούτι με Δέρμα Εισαγωγής ~2,35 κιλ', 25.73],
  ['ΦΑΓΕ Κρέμα Γάλακτος Light 330ml', 1.77],
  ['ΦΑΓΕ Κρέμα Γάλακτος 330ml', 1.77],
].map(([name, price]) => ({ name: name as string, prices: [price as number] })));

const ask = (lines: string[], price: number, more: Record<string, unknown> = {}) =>
  findItem({ lines, per: 'one', price, one: price, oldPrice: null, ...more }, index);

describe('findItem: price, size and words have to agree', () => {
  it('finds the same pack, whatever the alphabet and the order of the words', () => {
    expect(ask(['NOYNOY', 'Family γάλα', 'ελαφρύ 1,5lt'], 2.35).item?.name).toMatch(/^ΝΟΥΝΟΥ Αγελαδινό/);
    expect(ask(['LURPAK', 'βούτυρο', '500g'], 6.05).item?.name).toBe('LURPAK Βούτυρο Ανάλατο 500g');
    expect(ask(['KOLESTON', 'βαφή μαλλιών', 'No7/77'], 5.67).item?.name).toMatch(/7\/77/);
  });

  it('takes the price the leaflet strikes out as proof too', () => {
    expect(ask(['ΟΛΥΜΠΟΣ', 'βούτυρο αγελάδος', '250g'], 2.25, { oldPrice: 4.5 })).toMatchObject({ proof: 'old', item: { name: 'ΟΛΥΜΠΟΣ Βούτυρο Αγελάδος Ανάλατο 250g' } });
    expect(ask(['ΟΛΥΜΠΟΣ', 'βούτυρο αγελάδος', '250g'], 2.25).item).toBeNull();
  });

  it('is another item when the size or the price is another', () => {
    expect(ask(['LURPAK', 'βούτυρο', '250g'], 6.05).item).toBeNull();
    expect(ask(['LURPAK', 'βούτυρο', '500g'], 6.15).item).toBeNull();
  });

  it('has no answer when several items fit equally well', () => {
    expect(ask(['AJAX', 'καθαριστικό', 'πατώματος γιορτή', 'λουλουδιών 1lt'], 1.99)).toMatchObject({ item: null, why: '2 items of ab.gr fit' });
    expect(ask(['NOYNOY', 'γάλα συμπυκνωμένο', '6x400g'], 5.99).item).toBeNull();
  });

  it('has no answer when each side says something the other does not', () => {
    expect(ask(['RIO MARE', 'τόνος σε νερό', '2x112g'], 5.59).item).toBeNull();
    expect(ask(['ΜΠΑΡΜΠΑ ΣΤΑΘΗΣ', 'πατάτες baby 1kg'], 3.4).item).toBeNull();
  });

  it('takes the plain one when the leaflet names no kind, the light one when it does', () => {
    expect(ask(['ΦΑΓΕ', 'κρέμα γάλακτος', '330ml'], 1.77).item?.name).toBe('ΦΑΓΕ Κρέμα Γάλακτος 330ml');
    expect(ask(['ΦΑΓΕ', 'κρέμα γάλακτος', 'light 330ml'], 1.77).item?.name).toBe('ΦΑΓΕ Κρέμα Γάλακτος Light 330ml');
  });

  it('compares food by the kilo with the price per kilo of ab.gr\'s pack', () => {
    expect(ask(['Φρέσκια', 'ΧΟΙΡΙΝΗ ΣΠΑΛΑ', 'χωρίς κόκαλο', 'Ολλανδίας'], 3.65, { per: 'kilo' }).item?.name).toMatch(/Χοιρινή Σπάλα/);
    expect(ask(['Φρέσκο', 'ΧΟΙΡΙΝΟ ΜΠΟΥΤΙ ΡΟΛΟ', 'με δέρμα Ολλανδίας'], 9.25, { per: 'kilo', oldPrice: 10.95 }).item?.name).toMatch(/Μπούτι με Δέρμα/);
    expect(ask(['Φρέσκος', 'ΚΟΚΟΡΑΣ', 'Ελληνικός'], 3.65, { per: 'kilo' }).item).toBeNull();
  });
});

describe('names', () => {
  it('knows what a loose pack weighs', () => {
    expect(looseWeight('Αγριογούρουνο Μαριναρισμένο Ελλάδος ~800 γρ')).toBe(0.8);
    expect(looseWeight('Ρολό Χοιρινό ~2,35 κιλ')).toBe(2.35);
    expect(looseWeight('Φέτα 400g')).toBeNull();
  });

  it('folds a printed name so that small differences do not make a new offer', () => {
    expect(plainName('Φρέσκο  ΧΟΙΡΙΝΌ, μπούτι')).toBe(plainName('φρέσκο χοιρινο μπουτι'));
  });
});
