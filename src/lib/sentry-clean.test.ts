import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanEvent } from './sentry-clean';

const PHONE = '0b5d3c1e-7f54-4a55-9f0e-0d3b6f1f2a11';
const OFFER = '7a1d2c3b-1111-4222-8333-444455556666';

describe('cleanEvent', () => {
  it('sends the error and where it happened, never what the person sent', () => {
    const sent = cleanEvent({
      message: 'boom for someone@example.gr',
      exception: { values: [{ type: 'Error', value: `no mail to some.one+x@mail.example.gr at /devices/${PHONE}/watches` }] },
      transaction: 'POST /gr/admin',
      request: {
        method: 'POST', url: `https://prosforespantou.gr/api/v1/devices/${PHONE}/watches?q=secret-search`, query_string: 'q=secret-search',
        data: '["secret-password"]', cookies: { 'admin-session': 'secret-cookie' },
        headers: { cookie: 'admin-session=secret-cookie', authorization: 'Bearer secret-key', 'x-forwarded-for': '10.1.2.3', 'User-Agent': 'Samsung Internet' },
      },
      user: { ip_address: '10.1.2.3' },
      breadcrumbs: [
        { category: 'fetch', data: { url: `/api/v1/devices/${PHONE}`, 'http.query': '?token=secret-token', status_code: 500 } },
        { category: 'navigation', data: { from: '/subscribe/confirm?token=secret-token', to: `/offer/${OFFER}` } },
        { category: 'console', message: 'no data here' },
      ],
    });
    const text = JSON.stringify(sent);
    for (const no of ['secret', PHONE, '10.1.2.3', 'cookie', 'authorization', 'example.gr']) expect(text).not.toContain(no);
    expect(sent.request).toEqual({ method: 'POST', url: 'https://prosforespantou.gr/api/v1/devices/[id]/watches', headers: { 'User-Agent': 'Samsung Internet' } });
    expect(sent.exception.values[0].value).toBe('no mail to [email] at /devices/[id]/watches');
    expect(sent.breadcrumbs[1].data.to).toBe(`/offer/${OFFER}`); // public, and we need it to find the fault
    expect(cleanEvent({ message: 'from a script' })).toEqual({ message: 'from a script' });
  });

  it('every part of the site sends through it, and no traces', () => {
    for (const part of ['client', 'server', 'edge']) {
      const config = readFileSync(`sentry.${part}.config.js`, 'utf8');
      expect(config).toContain('beforeSend: cleanEvent');
      expect(config).not.toMatch(/tracesSample|sendDefaultPii|replays/);
    }
  });
});
