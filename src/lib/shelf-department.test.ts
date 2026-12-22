import { describe, expect, it } from 'vitest';
import { DEPARTMENTS } from './categories';
import { BROWSE_TREE } from './browse-tree';
import { departmentOf, inDepartments } from './shelf-department';

const shelves = BROWSE_TREE.flatMap((g) => g.subs.map((s) => ({ browseCat: g.id, browseSub: s.id })));

// The filter as the database reads it.
type Is = { browseCat: string; browseSub?: { in?: string[]; notIn?: string[] } };
function matches(where: Record<string, unknown>, shelf: { browseCat: string; browseSub: string }): boolean {
  const [{ OR }] = (where.AND as { OR: { product?: { is: Is } }[] }[]).slice(-1);
  return OR.some(({ product }) => product != null && product.is.browseCat === shelf.browseCat
    && (product.is.browseSub?.in?.includes(shelf.browseSub) ?? true) && !product.is.browseSub?.notIn?.includes(shelf.browseSub));
}

describe('departmentOf', () => {
  it('goes by the shelf, not by the label the offer came with', () => {
    expect(departmentOf('bakery', 'cereal', 'Φρούτα & Λαχανικά')).toBe('Πρωινό & Ροφήματα');
    expect(departmentOf('drinks', 'coffee', 'Κάβα')).toBe('Πρωινό & Ροφήματα');
    expect(departmentOf('drinks', 'wine', 'Άλλο')).toBe('Κάβα');
    expect(departmentOf('cheese', 'dips', 'Κονσέρβες')).toBe('Σαλάτες & Αλοιφές');
  });

  it('keeps the label of a product without a shelf', () => {
    expect(departmentOf(null, null, 'Κάβα')).toBe('Κάβα');
  });

  it('knows a department for every shelf', () => {
    for (const s of shelves) expect(DEPARTMENTS as readonly string[]).toContain(departmentOf(s.browseCat, s.browseSub, '?'));
  });
});

describe('inDepartments', () => {
  it('lists exactly the shelves departmentOf puts there', () => {
    for (const depts of [...DEPARTMENTS.map((d) => [d as string]), ['Κάβα', 'Πρωινό & Ροφήματα'], ['Αρτοποιία', 'Σαλάτες & Αλοιφές']]) {
      const where = inDepartments({}, depts);
      for (const s of shelves) expect(matches(where, s), `${depts} ${s.browseCat}/${s.browseSub}`).toBe(depts.includes(departmentOf(s.browseCat, s.browseSub, '?')));
    }
  });

  it('keeps the filter it was given', () => {
    const where = inDepartments({ isActive: true, AND: [{ a: 1 }] }, ['Κάβα']);
    expect(where.isActive).toBe(true);
    expect((where.AND as unknown[])[0]).toEqual({ a: 1 });
    expect(where.AND).toHaveLength(2);
  });
});
