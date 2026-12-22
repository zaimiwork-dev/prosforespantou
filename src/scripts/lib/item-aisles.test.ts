import { describe, expect, it, vi } from 'vitest';
import { aisleText, recordItemAisles } from './item-aisles.mjs';
import { aisleOf } from './galaxias-api.mjs';
import { aisleSlug, departmentOf } from './marketin-api.mjs';

describe('aisleText', () => {
  it('writes department and aisle one way', () => {
    expect(aisleText({ aisle: 'Πρωινά > Δημητριακά' })).toBe('Πρωινά > Δημητριακά');
    expect(aisleText({ category: 'Μανάβικο/Έτοιμες  Σαλάτες' })).toBe('Μανάβικο > Έτοιμες Σαλάτες');
    expect(aisleText({ category: 'allantika/loykanika' })).toBe('allantika > loykanika');
    expect(aisleText({ aisle: 'Κρέμα / Λοσιόν' })).toBe('Κρέμα / Λοσιόν'); // two words of one aisle
    expect(aisleText({ aisle: null, category: 'kava' })).toBe('kava');
    expect(aisleText({ category: ' ' })).toBeNull();
    expect(aisleText({})).toBeNull();
  });
});

describe('the stores', () => {
  it('Γαλαξίας: the categories under the root, department first', () => {
    expect(aisleOf({ categories: [{ level: 3, name: 'Δημητριακά ' }, { level: 1, name: 'Root' }, { level: 2, name: 'Τρόφιμα' }] })).toBe('Τρόφιμα > Δημητριακά');
    expect(aisleOf({})).toBeNull();
  });

  it('Market In: the first part of the address', () => {
    const url = 'https://www.market-in.gr/el-gr/trofima-dhmhtriaka-dhmhtriaka-mpares/x';
    expect(aisleSlug(url)).toBe('trofima-dhmhtriaka-dhmhtriaka-mpares');
    expect(departmentOf(url)).toBe('Τρόφιμα');
    expect(aisleSlug(null)).toBeNull();
  });
});

describe('recordItemAisles', () => {
  const db = (ok: boolean) => ({ $queryRawUnsafe: vi.fn(async () => [{ ok }]), $executeRawUnsafe: vi.fn(async (..._args: unknown[]) => 1) });

  it('writes nothing until the column is there', async () => {
    const prisma = db(false);
    expect(await recordItemAisles(prisma, 'x', [{ chainItemcode: '1', aisle: 'A' }])).toEqual({ items: 1, updated: 0 });
    expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('writes one store\'s items and leaves out those without an aisle', async () => {
    const prisma = db(true);
    await recordItemAisles(prisma, 'x', [{ chainItemcode: 1, aisle: 'A' }, { chainItemcode: '2' }, { chainItemcode: '3', category: 'B/C' }]);
    const [, codes, texts, store] = prisma.$executeRawUnsafe.mock.calls[0];
    expect([codes, texts, store]).toEqual([['1', '3'], ['A', 'B > C'], 'x']);
  });
});
