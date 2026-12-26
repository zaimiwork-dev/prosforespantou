import { describe, expect, it } from 'vitest';
import { lidlAisle } from './lidl-aisle.mjs';

const p = (kind: string, path: string) => ({ keyfacts: { analyticsCategory: kind, wonCategoryPrimary: path } });
const NEED = 'Κόσμοι της ανάγκης/Τρόφιμα και τρόφιμα κοντά σε τρόφιμα/';

describe('lidlAisle', () => {
  it('writes the aisle without the levels that say nothing', () => {
    expect(lidlAisle(p('Food', `${NEED}Κατεψυγμένα τρόφιμα (Κατεψυγμένα τρόφιμα)/Πίτσα & Σνακ TK`))).toBe('Κατεψυγμένα τρόφιμα > Πίτσα & Σνακ TK');
    expect(lidlAisle(p('Food', 'Κόσμοι της ανάγκης/Κρασί, μπύρα και αποστάγματα/Κρασί/Λευκό κρασί'))).toBe('Κρασί, μπύρα και αποστάγματα > Κρασί > Λευκό κρασί');
    expect(lidlAisle(p('NonFood', 'Κόσμοι της ανάγκης/Κατάστημα DIY & κήπος/Εργαλεία χειρός'))).toBe('Κατάστημα DIY & κήπος > Εργαλεία χειρός');
  });

  it('says nothing when the two marks disagree', () => {
    // KINDER Pingui among the pet supplies, a pastry among the battery tools.
    expect(lidlAisle(p('Food', 'Κόσμοι της ανάγκης/Αθλητισμός & αναψυχή/Προμήθειες κατοικίδιων ζώων'))).toBeNull();
    expect(lidlAisle(p('Food', 'Κόσμοι της ανάγκης/Κατάστημα DIY & κήπος/Εργαλεία μπαταρίας'))).toBeNull();
    expect(lidlAisle(p('NonFood', `${NEED}Γλυκά & Σνακ/Μπισκότα & Γλυκά`))).toBeNull();
  });

  it('keeps plants out of the food', () => {
    expect(lidlAisle(p('P+F', `${NEED}Λουλούδια & φυτά/Λουλούδια & Φυτά`))).toBe('Λουλούδια & φυτά');
    expect(lidlAisle(p('NonFood', `${NEED}Λουλούδια & φυτά/Λουλούδια & Φυτά`))).toBe('Λουλούδια & φυτά');
    expect(lidlAisle(p('P+F', 'Κόσμοι της ανάγκης/Διαβίωση & επίπλωση/Κήπος & Μπαλκόνι'))).toBe('Λουλούδια & φυτά');
  });

  it('house and pets are sold with the food', () => {
    expect(lidlAisle(p('Food', `${NEED}Προϋπολογισμός/Χαρτί υγιεινής`))).toBe('Προϋπολογισμός > Χαρτί υγιεινής');
    expect(lidlAisle(p('Food', 'Κόσμοι της ανάγκης/Προϊόντα για κατοικίδια/Προϊόντα για γάτες/Τροφή για γάτες'))).toBe('Προϊόντα για κατοικίδια > Προϊόντα για γάτες > Τροφή για γάτες');
  });

  it('nothing given, nothing said', () => {
    expect(lidlAisle({})).toBeNull();
    expect(lidlAisle(undefined)).toBeNull();
  });
});
