import { describe, it, expect } from 'vitest';
import { properWords } from './proper-words';

describe('properWords: the letters of a name, never what is sold', () => {
  it('words in capitals are written the way the other stores write them', () => {
    expect(properWords('ΠΑΠΑΔΟΠΟΥΛΟΥ Ψωμί Τοστ Σταρένιο')).toBe('Παπαδοπούλου Ψωμί Τοστ Σταρένιο');
    expect(properWords('ΓΚΡΕΚΑ ΨΙΛΟΚΟΜΜΕΝΑ ΤΟΜΑΤΑΚΙΑ')).toBe('Γκρέκα Ψιλοκομμένα Τοματάκια');
    expect(properWords('ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Τυρί Φέτα')).toBe('Μικρές Φάρμες του Βουνού Τυρί Φέτα');
    expect(properWords('ΑΒ ΚΟΝΤΑ ΣΤΗΝ ΕΛΛΗΝΙΚΗ ΓΗ Τραχανάς')).toBe('ΑΒ Κοντά στην Ελληνική Γη Τραχανάς');
    expect(properWords('NOYNOY Γάλα Family')).toBe('Νουνού Γάλα Family');
  });
  it('a missing accent is put back', () => {
    expect(properWords('Dixan Φρεσκάδα Ωκεανου 32μεζ.')).toBe('Dixan Φρεσκάδα Ωκεανού 32μεζ.');
  });
  it('cut words and units come down with the rest', () => {
    expect(properWords('PRESIDENT ΒΟΥΤΥΡΟ 60% ΛΙΠ. SOFT ΑΝΑΛ. ΣΚΑΦ. 200ΓΡ')).toBe('PRESIDENT Βούτυρο 60% Λιπ. SOFT Αναλ. Σκαφ. 200γρ');
    expect(properWords('ΓΚΡΕΚΑ ΣΥΜΠΥΚΝ.ΧΥΜΟΣ ΤΟΜΑΤΑΣ 500ΓΡ.')).toBe('Γκρέκα Συμπυκν.Χυμός Τομάτας 500γρ.');
  });
  it('leaves alone what is right, unknown, or an abbreviation', () => {
    for (const n of ['Φέτα ΠΟΠ Δωδώνη 400g', 'Ξινόμαυρο Π.Γ.Ε. Φλώρινα 750ml', 'FAIRY Max Power 450ml', 'L’OREAL ΟΡΟΣ 30ml', 'ΙΟΝ Παιχνιδο-Αυγό 20gr', 'ΑΒ Χαρτί Κουζίνας', 'Καφές με γάλα', '']) expect(properWords(n)).toBe(n);
  });
  it('twice is the same as once', () => {
    for (const n of ['ΚΑΡΑΜΟΛΕΓΚΟΣ ΨΙΧΑ ΣΤΑΡΕΝΙΟ ΤΟΣΤ 480ΓΡ.', 'ΧΡΥΣΗ ΖΥΜΗ Πίτσα']) expect(properWords(properWords(n))).toBe(properWords(n));
  });
});
