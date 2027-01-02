import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ask: vi.fn(), tell: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { $queryRaw: h.ask } }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: h.tell }));

import { FORM_MAILS_A_DAY, formMailRoom } from './form-mail';

beforeEach(() => vi.resetAllMocks());

it('no row back means no email left', async () => {
  h.ask.mockResolvedValueOnce([{ total: 1 }]).mockResolvedValueOnce([]);
  expect([await formMailRoom('a@b.gr'), await formMailRoom('a@b.gr')]).toEqual([true, false]);
});

it('keeps no email address, only a mark of it', async () => {
  h.ask.mockResolvedValue([{ total: 1 }]);
  await formMailRoom('a@b.gr');
  await formMailRoom('a@b.gr');
  await formMailRoom('c@d.gr');
  const sent = h.ask.mock.calls.map(([, ...values]) => JSON.stringify(values));
  expect(sent.join()).not.toMatch(/b\.gr|d\.gr/);
  expect(sent[1]).toBe(sent[0]);
  expect(sent[2]).not.toBe(sent[0]);
});

it('tells us once when the day is used up', async () => {
  h.ask.mockResolvedValue([{ total: FORM_MAILS_A_DAY }]);
  await formMailRoom('a@b.gr');
  await formMailRoom('c@d.gr');
  expect(h.tell).toHaveBeenCalledTimes(1);
});
