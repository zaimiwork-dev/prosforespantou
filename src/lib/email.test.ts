import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('resend', () => ({ Resend: class { emails = { send: h.send }; } }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }));

import { sendConfirmationEmail, sendWatchAlertEmail, sendWatchConfirmEmail } from './email';

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 'test');
  h.send.mockReset().mockResolvedValue({ data: { id: '1' }, error: null });
});

describe('sendConfirmationEmail', () => {
  it('asks Resend for one email a day per address, however often a stranger types it', async () => {
    for (let i = 0; i < 3; i++) await sendConfirmationEmail('a@b.gr', 'token-a', 'unsub-a');
    await sendConfirmationEmail('c@d.gr', 'token-c', 'unsub-c');
    await sendConfirmationEmail('a@b.gr', 'token-a', 'unsub-a', { newsletter: true });
    const [a1, a2, a3, c, daily] = h.send.mock.calls;
    expect(a1[1].idempotencyKey).toBeTruthy();
    // Same key and same content: anything else is an error at Resend.
    expect(a2).toEqual(a1);
    expect(a3).toEqual(a1);
    expect(new Set([a1, c, daily].map((x) => x[1].idempotencyKey)).size).toBe(3);
  });
});

describe('sendWatchConfirmEmail', () => {
  const ask = { to: 'a@b.gr', confirmToken: 'c', unsubToken: 'u', productName: '<img src=x>', watch: { chain: 'ab', code: '1&2', onOffer: true, onDrop: false, targetPrice: 1.99 } };

  it('names the product as text, and its link carries the whole question', async () => {
    await sendWatchConfirmEmail(ask);
    const { html, text } = h.send.mock.calls[0][0];
    expect(html).not.toContain('<img');
    expect(html).toContain('όταν φτάσει 1,99\u00a0€');
    const link = new URL(text.match(/https?:\S+confirm\S+/)[0]);
    expect(Object.fromEntries(link.searchParams)).toEqual({ token: 'c', chain: 'ab', code: '1&2', when: 'offer', price: '1.99' });
  });

  it('the same question is one email a day, another product is another email', async () => {
    await sendWatchConfirmEmail(ask);
    await sendWatchConfirmEmail(ask);
    await sendWatchConfirmEmail({ ...ask, watch: { ...ask.watch, code: '3' } });
    const [a, again, other] = h.send.mock.calls;
    expect(again).toEqual(a);
    expect(other[1].idempotencyKey).not.toBe(a[1].idempotencyKey);
  });
});

describe('sendWatchAlertEmail', () => {
  it('keeps a product name from a store as text', async () => {
    await sendWatchAlertEmail({ email: 'a@b.gr', unsubToken: 'u', title: 't', body: '<b>1,99 €</b>', productName: '<img src=x>', url: 'https://site.test/offer/1' });
    const { html } = h.send.mock.calls[0][0];
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain('&lt;img src=x&gt;');
  });
});
