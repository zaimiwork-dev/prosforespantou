import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCronCaller } from './cron-auth';

const call = (authorization?: string) => isCronCaller(new Request('https://site.test/api/revalidate', {
  method: 'POST', headers: authorization === undefined ? {} : { authorization },
}));

afterEach(() => vi.unstubAllEnvs());

describe('isCronCaller', () => {
  it('lets in only the exact key', () => {
    vi.stubEnv('CRON_SECRET', 'secret');
    expect(call('Bearer secret')).toBe(true);
    expect(call('Bearer secre')).toBe(false);
    expect(call('secret')).toBe(false);
    expect(call()).toBe(false);
  });

  it('refuses everybody when the variable is missing or empty', () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect(call('Bearer undefined')).toBe(false);
    expect(call()).toBe(false);
    vi.stubEnv('CRON_SECRET', '');
    expect(call('Bearer ')).toBe(false);
    expect(call('Bearer')).toBe(false);
  });
});
