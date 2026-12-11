import { describe, expect, it } from 'vitest';
import { BROWSE_TREE, browsePlace, isBrowsePath, browseLabels } from './browse-tree';

const at = (name: string, dept: string | null) => {
  const p = browsePlace(name, dept);
  return p ? [p.cat, p.sub, p.leaf].filter(Boolean).join('/') : null;
};

describe('browsePlace', () => {
  it('puts fresh produce in fruit or vegetables, not flavoured goods', () => {
    expect(at('Μήλα Στάρκιν Πύργων Κοζάνης Α΄ Ποιότητα', 'Φρούτα & Λαχανικά')).toBe('fresh/fruit');
    expect(at('Πράσα Ελληνικά Α΄ Ποιότητα', 'Άλλο')).toBe('fresh/veg');
    expect(at('Αχλάδια Κρυστάλλια Ζαγοράς Τιμή Κιλού', 'Φρούτα & Λαχανικά')).toBe('fresh/fruit');
    expect(at('OKF Ανθρακούχο Νερό Γεύση Φράουλα 350ml.', 'Φρούτα & Λαχανικά')).toBe('drinks/water');
    expect(at('Ανατολή Πιπέρι Μαύρο Ολόκληρο Μύλος 45γρ.', 'Φρούτα & Λαχανικά')).toBe('cooking/spices');
  });

  it('decides by the words before «με»', () => {
    expect(at('Τορτελίνι με Τυρί 250g', 'Τυριά & Αλλαντικά')).toBe('pasta/pasta');
    expect(at('Χρυσή Ζύμη Σπιτικά Τρίγωνα Με Τυρί 700γρ', 'Τυριά & Αλλαντικά')).toBe('frozen/pies');
  });

  it('does not read the «Γαλαξίας» store brand as milk', () => {
    expect(at('ΓΑΛΑΞΙΑΣ ΧΑΡΤΙ ΚΟΥΖΙΝΑΣ ΛΕΥΚΟ 766ΓΡ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('home/paper');
    expect(at('Φάρμα Κουκάκη Φρέσκο Γάλα 3,9% Λιπαρά 1lt.', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('dairy/milk');
  });

  it('moves a wrong department to the right group', () => {
    expect(at('CELLAR ΚΡΑΣΙ ΜΟΣΧΟΦΙΛΕΡΟ 750ML', 'Τυριά & Αλλαντικά')).toBe('drinks/wine');
    expect(at('ΠΕΚΟΡΙΝΟ ΑΜΦΙΛΟΧΙΑΣ ΤΟ ΚΙΛΟ ΠΡ. ΓΑΛΑ ΕΛΛΑΔΑ', 'Γαλακτοκομικά & Είδη Ψυγείου')).toBe('cheese/yellow');
  });

  it('puts coffee under drinks with a third level', () => {
    expect(at('Nescafe Classic Στιγμιαίος Καφές 200g', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/instant');
    expect(at('Λουμίδης Παπαγάλος Ελληνικός Καφές 194g', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/greek');
    expect(at('Lavazza Κάψουλες Espresso 10τεμ', 'Πρωινό & Ροφήματα')).toBe('drinks/coffee/espresso');
  });

  it('splits hair and body care to the third level', () => {
    expect(at('Pantene Σαμπουάν Repair 400ml', 'Προσωπική Φροντίδα')).toBe('care/hair/shampoo');
    expect(at('Garnier Nutrisse Βαφή Μαλλιών 6.0', 'Προσωπική Φροντίδα')).toBe('care/hair/colour');
    expect(at('Rexona Αποσμητικό Spray 150ml', 'Προσωπική Φροντίδα')).toBe('care/body/deo');
  });

  it('keeps non-grocery store items and unknowns out', () => {
    expect(at('Parkside Επαναφορτιζόμενο κρουστικό δραπανοκατσάβιδο 20V', 'Άλλο')).toBeNull();
    expect(at('Artisti Italiani Maris Πετσέτα Σώματος Μέντα 70x140cm.', 'Άλλο')).toBeNull();
    expect(at('Hellmann\'s Μαγιονέζα 650ml.', 'Άλλο')).toBe('cooking/sauces');
    expect(at('', 'Κάβα')).toBeNull();
  });
});

describe('tree', () => {
  it('has unique ids and a catch-all only at the end of a list', () => {
    const groups = new Set<string>();
    for (const g of BROWSE_TREE) {
      expect(groups.has(g.id)).toBe(false);
      groups.add(g.id);
      const subs = new Set(g.subs.map((s) => s.id));
      expect(subs.size).toBe(g.subs.length);
      if (g.fallback) expect(subs.has(g.fallback)).toBe(true);
      for (const s of g.subs) {
        if (!s.leaves) continue;
        s.leaves.slice(0, -1).forEach((l) => expect(l.terms.length).toBeGreaterThan(0));
      }
    }
  });

  it('validates paths and gives labels', () => {
    expect(isBrowsePath('drinks', 'coffee', 'greek')).toBe(true);
    expect(isBrowsePath('drinks', 'nope')).toBe(false);
    expect(isBrowsePath('drinks', null, 'greek')).toBe(false);
    expect(browseLabels('drinks', 'coffee', 'greek')).toEqual({ cat: 'Ποτά', sub: 'Καφές', leaf: 'Ελληνικός' });
  });
});

describe('fillings', () => {
  it('never makes a filled product fruit', () => {
    expect(at('7Days Γλυκό Strudel με Γέμιση Μήλο & Κανέλα 85 g', 'Σνακ & Γλυκά')).not.toBe('fresh/fruit');
  });
});

describe('drinks', () => {
  it('keeps tea, iced tea and cocoa desserts apart', () => {
    expect(at('Τσάι Βουνού Μακεδονίας 10x1.5g', 'Πρωινό & Ροφήματα')).toBe('drinks/tea');
    expect(at('Lipton Κρύο Τσάι Ροδάκινο 330ml', 'Κάβα')).toBe('drinks/soft');
    expect(at('ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Πασατέμπος Ψημένος Ανάλατοι 80γρ', 'Σνακ & Γλυκά')).toBe('snacks/salty');
    expect(at('My Gusto Χαλβάς Κακάο 400g', 'Σνακ & Γλυκά')).toBe('snacks/candy');
  });
});
