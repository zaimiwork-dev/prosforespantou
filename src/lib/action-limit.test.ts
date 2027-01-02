import { beforeEach, expect, it, vi } from 'vitest';

const from = vi.hoisted(() => ({ ip: '' }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': from.ip }) }));

import { tooManyCalls } from './action-limit';

const calls = async (n: number, ...of: Parameters<typeof tooManyCalls>) => {
  let refused = 0;
  for (let i = 0; i < n; i++) if (await tooManyCalls(...of)) refused++;
  return refused;
};

beforeEach(() => { from.ip = '1.1.1.1'; });

it('refuses one address past its minute, and nobody else', async () => {
  expect(await calls(120, 'shelves')).toBe(0);
  expect(await calls(5, 'shelves')).toBe(5);
  // Another list, and another shopper, are not touched.
  expect(await calls(1, 'catalog')).toBe(0);
  from.ip = '2.2.2.2, 10.0.0.1';
  expect(await calls(1, 'shelves')).toBe(0);
});

it('counts the parts of one product page apart', async () => {
  expect(await calls(240, 'offer', ':prices')).toBe(0);
  expect(await calls(1, 'offer', ':prices')).toBe(1);
  expect(await calls(1, 'offer', ':similar')).toBe(0);
});
