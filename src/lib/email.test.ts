import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('resend', () => ({ Resend: class { emails = { send: h.send }; } }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }));

import { sendConfirmationEmail, sendWatchAlertEmail } from './email';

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

describe('sendWatchAlertEmail', () => {
  it('keeps a product name from a store as text', async () => {
    await sendWatchAlertEmail({ email: 'a@b.gr', unsubToken: 'u', title: 't', body: '<b>1,99 €</b>', productName: '<img src=x>', url: 'https://site.test/offer/1' });
    const { html } = h.send.mock.calls[0][0];
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain('&lt;img src=x&gt;');
  });
});
