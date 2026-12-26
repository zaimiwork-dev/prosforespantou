// The department (lib/categories) of an offer, for the lists that speak of
// departments: the home rows, «Για σένα», similar offers, the old filters and
// their counts. The shelf of its product decides (lib/browse-tree, corrected
// every night by the stores' own aisles, lib/shelf-aisles); the label the offer
// came with speaks only when the product has no shelf. On 2026-12-22 1,193 of
// 18,229 offers had a label of another department («Goody Κανέλα» in cooking).
const SHELF_DEPARTMENTS: Record<string, { dept: string; subs?: Record<string, string> }> = {
  fresh: { dept: 'Φρούτα & Λαχανικά' },
  meat: { dept: 'Κρέας & Ψάρι' },
  dairy: { dept: 'Γαλακτοκομικά & Είδη Ψυγείου' },
  cheese: { dept: 'Τυριά & Αλλαντικά', subs: { dips: 'Σαλάτες & Αλοιφές' } },
  canned: { dept: 'Κονσέρβες' },
  bakery: { dept: 'Αρτοποιία', subs: { spreads: 'Πρωινό & Ροφήματα', cereal: 'Πρωινό & Ροφήματα', bars: 'Πρωινό & Ροφήματα' } },
  frozen: { dept: 'Κατεψυγμένα' },
  pasta: { dept: 'Είδη Παντοπωλείου' },
  cooking: { dept: 'Είδη Παντοπωλείου' },
  snacks: { dept: 'Σνακ & Γλυκά' },
  drinks: { dept: 'Κάβα', subs: { coffee: 'Πρωινό & Ροφήματα', tea: 'Πρωινό & Ροφήματα' } },
  care: { dept: 'Προσωπική Φροντίδα' },
  baby: { dept: 'Βρεφικά Είδη' },
  home: { dept: 'Είδη Καθαρισμού & Σπιτιού' },
  pets: { dept: 'Είδη Κατοικιδίων' },
};

/** The department of a shelf; `label` (the offer's own) for a product without one. */
export function departmentOf<L extends string | null | undefined>(cat: string | null | undefined, sub: string | null | undefined, label: L): string | L {
  const d = cat ? SHELF_DEPARTMENTS[cat] : undefined;
  return d ? (d.subs?.[sub ?? ''] ?? d.dept) : label;
}

type Where = Record<string, unknown>;

/** A Prisma `Discount` filter narrowed to the offers `departmentOf` puts in these departments. */
export function inDepartments(where: Where, departments: string[]): Where {
  const shelves: Where[] = [];
  for (const [cat, { dept, subs = {} }] of Object.entries(SHELF_DEPARTMENTS)) {
    const others = Object.keys(subs);
    const mine = others.filter((s) => departments.includes(subs[s]));
    if (!departments.includes(dept)) {
      if (mine.length) shelves.push({ browseCat: cat, browseSub: { in: mine } });
    } else if (mine.length === others.length) shelves.push({ browseCat: cat });
    else shelves.push({ browseCat: cat, browseSub: { notIn: others.filter((s) => !mine.includes(s)) } });
  }
  const and = where.AND == null ? [] : Array.isArray(where.AND) ? where.AND : [where.AND];
  return {
    ...where,
    AND: [...and, {
      OR: [
        ...shelves.map((s) => ({ product: { is: s } })),
        { category: { in: departments }, OR: [{ productId: null }, { product: { is: { browseCat: null } } }] },
      ],
    }],
  };
}
