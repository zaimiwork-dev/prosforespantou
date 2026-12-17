import { describe, expect, it } from 'vitest';
import { linkGraph, linkedItems, loadLinksFor } from './item-links';

const row = (chainA: string, codeA: string | null, chainB: string, codeB: string | null, verdict = 'same') =>
  ({ chainA, codeA, chainB, codeB, verdict });

describe('linkGraph', () => {
  it('links both ways, from «same» rows with both codes only', () => {
    const g = linkGraph([
      row('ab', '1', 'masoutis', '9'),
      row('ab', '1', 'sklavenitis', '5', 'unsure'),
      row('ab', '2', 'mymarket', null),
    ]);
    expect(linkedItems(g, { chain: 'ab', code: '1' })).toEqual([{ chain: 'masoutis', code: '9' }]);
    expect(linkedItems(g, { chain: 'masoutis', code: '9' })).toEqual([{ chain: 'ab', code: '1' }]);
    expect(linkedItems(g, { chain: 'ab', code: '2' })).toEqual([]);
  });

  it('links form groups: A~B and B~C make A~C (owner 2026-12-03)', () => {
    const g = linkGraph([row('ab', '1', 'masoutis', '9'), row('masoutis', '9', 'lidl', '7')]);
    expect(linkedItems(g, { chain: 'ab', code: '1' })).toEqual(expect.arrayContaining([{ chain: 'masoutis', code: '9' }, { chain: 'lidl', code: '7' }]));
    expect(linkedItems(g, { chain: 'lidl', code: '7' })).toHaveLength(2);
  });

  it('an oversized group (chained variants) falls back to direct links', () => {
    const rows = Array.from({ length: 20 }, (_, i) => row('ab', String(i), 'masoutis', String(i + 1)));
    const g = linkGraph(rows);
    expect(linkedItems(g, { chain: 'ab', code: '0' })).toEqual([{ chain: 'masoutis', code: '1' }]);
  });

  it('ignores a row inside one chain and an item without a code', () => {
    const g = linkGraph([row('ab', '1', 'ab', '2')]);
    expect(linkedItems(g, { chain: 'ab', code: '1' })).toEqual([]);
    expect(linkedItems(g, { chain: 'ab', code: null })).toEqual([]);
  });
});

describe('loadLinksFor', () => {
  it('asks only for «same» rows touching the given items, and nothing without codes', async () => {
    const calls: unknown[] = [];
    // First call: ab#1's links; then the group is walked outward from masoutis#9.
    const prisma = { comparisonVerdict: { findMany: async (args: unknown) => { calls.push(args); return calls.length === 1 ? [row('ab', '1', 'masoutis', '9')] : [row('masoutis', '9', 'lidl', '7')]; } } };
    const g = await loadLinksFor(prisma, [{ chain: 'ab', code: '1' }]);
    expect(linkedItems(g, { chain: 'ab', code: '1' })).toEqual(expect.arrayContaining([{ chain: 'masoutis', code: '9' }, { chain: 'lidl', code: '7' }]));
    expect(JSON.stringify(calls[0])).toContain('"verdict":"same"');
    const before = calls.length;
    await loadLinksFor(prisma, [{ chain: 'ab', code: null }]);
    expect(calls).toHaveLength(before);
  });
});

describe('a cut-off walk', () => {
  it('keeps direct links only when the walk stopped before the group ended (L\'OR 12-17)', () => {
    // a~b~c~d: walked from a, but d was never asked about (open) — the group may go on.
    const rows = [row('ab', 'a', 'masoutis', 'b'), row('masoutis', 'b', 'mymarket', 'c'), row('mymarket', 'c', 'bazaar', 'd')];
    const g = linkGraph(rows, new Set(['bazaar#d']));
    expect(linkedItems(g, { chain: 'ab', code: 'a' })).toEqual([{ chain: 'masoutis', code: 'b' }]);
    // The same rows, fully walked, form one group.
    expect(linkedItems(linkGraph(rows), { chain: 'ab', code: 'a' })).toHaveLength(3);
  });

  it('loadLinksFor marks the items it did not reach as open', async () => {
    // A chain of 40 links: the walk stops at its size cap, so only direct links remain.
    const chain = Array.from({ length: 40 }, (_, i) => row(i % 2 ? 'ab' : 'masoutis', String(i), i % 2 ? 'masoutis' : 'ab', String(i + 1)));
    const prisma = { comparisonVerdict: { findMany: async (args: any) => {
      const asked = new Set(args.where.OR.map((o: any) => `${o.chainA ?? o.chainB}#${o.codeA ?? o.codeB}`));
      return chain.filter((r) => asked.has(`${r.chainA}#${r.codeA}`) || asked.has(`${r.chainB}#${r.codeB}`));
    } } };
    const g = await loadLinksFor(prisma, [{ chain: 'masoutis', code: '0' }]);
    expect(linkedItems(g, { chain: 'masoutis', code: '0' })).toEqual([{ chain: 'ab', code: '1' }]);
  });
});
