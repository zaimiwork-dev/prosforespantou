import { createHash } from 'node:crypto';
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
const PASSWORD = 'hash-of-the-first-password';
const admin = { role: 'admin', pw: createHash('sha256').update(PASSWORD).digest('hex').slice(0, 16) };
const signed = (payload: Record<string, unknown>, secret = SECRET, until = '1h') => new SignJWT(payload)
  .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(until).sign(new TextEncoder().encode(secret));
const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

beforeEach(() => { jar.clear(); vi.stubEnv('SESSION_SECRET', SECRET); vi.stubEnv('ADMIN_PASSWORD_HASH_B64', PASSWORD); });

describe('admin session', () => {
  it('opens with its own cookie, which scripts cannot read, and closes at logout', async () => {
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
    await createAdminSession();
    expect(jar.get(ADMIN_COOKIE_NAME)?.options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
    expect((await requireAdmin()).role).toBe('admin');
    await destroyAdminSession();
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
  });

  it('refuses a cookie that is not ours, is old, has no signature, another role or no password mark', async () => {
    jar.set(ADMIN_COOKIE_NAME, { value: await signed(admin) });
    expect((await requireAdmin()).role).toBe('admin'); // so each one below fails for its own reason
    const forged = [
      'not-a-token',
      await signed(admin, 'another-secret-'.repeat(4)),
      await signed(admin, SECRET, '-1h'),
      await signed({ ...admin, role: 'user' }),
      await signed({ role: 'admin' }),
      `${part({ alg: 'none' })}.${part({ ...admin, exp: 4102444800 })}.`,
    ];
    for (const value of forged) {
      jar.set(ADMIN_COOKIE_NAME, { value });
      await expect(requireAdmin()).rejects.toThrow('Unauthorized');
    }
  });

  it('a new password ends the sessions of the old one', async () => {
    await createAdminSession();
    vi.stubEnv('ADMIN_PASSWORD_HASH_B64', 'hash-of-the-second-password');
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
    await createAdminSession();
    expect((await requireAdmin()).role).toBe('admin');
  });

  it('without a good SESSION_SECRET nobody is admin and nobody becomes one', async () => {
    jar.set(ADMIN_COOKIE_NAME, { value: await signed(admin) });
    for (const secret of [undefined, '', 'short']) {
      vi.stubEnv('SESSION_SECRET', secret);
      await expect(requireAdmin()).rejects.toThrow('Unauthorized');
      await expect(createAdminSession()).rejects.toThrow('SESSION_SECRET');
    }
  });
});
