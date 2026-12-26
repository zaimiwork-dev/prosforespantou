import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';

const jar = vi.hoisted(() => new Map<string, { value: string; options?: Record<string, unknown> }>());
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (name: string) => jar.get(name),
  set: (name: string, value: string, options: Record<string, unknown>) => { jar.set(name, { value, options }); },
  delete: (name: string) => { jar.delete(name); },
}) }));

import { ADMIN_COOKIE_NAME, createAdminSession, destroyAdminSession, requireAdmin } from './session';

const SECRET = 'only-for-this-test-'.repeat(3);
const signed = (payload: Record<string, unknown>, secret = SECRET, until = '1h') => new SignJWT(payload)
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(until).sign(new TextEncoder().encode(secret));
const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

beforeEach(() => { jar.clear(); vi.stubEnv('SESSION_SECRET', SECRET); });

describe('admin session', () => {
  it('opens with its own cookie, which scripts cannot read, and closes at logout', async () => {
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
    await createAdminSession();
    expect(jar.get(ADMIN_COOKIE_NAME)?.options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
    expect((await requireAdmin()).role).toBe('admin');
    await destroyAdminSession();
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
  });

  it('refuses a cookie that is not ours, is old, has no signature or another role', async () => {
    const forged = [
      'not-a-token',
      await signed({ role: 'admin' }, 'another-secret-'.repeat(4)),
      await signed({ role: 'admin' }, SECRET, '-1h'),
      await signed({ role: 'user' }),
      `${part({ alg: 'none' })}.${part({ role: 'admin', exp: 4102444800 })}.`,
    ];
    for (const value of forged) {
      jar.set(ADMIN_COOKIE_NAME, { value });
      await expect(requireAdmin()).rejects.toThrow('Unauthorized');
    }
  });

  it('without a good SESSION_SECRET nobody is admin and nobody becomes one', async () => {
    jar.set(ADMIN_COOKIE_NAME, { value: await signed({ role: 'admin' }) });
    for (const secret of [undefined, '', 'short']) {
      vi.stubEnv('SESSION_SECRET', secret);
      await expect(requireAdmin()).rejects.toThrow('Unauthorized');
      await expect(createAdminSession()).rejects.toThrow('SESSION_SECRET');
    }
  });
});
