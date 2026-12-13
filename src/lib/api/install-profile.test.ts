import { describe, it, expect } from 'vitest';
import { InstallProfile } from './install-profile';

const ok = { sessionId: '3f2b8c1e-aaaa-4bbb-8ccc-123456789abc', platform: 'android' as const };

describe('InstallProfile', () => {
  it('accepts the minimum and a full profile', () => {
    expect(InstallProfile.safeParse(ok).success).toBe(true);
    expect(
      InstallProfile.safeParse({
        ...ok, osVersion: '14', deviceBrand: 'samsung', deviceModel: 'SM-A546B', appVersion: '1.0.0',
        locale: 'el-GR', textSize: 'large', theme: 'dark', myChains: ['lidl', 'ab'], onlyMine: true,
      }).success,
    ).toBe(true);
  });

  it('needs an install id and a known platform', () => {
    expect(InstallProfile.safeParse({ platform: 'android' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, platform: 'windows' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, sessionId: 'x' }).success).toBe(false);
  });

  it('rejects oversized or wrongly typed fields', () => {
    expect(InstallProfile.safeParse({ ...ok, deviceModel: 'x'.repeat(100) }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, textSize: 'huge' }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, myChains: Array(31).fill('a') }).success).toBe(false);
    expect(InstallProfile.safeParse({ ...ok, onlyMine: 'yes' }).success).toBe(false);
  });

  it('drops unknown keys instead of storing them', () => {
    const r = InstallProfile.safeParse({ ...ok, email: 'a@b.gr' });
    expect(r.success && 'email' in r.data).toBe(false);
  });
});
