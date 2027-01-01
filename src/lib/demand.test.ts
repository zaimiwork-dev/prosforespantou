import { describe, it, expect } from 'vitest';
import { demandOf, shelfKey, STAPLE_DEMAND } from './demand';
import { BROWSE_TREE } from './browse-tree';

const on = (path: string, name: string, month?: number) => {
  const [cat, sub, leaf] = path.split('/');
  return demandOf({ name, shelf: { cat, sub, leaf }, month });
};

describe('demandOf: the shelf decides, not a word in the name', () => {
  it('a body lotion is not milk and a micellar water is not water', () => {
    expect(on('care/body/moist', 'Nivea Γαλάκτωμα Σώματος 400ml')).toBeLessThan(3);
    expect(on('care/women', 'Garnier Νερό Micellaire 400ml')).toBeLessThan(3);
    expect(on('care/body/soap', 'Κρεμοσάπουνο Μέλι & Γάλα')).toBeLessThan(STAPLE_DEMAND);
  });
  it('the weekly basics are basics', () => {
    for (const [p, n] of [
      ['dairy/milk/uht', 'ΝΟΥΝΟΥ Family Γάλα 1,5lt'], ['meat/poultry', 'Κοτόπουλο φιλέτο'], ['fresh/veg', 'Καρότα'], ['fresh/fruit', 'Μήλα Starking'],
      ['cheese/white/feta', 'Φέτα ΠΟΠ 400g'], ['pasta/pasta', 'MISKO Σπαγγέτι Νο6'], ['cooking/oil', 'ΑΛΤΙΣ Ελαιόλαδο 1lt'], ['home/paper', 'SOFTEX Χαρτί Υγείας 8τεμ'],
      ['home/laundry/liquid', 'SKIP Υγρό'], ['drinks/coffee/greek', 'Λουμίδης Παπαγάλος 194g'], ['dairy/eggs', 'Αυγά Μεσαία 6άδα'], ['bakery/bread', 'Ψωμί Τοστ Σταρένιο'],
    ]) expect(on(p, n), n).toBeGreaterThanOrEqual(STAPLE_DEMAND);
  });
  it('tells apart what shares a shelf', () => {
    expect(on('cooking/oil', 'Κρέμα Βαλσάμικου με Ρόδι')).toBeLessThan(4);
    expect(on('home/paper', 'Χαρτοπετσέτες Πολυτελείας')).toBeLessThan(STAPLE_DEMAND);
    expect(on('fresh/fruit', 'Τροπικά Φρούτα σε Χυμό 400g')).toBeLessThan(STAPLE_DEMAND);
    expect(on('meat/meat', 'Ρολό Ελάφι με Κάστανο ~1,483 κιλ')).toBeLessThan(STAPLE_DEMAND);
    expect(on('drinks/coffee/filter', 'JACOBS Καφές Φίλτρου Καραμέλα 250g')).toBeLessThan(on('drinks/coffee/filter', 'JACOBS Καφές Φίλτρου 250g'));
    expect(on('pasta/pasta', 'MAGGI Noodles με γεύση Βοδινό')).toBeLessThan(4);
    expect(on('cheese/white/feta', 'Φέτα ΠΟΠ')).toBeGreaterThan(on('cheese/white/feta', 'Λευκό Αγελαδινό σε Άλμη'));
    expect(on('cheese/deli', 'Γαλοπούλα Βραστή σε Φέτες')).toBeGreaterThan(on('cheese/deli', 'Παστουρμάς Άοσμος'));
    expect(on('dairy/eggs', 'Ασπράδι Αυγού 500ml')).toBeLessThan(4);
    expect(demandOf({ name: 'Κατσαρόλα 24cm', category: 'Είδη Καθαρισμού & Σπιτιού' })).toBeLessThan(3);
  });
  it('nappies and pet food are big money in few homes', () => {
    expect(on('baby/nappies', 'PAMPERS Νο4')).toBeLessThan(STAPLE_DEMAND);
    expect(on('pets/cat', 'Whiskas')).toBeLessThan(STAPLE_DEMAND);
  });
  it('the odd version is for fewer homes than the plain one', () => {
    expect(on('pasta/pasta', 'Barilla Σπαγγέτι Χωρίς Γλουτένη')).toBeLessThan(on('pasta/pasta', 'Barilla Σπαγγέτι'));
  });
  it('knows the season', () => {
    expect(on('frozen/icecream', 'Παγωτό Βανίλια', 7)).toBeGreaterThan(on('frozen/icecream', 'Παγωτό Βανίλια', 1));
    expect(on('home/insects', 'AROXOL', 7)).toBeGreaterThan(on('home/insects', 'AROXOL', 1));
  });
  it('what the judges put higher or lower than we did (two blind rounds, 2027-01-01)', () => {
    expect(on('cooking/sauces', 'Κύκνος Ελαφρά Συμπυκνωμένος Χυμός Τομάτας 500gr')).toBe(9);
    expect(on('dairy/yogurt', 'ΚΡΙ ΚΡΙ Γιαούρτι Στραγγιστό 2% Λιπαρά 1 kgr')).toBe(10);
    expect(on('dairy/yogurt', 'Επιδόρπιο Γιαουρτιού Σπιτικό 5% 1kg')).toBe(9);
    expect(on('meat/poultry', 'ΠΙΝΔΟΣ Chicken Nuggets Κοτόπουλο 400gr')).toBeLessThan(STAPLE_DEMAND);
    expect(on('drinks/beer', 'MYTHOS Μπύρα 0,0% Vol. 6x330ml')).toBe(2);
    expect(on('drinks/beer', 'AMSTEL Μπύρα 5,0% 6x330ml')).toBe(5);
  });
  it('a feast that is over is over', () => {
    expect(on('snacks/chocolate', "Roshen Santa's Car Σετ Δώρου 328gr", 1)).toBe(0);
    expect(on('snacks/chocolate', "Roshen Santa's Car Σετ Δώρου 328gr", 12)).toBe(4);
    expect(on('bakery/bread', 'SANTA MARIA Τορτίγιες 320g', 1)).toBe(3);
    expect(demandOf({ name: 'Χριστουγεννιάτικα Λαμπάκια 180 Led', category: 'Άλλο', month: 1 })).toBe(0);
  });
  it('without a shelf the department stands in, never as a top basic', () => {
    expect(demandOf({ name: 'Κάτι', category: 'Κρέας & Ψάρι' })).toBe(7);
    expect(demandOf({ name: 'Κάτι', category: 'Άλλο' })).toBe(1);
    expect(demandOf({ name: 'Κάτι' })).toBe(2);
    expect(shelfKey({ cat: 'meat' })).toBeNull();
  });
  it('every shelf of the tree has its own number', () => {
    const missing: string[] = [];
    for (const cat of BROWSE_TREE) for (const sub of cat.subs ?? []) if (on(`${cat.id}/${sub.id}`, '#') === 2 && !KNOWN_TWOS.has(`${cat.id}/${sub.id}`)) missing.push(`${cat.id}/${sub.id}`);
    expect(missing).toEqual([]);
  });
});

// Shelves that really are a 2, so that a new shelf nobody weighed shows up above.
const KNOWN_TWOS = new Set(['bakery/bars', 'canned/meals', 'canned/mash', 'cooking/spices', 'cooking/baking', 'cooking/other', 'drinks/coffee', 'drinks/spirits', 'frozen/icecream', 'baby/nappies', 'baby/care', 'baby/food', 'snacks/candy']);
