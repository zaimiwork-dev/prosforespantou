import { describe, expect, it } from 'vitest';
import { joinsTwoMakers } from './link-drift';
import { makersMeet } from './makers-meet';

describe('two names of one maker', () => {
  it('two makers of the same thing', () => {
    for (const [a, b] of [
      ['Κλιάφα Αναψυκτικό Πορτοκαλάδα Χωρίς Ανθρακικό 6x330ml', 'Βίκος Πορτοκαλάδα Χωρις Ανθρακικό 6x330ml'],
      ['ΙΟΛΗ Νερό Φυσικό Μεταλλικό 12x500ml', 'ΠΗΓΕΣ ΚΩΣΤΗΛΑΤΑΣ Φυσικό Μεταλλικό Νερό 12x500ml'],
      ['LINDT Excellence Σοκολάτα Υγείας με 70% Κακάο 100g', 'Παυλίδης Σοκολάτα Υγείας 70% Κακάο 100G'],
      ['Μύλος Αφοί Κεραμάρη Αλεύρι Για Όλες Τις Χρήσεις 3kg.', 'ΚΟΥΛΑ Αλεύρι για Όλες τις Χρήσεις 3kg'],
    ]) expect(makersMeet(a, b), a).toBe(false);
  });
  it('one maker, however each store writes it', () => {
    for (const [a, b] of [
      ['EVERY DAY Σερβιετάκια Normal All Cotton 30 Τεμάχια', 'Everyday All Cotton Σερβιετάκια Normal 30τεμ'],
      ['NOYNOY Kid Παιδικό Συμπυκνωμένο Ρόφημα Γάλακτος 400γρ.', 'ΝΟΥΝΟΥ Kid Ρόφημα Γάλακτος Συμπυκνωμένο 400g'],
      ['ΗΒΗ Πορτοκαλάδα με Ανθρακικό 1,5lt', 'HBH Αναψυκτικό Πορτοκαλάδα 1.5lt'],
      ['PR.GUSTO ΣΑΛΤΣΑ PESTO GENOVESE 190ΓΡ.', 'Primo Gusto Σάλτσα Pesto Genovese 190gr'],
      ['JOHNSON BABY Baby Oil 300ml', "Johnson's Baby Oil 300ml"],
      ['COROΛA αραβοσιτέλαιο 5lt', 'Corola Αραβοσιτέλαιο 5lt.'],
      ['ΚΡΙ ΚΡΙ Γιαούρτι Στραγγιστό 5% 1kg', 'ΚΡΙΚΡΙ Γιαούρτι Στραγγιστό 5% 1κιλό'],
      ['ΒΛΑΧΑ Τραχανάς Ξινός 500g', 'Τραχανάς Ξινός Βλάχα 500 gr'],
      ["HENDRICK'S Τζιν 700ml", "Τζιν Hendrick's 700ml"],
      ['ΧΑΛΒΑΤΖΗΣ Αγρόκηπος Καλαμπόκι 400 γρ', 'ΑΓΡΟΚΗΠΟΣ ΧΑΛΒΑΤΖΗ Καλαμπόκι 400g'],
      ['Nescafé Classic 200g', 'NESCAFE Classic 200γρ'],
    ]) expect(makersMeet(a, b), a).toBe(true);
  });
  it('without a name there is nothing to say', () => expect(makersMeet(null, 'Βίκος Νερό 1lt')).toBe(true));
  it('only a link of the AI judge is taken back for it', () => {
    const link = { model: 'openai/gpt-oss-120b low', nameA: 'Κλιάφα Πορτοκαλάδα 6x330ml', nameB: 'Βίκος Πορτοκαλάδα 6x330ml' };
    expect(joinsTwoMakers(link, null, null)).toBe(true);
    expect(joinsTwoMakers({ ...link, model: 'owner' }, null, null)).toBe(false);
    expect(joinsTwoMakers({ ...link, model: 'claude-opus-5-6' }, null, null)).toBe(false);
    // The store wrote the maker when it was judged, and its brand today.
    const baby = { model: link.model, nameA: 'NESTLE Έτοιμο Γεύμα Λαχανικά 190g', nameB: 'Nestle Βρεφικό Γεύμα Λαχανικά 190γρ.' };
    expect(joinsTwoMakers(baby, 'GERBER Βρεφικό Γεύμα Λαχανικά 190g', null)).toBe(false);
  });
});
