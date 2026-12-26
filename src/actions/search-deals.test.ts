import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(), captureException: vi.fn() }));
vi.mock('@/actions/get-suggest-index', () => ({ getSuggestIndex: async () => ({ terms: [] }) }));
const ip = vi.hoisted(() => ({ now: '' }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': ip.now }) }));
const asked = vi.hoisted(() => [] as unknown[][]);
vi.mock('@/lib/prisma', () => ({ default: { $queryRaw: async (_sql: unknown, ...values: unknown[]) => { asked.push(values); return []; } } }));

import { searchDeals } from './search-deals';

const patterns = () => (JSON.stringify(asked).match(/"%[^"]*%"/g) ?? []).length;
let visitor = 0;
beforeEach(() => { asked.length = 0; ip.now = `10.0.0.${++visitor}`; });

it('a pasted page of text asks the database no more than a long search does', async () => {
  await searchDeals(Array.from({ length: 1000 }, (_, i) => `λεξη${'αβγδεζηθικ'[i % 10]}${'κλμνξοπρστ'[Math.floor(i / 10) % 10]}`).join(' '));
  expect(asked.length).toBeGreaterThan(0);
  expect(patterns()).toBeGreaterThan(0);
  expect(patterns()).toBeLessThan(300);
});

it('what is not text finds nothing', async () => {
  expect(await searchDeals({ length: 5 } as never)).toEqual([]);
  expect(await searchDeals(null as never)).toEqual([]);
  expect(asked).toHaveLength(0);
});

it('stops one visitor after 120 searches a minute, not the next one', async () => {
  for (let i = 0; i < 125; i++) await searchDeals('γάλα');
  expect(asked).toHaveLength(120);
  ip.now = '10.0.1.1';
  await searchDeals('γάλα');
  expect(asked).toHaveLength(121);
});
